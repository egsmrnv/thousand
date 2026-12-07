import type { ReactElement } from "react";

import { GAME_PHASES, RANKS, MARRIAGE_ACE_POINTS, getMarriagePoints, getCardId } from "thousand-game";
import type { Card } from "thousand-game";

import type { TableObservation } from "../game/types.ts";
import type { TablePlayer } from "../game/table-model.ts";

import { toCardFace } from "../game/card-adapter.ts";

import { useTranslation } from "../locale-context.ts";

// ##############
// Trick controls properties.
// Свойства управления розыгрышем.
// ##############

type TrickControlsProps = {
    readonly observation: TableObservation;
    readonly players: readonly TablePlayer[];

    readonly selectedCard: Card | null;

    readonly onPlay: (card: Card, declareMarriage: boolean) => void;
};

// ##############
// Trick controls.
// Управление розыгрышем.
// ##############

export function TrickControls({ observation, players, selectedCard, onPlay }: TrickControlsProps): ReactElement | null {
    const { language, t } = useTranslation();

    const { actions, trump, lastTrick, lastMarriage, lastPlayPenalized } = observation;

    function getPlayerName(playerId: number): string {
        return players.find(player => player.playerId === playerId)?.name ?? t("player", { number: playerId + 1 });
    }

    if (lastPlayPenalized)
        return (<section className="trick-controls" role="alert"><strong>{t("illegalPlay")}</strong><span>{t("dangerPenalty")}</span></section>);

    if (observation.phase !== GAME_PHASES.PLAYING && lastTrick === null)
        return null;

    const isHumanTurn = observation.currentPlayerId === observation.playerId;
    const dangerZone = observation.rules.enablePenalties && observation.rules.enableDangerZone;

    const canPlay = selectedCard !== null && (dangerZone || actions.legalMoves.some(card => getCardId(card) === getCardId(selectedCard)));
    const canDeclareMarriage = selectedCard !== null && actions.marriageMoves.some(card => getCardId(card) === getCardId(selectedCard));

    const marriagePoints = lastMarriage === null ? null : lastMarriage.card.rank === RANKS.ACE ? MARRIAGE_ACE_POINTS : getMarriagePoints(lastMarriage.card.suit);

    const selectedFace = selectedCard === null ? null : toCardFace(selectedCard, language);

    return (
        <section className="trick-controls" aria-label={t("trickPlay")}>
            <div className="trump-summary">
                {trump.suit === null ? (<span>{t("noTrump")}</span>) : (
                    <>
                        <strong>{t("trump", { suit: toCardFace({ suit: trump.suit, rank: RANKS.ACE }, language).suit.name })}</strong>
                        <small>{t("trumpOwner", { name: getPlayerName(trump.playerId) })}</small>
                    </>
                )}
            </div>

            {dangerZone && (<strong className="danger-zone-label">DangerZone</strong>)}

            {lastMarriage !== null && (
                <div className="marriage-result" role="status">
                    <strong>{lastMarriage.card.rank === RANKS.ACE ? t("aceMarriage") : t("suitMarriage", { suit: toCardFace(lastMarriage.card, language).suit.name })}</strong>
                    <span>{getPlayerName(lastMarriage.playerId)} · +{marriagePoints}</span>
                </div>
            )}

            {lastTrick !== null ? (
                <div className="trick-result" role="status">
                    <small>{t("trickCompleted")}</small>
                    <strong>{getPlayerName(lastTrick.winnerId)}</strong>
                    <span>{t("trickPoints", { points: lastTrick.points })}</span>
                </div>
            ) : observation.resignationPlayerId === null && isHumanTurn && (
                <div className="trick-actions">
                    <small>{selectedFace === null ? t("selectCard") : `${selectedFace.rank} · ${selectedFace.suit.name}`}</small>
                    <button type="button" disabled={!canPlay} onClick={() => { if (selectedCard !== null) onPlay(selectedCard, false); }}>{t("playCard")}</button>
                    {canDeclareMarriage && selectedCard !== null && (<button type="button" onClick={() => onPlay(selectedCard, true)}>{t("declareMarriage")}</button>)}
                </div>
            )}
        </section>
    );
}