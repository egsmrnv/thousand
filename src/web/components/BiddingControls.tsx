import type { ReactElement } from "react";

import { GAME_PHASES, getMaxBid } from "thousand-game";

import type { TableObservation } from "../game/types.ts";
import type { TablePlayer } from "../game/table-model.ts";

import { useTranslation } from "../locale-context.ts";

// ##############
// Bidding controls properties.
// Свойства управления торговлей.
// ##############

type BiddingControlsProps = {
    readonly observation: TableObservation;
    readonly players: readonly TablePlayer[];

    readonly onRaise: (amount: number) => void;
    readonly onPass: () => void;
    readonly onChallenge: (check: boolean) => void;
};

// ##############
// Bidding controls.
// Управление торговлей.
// ##############

export function BiddingControls({ observation, players, onRaise, onPass, onChallenge }: BiddingControlsProps): ReactElement | null {
    const { t } = useTranslation();
    const { bidding, actions, lastChallenge, challengePlayerId } = observation;

    function getPlayerName(playerId: number): string {
        return players.find(player => player.playerId === playerId)?.name ?? t("player", { number: playerId + 1 });
    }

    const isBidding = observation.phase === GAME_PHASES.BIDDING && bidding !== null;
    const isHumanTurn = observation.currentPlayerId === observation.playerId;
    const isHumanChallenge = challengePlayerId === observation.playerId;

    const maxBid = getMaxBid(observation.hand, observation.rules);

    if (!isBidding && lastChallenge === null)
        return null;

    return (
        <section className="bidding-controls" aria-label={t("phaseBidding")}>
            {lastChallenge !== null && (
                <div role="status" className="challenge-result">
                    <strong>{lastChallenge.confirmed ? t("bluffConfirmed") : t("bidJustified")}</strong>
                    <span>{getPlayerName(lastChallenge.bidderId)} · {lastChallenge.amount}</span>
                    <small>{lastChallenge.confirmed ? t("roundCancelled") : t("biddingContinues")}</small>
                </div>
            )}
            {isBidding && (
                <>
                    <div className="bidding-summary">
                        <small>{t("currentBid")}</small>
                        <strong>{bidding.currentBid}</strong>
                        <span>{getPlayerName(bidding.highestBidderId)}</span>
                    </div>
                    {isHumanChallenge && (
                        <div className="bidding-actions">
                            <span>{t("challengePrompt")}</span>
                            <button type="button" onClick={() => onChallenge(true)}>{t("challenge")}</button>
                            <button type="button" onClick={() => onChallenge(false)}>{t("skip")}</button>
                        </div>
                    )}
                    {challengePlayerId === null && isHumanTurn && (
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