import { useState } from "react";
import type { ReactElement } from "react";

import { GAME_PHASES, getCardId, getCardsPoints } from "thousand-game";
import type { CardTransfer } from "thousand-game";

import type { TableObservation } from "../game/types.ts";
import type { TablePlayer } from "../game/table-model.ts";

import { toCardFace } from "../game/card-adapter.ts";

import { useTranslation } from "../locale-context.ts";
import { KeyHint } from "./KeyHint.tsx";

// ##############
// Exchange controls properties.
// Свойства управления обменом.
// ##############

type ExchangeControlsProps = {
    readonly observation: TableObservation;
    readonly players: readonly TablePlayer[];
    readonly interactive?: boolean;

    readonly onTake: (index: 0 | 1) => void;
    readonly onRedeal: () => void;
    readonly onExchange: (transfers: readonly CardTransfer[]) => void;
};

// ##############
// Talon and exchange controls.
// Управление прикупом и обменом.
// ##############

export function ExchangeControls({ observation, players, interactive = false, onTake, onRedeal, onExchange }: ExchangeControlsProps): ReactElement | null {
    const { language, t } = useTranslation();
    const [selected, setSelected] = useState<ReadonlyMap<number, number>>(() => new Map());
    const { actions, hand, bidding, selectedTalonIndex, visibleTalon } = observation;

    if (observation.phase !== GAME_PHASES.EXCHANGING || bidding === null)
        return null;

    const winner = players.find(player => player.playerId === bidding.highestBidderId);
    const isHuman = interactive && bidding.highestBidderId === observation.playerId;

    const transfers: CardTransfer[] = [];

    for (const recipientId of actions.exchangeRecipients) {
        const card = hand.find(card => getCardId(card) === selected.get(recipientId));

        if (card !== undefined)
            transfers.push({ recipientId, card });
    }

    const isReady = actions.exchangeRecipients.length > 0 && transfers.length === actions.exchangeRecipients.length && new Set(transfers.map(transfer => getCardId(transfer.card))).size === transfers.length;

    // ##############
    // Card selection.
    // Выбор передаваемых карт.
    // ##############

    function selectCard(recipientId: number, value: string): void {
        setSelected(current => {
            const next = new Map(current);

            if (value === "")
                next.delete(recipientId);
            else
                next.set(recipientId, Number(value));

            return next;
        });
    }

    return (
        <section className="exchange-controls" aria-label={t("phaseExchanging")}>
            <strong>{t("biddingWinner", { name: winner?.name ?? t("opponent") })} · {bidding.currentBid}</strong>
            {isHuman && (
                <>
                    {actions.talonChoices.map(index => (<button type="button" key={index} aria-keyshortcuts={actions.talonChoices.length === 1 ? "Enter" : undefined} onClick={() => onTake(index)}>{observation.players.length === 2 ? `${t("takeTalon")} ${index + 1}` : t("takeTalon")}<KeyHint keyName="Enter"/></button>))}

                    {selectedTalonIndex !== null && (
                        <>
                            <span>{t("talonPoints", { points: getCardsPoints(visibleTalon) })}</span>

                            {actions.canRequestTalonRedeal && (<button type="button" onClick={onRedeal}>{t("talonRedeal")}</button>)}

                            {actions.exchangeRecipients.map(recipientId => {
                                const recipient = players.find(player => player.playerId === recipientId);
                                const availableCards = hand.filter(card => !Array.from(selected).some(([id, cardId]) => id !== recipientId && cardId === getCardId(card)));

                                return (
                                    <label className="exchange-recipient" key={recipientId}>
                                        <span>{recipient?.name}</span>

                                        <select value={selected.get(recipientId) ?? ""} onChange={event => selectCard(recipientId, event.target.value)}>
                                            <option value="">{t("selectCard")}</option>
                                            {availableCards.map(card => {
                                                const face = toCardFace(card, language);

                                                return (<option key={getCardId(card)} value={getCardId(card)}>{face.rank} · {face.suit.name}</option>);
                                            })}
                                        </select>
                                    </label>
                                );
                            })}

                            <button type="button" disabled={!isReady} onClick={() => onExchange(transfers)}>{t("transferCards")}</button>
                        </>
                    )}
                </>
            )}
        </section>
    );
}
