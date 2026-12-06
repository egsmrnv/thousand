import type { ReactElement } from "react";

import { GAME_PHASES, getMaxBid } from "thousand-game";

import type { TableObservation } from "../game/types.ts";
import type { TablePlayer } from "../game/table-model.ts";

// ##############
// Bidding controls properties.
// Свойства управления торговлей.
// ##############

type BiddingControlsProps = {
    readonly observation: TableObservation;
    readonly players: readonly TablePlayer[];

    readonly onRaise: (amount: number) => void;
    readonly onPass: () => void;
    readonly onBotBid: () => void;

    readonly onChallenge: (check: boolean) => void;
    readonly onBotChallenge: () => void;
};

// ##############
// Bidding controls.
// Управление торговлей.
// ##############

export function BiddingControls({ observation, players, onRaise, onPass, onBotBid, onChallenge, onBotChallenge }: BiddingControlsProps): ReactElement | null {
    const { bidding, actions, lastChallenge, challengePlayerId } = observation;

    function getPlayerName(playerId: number): string {
        return players.find(player => player.playerId === playerId)?.name ?? `Игрок ${playerId + 1}`;
    }

    const isBidding = observation.phase === GAME_PHASES.BIDDING && bidding !== null;
    const isHumanTurn = observation.currentPlayerId === observation.playerId;
    const isHumanChallenge = challengePlayerId === observation.playerId;
    const isBotChallenge = challengePlayerId !== null && !isHumanChallenge;

    const maxBid = getMaxBid(observation.hand, observation.rules);

    if (!isBidding && lastChallenge === null)
        return null;

    return (
        <section className="bidding-controls" aria-label="Торговля">
            {lastChallenge !== null && (
                <div role="status" className="challenge-result">
                    <strong>{lastChallenge.confirmed ? "Блеф подтверждён" : "Ставка обоснована"}</strong>
                    <span>{getPlayerName(lastChallenge.bidderId)} · {lastChallenge.amount}</span>
                    <small>{lastChallenge.confirmed ? "Раздача отменена. Сдающий меняется." : "Торговля продолжается."}</small>
                </div>
            )}
            {isBidding && (
                <>
                    <div className="bidding-summary">
                        <small>Текущая ставка</small>
                        <strong>{bidding.currentBid}</strong>
                        <span>{getPlayerName(bidding.highestBidderId)}</span>
                    </div>
                    {isHumanChallenge && (
                        <div className="bidding-actions">
                            <span>Оспорить ставку?</span>
                            <button type="button" onClick={() => onChallenge(true)}>Оспорить</button>
                            <button type="button" onClick={() => onChallenge(false)}>Пропустить</button>
                        </div>
                    )}
                    {isBotChallenge && (<button type="button" onClick={onBotChallenge}>Проверка ставки: {getPlayerName(challengePlayerId)}</button>)}
                    {challengePlayerId === null && isHumanTurn && (
                        <div className="bidding-actions">
                            <small>Обоснованная ставка: {maxBid}</small>
                            {actions.nextBid !== null && (<button type="button" onClick={() => onRaise(actions.nextBid!)}>{actions.nextBid}{actions.nextBid > maxBid ? " · Блеф" : ""}</button>)}
                            {actions.canPass && (<button type="button" onClick={onPass}>Пас</button>)}
                        </div>
                    )}
                    {challengePlayerId === null && !isHumanTurn && observation.currentPlayerId !== null && (<button type="button" onClick={onBotBid}>Ход: {getPlayerName(observation.currentPlayerId)}</button>)}
                </>
            )}

        </section>
    );
}