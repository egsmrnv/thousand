import type { ReactElement } from "react";

import { CUT_PENALTY_LIMIT, GAME_PHASES, getCardId } from "thousand-game";

import { PlayingCard } from "../PlayingCard.tsx";
import type { CardStyle } from "../PlayingCard.tsx";

import { DeckPile, MarriageBadge, TalonPile } from "./CardComponents.tsx";
import { TrickControls } from "./TrickControls.tsx";

import type { TableObservation } from "../game/types.ts";
import type { TablePlayer } from "../game/table-model.ts";

import { toCardFace } from "../game/card-adapter.ts";

import { useTranslation } from "../locale-context.ts";

// ##############
// Central table cards.
// Карты в центре стола.
// ##############

type TableCardsProps = {
    readonly observation: TableObservation;
    readonly players: readonly TablePlayer[];
    readonly style: CardStyle;
    readonly compact: boolean;
    readonly highlightMarriages: boolean;
    readonly showTakenTalon: boolean;
};

export function TableCards({ observation, players, style, compact, highlightMarriages, showTakenTalon }: TableCardsProps): ReactElement | null {
    const { language, t } = useTranslation();

    const isCutting = observation.phase === GAME_PHASES.CUTTING || (observation.phase === GAME_PHASES.DEALING && observation.deckCount > 0);
    const revealedCard = observation.cutting.revealedCard;
    const previousCut = observation.lastCut !== null && observation.lastCut.outcome !== 0;
    const isTwoPlayerGame = observation.players.length === 2;
    const selected = showTakenTalon && observation.phase === GAME_PHASES.EXCHANGING && observation.currentPlayerId !== observation.playerId && observation.visibleTalon.length > 0 ? observation.selectedTalonIndex : null;
    const hasTalons = selected !== null || observation.talonCounts.some(count => count > 0);

    const dealerChange = observation.lastCut?.dealerChange;
    const counts = dealerChange ?? observation.cutting;
    const nextDealer = dealerChange === undefined ? undefined : players.find(player => player.playerId === observation.dealerId);
    const penalty = dealerChange?.penalty ?? null;
    const penalizedPlayer = penalty === null ? undefined : players.find(player => player.playerId === penalty.playerId);

    const lastTrick = observation.lastTrick;
    const marriageCardId = observation.lastMarriage === null ? null : getCardId(observation.lastMarriage.card);
    const displayedTrick = lastTrick?.cards ?? observation.currentTrick;
    const showTrick = displayedTrick.length > 0 || observation.phase === GAME_PHASES.PLAYING || lastTrick !== null || observation.lastPlayPenalized;

    if (!isCutting && !showTrick && !hasTalons)
        return null;

    const talons = observation.talonCounts.map((count, index) => selected === index
        ? (<TalonPile key={index} count={observation.visibleTalon.length} index={index} cards={observation.visibleTalon} label={t("selectedTalon")} style={style} compact={compact} selected/>)
        : (<TalonPile key={index} count={count} index={index} label={isTwoPlayerGame ? `${t("talon")} ${index + 1}` : t("talon")} style={style} compact={compact}/>));

    return (
        <section className="table-center" aria-label={t("tableCenter")}>
            {isCutting && (
                <div className="cut-display" role="status">
                    <div className="cut-status">
                        <span className="cut-summary">{t("cutNines", { count: counts.nineCount, limit: CUT_PENALTY_LIMIT })} · {t("cutJacks", { count: counts.jackCount, limit: CUT_PENALTY_LIMIT })}</span>
                        {observation.lastCut?.outcome === 0 && (<span>{t("cutSucceeded")}</span>)}
                        {observation.lastCut?.outcome === 1 && (<span>{t("cutRetry")}</span>)}
                        {nextDealer !== undefined && (<span>{penalty !== null && penalizedPlayer !== undefined ? t("cutPenalty", { name: penalizedPlayer.name, points: penalty.points }) : t("cutNoPenalty")} {t("cutNewDealer", { name: nextDealer.name })}</span>)}
                    </div>
                    <div className="cut-deck">
                        <DeckPile count={observation.deckCount}/>
                        {revealedCard !== null && (
                            <figure className="cut-reveal">
                                <div className="revealed-card"><PlayingCard {...toCardFace(revealedCard, language)} style={style} compact={compact}/></div>
                                {previousCut && (<figcaption className="card-group-label">{t("cutPreviousCard")}</figcaption>)}
                            </figure>
                        )}
                    </div>
                </div>
            )}

            {hasTalons && (isTwoPlayerGame ? (<div className="talon-options">{talons}</div>) : talons)}

            {showTrick && (<div className="trick-area">
                <TrickControls observation={observation} players={players} style={style}/>
                {displayedTrick.length > 0 && (
                    <section className="trick-cards" aria-label={lastTrick === null ? t("currentTrick") : t("completedTrick")} data-completed-trick={lastTrick !== null || undefined}>
                        {displayedTrick.map(play => {
                            const cardId = getCardId(play.card);
                            const showMarriage = highlightMarriages && observation.trickMarriageCardId === cardId;

                            return (
                                <div className="trick-card" key={cardId} data-player-id={play.playerId} data-card-id={cardId} data-winner={lastTrick?.winnerId === play.playerId}>
                                    <div className="trick-card-face">
                                        <PlayingCard {...toCardFace(play.card, language)} style={style} compact={compact}/>
                                        {showMarriage && (<span className="hand-card-indicators" role="img" aria-label={t("marriage")}><MarriageBadge label={t("marriage")}/></span>)}
                                        {observation.lastMarriage?.playerId === play.playerId && marriageCardId === cardId && (<span className="marriage-card-glow" aria-hidden="true"/>)}
                                    </div>
                                    <span className="card-group-label">{players.find(player => player.playerId === play.playerId)?.name}</span>
                                </div>
                            );
                        })}
                    </section>
                )}
            </div>)}

            {lastTrick !== null && lastTrick.remainingTalon.length > 0 && (<TalonPile count={lastTrick.remainingTalon.length} cards={lastTrick.remainingTalon} label={t("remainingTalon")} style={style} compact={compact} remaining/>)}
        </section>
    );
}
