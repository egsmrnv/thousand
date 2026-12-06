import type { ReactElement } from "react";

import { GAME_PHASES, RANKS, MARRIAGE_ACE_POINTS, getMarriagePoints, getCardId } from "thousand-game";
import type { Card } from "thousand-game";

import type { TableObservation } from "../game/types.ts";
import type { TablePlayer } from "../game/table-model.ts";

import { toCardFace } from "../game/card-adapter.ts";

// ##############
// Trick controls properties.
// Свойства управления розыгрышем.
// ##############

type TrickControlsProps = {
    readonly observation: TableObservation;
    readonly players: readonly TablePlayer[];

    readonly selectedCard: Card | null;

    readonly onPlay: (card: Card, declareMarriage: boolean) => void;
    readonly onBotPlay: () => void;
    readonly onContinue: () => void;
};

// ##############
// Trick controls.
// Управление розыгрышем.
// ##############

export function TrickControls({ observation, players, selectedCard, onPlay, onBotPlay, onContinue }: TrickControlsProps): ReactElement | null {
    const { actions, trump, lastTrick, lastMarriage, lastPlayPenalized } = observation;

    function getPlayerName(playerId: number): string {
        return players.find(player => player.playerId === playerId)?.name ?? `Игрок ${playerId + 1}`;
    }

    if (lastPlayPenalized)
        return (<section className="trick-controls" role="alert"><strong>Недопустимый ход</strong><span>DangerZone: применён штраф, раздача отменена.</span></section>);

    if (observation.phase !== GAME_PHASES.PLAYING && lastTrick === null)
        return null;

    const isHumanTurn = observation.currentPlayerId === observation.playerId;
    const dangerZone = observation.rules.enablePenalties && observation.rules.enableDangerZone;

    const canPlay = selectedCard !== null && (dangerZone || actions.legalMoves.some(card => getCardId(card) === getCardId(selectedCard)));
    const canDeclareMarriage = selectedCard !== null && actions.marriageMoves.some(card => getCardId(card) === getCardId(selectedCard));

    const marriagePoints = lastMarriage === null ? null : lastMarriage.card.rank === RANKS.ACE ? MARRIAGE_ACE_POINTS : getMarriagePoints(lastMarriage.card.suit);

    return (
        <section className="trick-controls" aria-label="Розыгрыш взятки">
            <div className="trump-summary">
                {trump.suit === null ? (<span>Козыря нет</span>) : (<><strong>Козырь: {toCardFace({ suit: trump.suit, rank: RANKS.ACE }).suit.name}</strong><small>Владелец: {getPlayerName(trump.playerId)}</small></>)}
            </div>

            {dangerZone && (<strong className="danger-zone-label">DangerZone</strong>)}

            {lastMarriage !== null && (
                <div className="marriage-result" role="status">
                    <strong>{lastMarriage.card.rank === RANKS.ACE ? "Тузовый марьяж" : "Марьяж: " + toCardFace(lastMarriage.card).suit.name}</strong>
                    <span>{getPlayerName(lastMarriage.playerId)} · +{marriagePoints}</span>
                </div>
            )}

            {lastTrick !== null ? (
                <div className="trick-result" role="status">
                    <small>Взятка завершена</small>
                    <strong>{getPlayerName(lastTrick.winnerId)}</strong>
                    <span>+{lastTrick.points} очков</span>

                    <button type="button" onClick={onContinue}>{observation.phase === GAME_PHASES.SCORING ? "Убрать карты" : "Следующая взятка"}</button>
                </div>
            ) : observation.resignationPlayerId === null && (
                <>
                    {isHumanTurn ? (
                        <div className="trick-actions">
                            <small>{selectedCard === null ? "Выберите карту" : `${toCardFace(selectedCard).rank} · ${toCardFace(selectedCard).suit.name}`}</small>
                            <button type="button" disabled={!canPlay} onClick={() => { if (selectedCard !== null) onPlay(selectedCard, false); }}>Сыграть карту</button>
                            {canDeclareMarriage && selectedCard !== null && (<button type="button" onClick={() => onPlay(selectedCard, true)}>Объявить марьяж</button>)}
                        </div>
                    ) : observation.currentPlayerId !== null && (<button type="button" onClick={onBotPlay}>Ход: {getPlayerName(observation.currentPlayerId)}</button>)}
                </>
            )}
        </section>
    );
}