import type { ReactElement } from "react";

import { GAME_PHASES, getCardsPoints } from "thousand-game";

import type { TableObservation } from "../game/types.ts";
import type { TablePlayer } from "../game/table-model.ts";

import { useTranslation } from "../locale-context.ts";
import { KeyHint } from "./KeyHint.tsx";

// ##############
// Exchange controls properties.
// Свойства управления обменом.
// ##############

type ExchangeControlsProps = {
    readonly observation: TableObservation;
    readonly players: readonly TablePlayer[];
    readonly onTake?: (index: 0 | 1) => void;
};

// ##############
// Talon and exchange controls.
// Управление прикупом и обменом.
// ##############

export function ExchangeControls({ observation, players, onTake }: ExchangeControlsProps): ReactElement | null {
    const { t } = useTranslation();
    const { actions, bidding, selectedTalonIndex, visibleTalon } = observation;

    if (observation.phase !== GAME_PHASES.EXCHANGING || bidding === null)
        return null;

    const winner = players.find(player => player.playerId === bidding.highestBidderId);
    const isHuman = bidding.highestBidderId === observation.playerId;

    return (
        <section className="exchange-controls" aria-label={t("phaseExchanging")}>
            {onTake === undefined && (<strong>{t("biddingWinner", { name: winner?.name ?? t("opponent") })} · {bidding.currentBid}</strong>)}
            {isHuman && onTake !== undefined && actions.talonChoices.map(index => (<button type="button" key={index} aria-keyshortcuts={actions.talonChoices.length === 1 ? "Enter" : undefined} onClick={() => onTake(index)}>{observation.players.length === 2 ? `${t("takeTalon")} ${index + 1}` : t("takeTalon")}<KeyHint keyName="Enter"/></button>))}
            {isHuman && selectedTalonIndex !== null && (<span>{t("talonPoints", { points: getCardsPoints(visibleTalon) })}</span>)}
        </section>
    );
}
