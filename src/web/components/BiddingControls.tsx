import type { ReactElement } from "react";

import { GAME_PHASES, getMaxBid } from "thousand-game";

import type { TableObservation } from "../game/types.ts";
import type { TablePlayer } from "../game/table-model.ts";

import { SuitLabel } from "./TrickControls.tsx";
import { toCardFace } from "../game/card-adapter.ts";
import { usePreferences } from "../preferences/context.ts";
import { useTranslation } from "../locale-context.ts";

// ##############
// Bidding controls properties.
// Свойства управления торговлей.
// ##############

type BiddingControlsProps = {
    readonly observation: TableObservation;
    readonly players: readonly TablePlayer[];
    readonly decision?: "bid" | "challenge";

    readonly onRaise: (amount: number) => void;
    readonly onPass: () => void;
    readonly onChallenge: (check: boolean) => void;
};

// ##############
// Bidding controls.
// Управление торговлей.
// ##############

export function BiddingControls({ observation, players, decision, onRaise, onPass, onChallenge }: BiddingControlsProps): ReactElement | null {
    const { t, language } = useTranslation();
    const { preferences: { appearance } } = usePreferences();
    const { revealedCard } = observation.cutting;
    const { bidding, actions, lastChallenge } = observation;

    function renderPlayer(playerId: number): ReactElement {
        const player = players.find(player => player.playerId === playerId);
        return (<span className="bidding-player">{player !== undefined && (<span aria-hidden="true">{player.symbol}</span>)}{player?.name ?? t("player", { number: playerId + 1 })}</span>);
    }

    const isBidding = observation.phase === GAME_PHASES.BIDDING && bidding !== null;
    const maxBid = decision === "bid" ? getMaxBid(observation.hand, observation.rules) : 0;

    if (!isBidding && lastChallenge === null)
        return null;

    return (
        <section className="bidding-controls" data-compact={decision === undefined} aria-label={t("phaseBidding")}>
            {decision === undefined && lastChallenge !== null && (
                <div role="status" className="challenge-result">
                    <strong>{lastChallenge.confirmed ? t("bluffConfirmed") : t("bidJustified")}</strong>
                    <span>{renderPlayer(lastChallenge.bidderId)} · {lastChallenge.amount}</span>
                    <small>{lastChallenge.confirmed ? t("roundCancelled") : t("biddingContinues")}</small>
                </div>
            )}
            {isBidding && (
                <>
                    <div className="bidding-summary">
                        <small>{t("currentBid")}</small>
                        <strong>{bidding.currentBid}</strong>
                        {renderPlayer(bidding.highestBidderId)}
                        {revealedCard !== null && (<small className="known-talon">{t(observation.players.length === 2 ? "knownEitherTalon" : "knownTalon")} · {toCardFace(revealedCard, language).rank} <SuitLabel suit={revealedCard.suit} style={appearance.style}/></small>)}
                    </div>
                    {decision === "challenge" && (
                        <div className="bidding-actions">
                            <button type="button" onClick={() => onChallenge(true)}>{t("challenge")}</button>
                            <button type="button" onClick={() => onChallenge(false)}>{t("skip")}</button>
                        </div>
                    )}
                    {decision === "bid" && (
                        <div className="bidding-actions">
                            <small>{t("justifiedBid", { amount: maxBid })}</small>
                            {actions.nextBid !== null && (<button type="button" onClick={() => onRaise(actions.nextBid!)}>{actions.nextBid}{actions.nextBid > maxBid ? ` · ${t("bluff")}` : ""}</button>)}
                            {actions.canPass && (<button type="button" onClick={onPass}>{t("pass")}</button>)}
                        </div>
                    )}
                </>
            )}

        </section>
    );
}
