import type { TableObservation } from "./types.ts";
import { getBotProfile } from "../../bots/index.ts";
import type { BotId, PublicPlayerState } from "../../bots/index.ts";
import type { Card } from "thousand-game";
import { GAME_PHASES, RANKS, SUITS, getCardId, findMarriages } from "thousand-game";

import { DEFAULT_LANGUAGE, translate } from "../i18n.ts";
import type { Language } from "../i18n.ts";

// ##############
// Table seats.
// Места за игровым столом.
// ##############

export type TableSeat = | "bottom" | "left" | "top" | "right";

export type TablePlayer = PublicPlayerState & {
    readonly seat: TableSeat;
    readonly name: string;
    readonly symbol: string;
    readonly photo?: string;

    readonly isHuman: boolean;
    readonly offline: boolean;
    readonly isDealer: boolean;
    readonly isCurrent: boolean;
    readonly isWinner: boolean;
    readonly isHighestBidder: boolean;
    readonly isContractor: boolean;
    readonly hasInitiative: boolean;
    readonly contractProgress: {
        readonly amount: number;
        readonly remaining: number;
    } | null;

    readonly hasPassed: boolean;
    readonly bid: { readonly amount: number | null } | null;
};

// ##############
// Table player presentation.
// Представление игроков за столом.
// ##############

export function getTablePlayers(observation: TableObservation, getBotId: (playerId: number) => BotId | undefined, language: Language = DEFAULT_LANGUAGE, offline: readonly number[] = []): TablePlayer[] {
    const players = observation.players;
    const humanIndex = players.findIndex(player => player.playerId === observation.playerId);

    if (humanIndex === -1)
        throw new Error("Observing player not found.");

    // (!) Place the observing player at the bottom.
    // (!) Наблюдающий игрок всегда находится снизу.
    const orderedPlayers = [ ...players.slice(humanIndex), ...players.slice(0, humanIndex) ];
    const seats: readonly TableSeat[] = players.length === 2 ? ["bottom", "top"] : players.length === 3 ? ["bottom", "left", "right"] : ["bottom", "left", "top", "right"];

    // (!) The initiative follows the completed trick winner, not the current turn.
    // (!) Инициатива принадлежит победителю завершённой взятки, а не текущему игроку.
    const initiativePlayerId = observation.phase === GAME_PHASES.PLAYING ? observation.lastTrick?.winnerId ?? observation.currentTrick[0]?.playerId ?? observation.currentPlayerId : observation.phase === GAME_PHASES.SCORING ? observation.lastTrick?.winnerId ?? null : null;

    return orderedPlayers.map((player, index) => {
        const isHuman = player.playerId === observation.playerId;
        const contract = observation.contract?.playerId === player.playerId ? observation.contract : null;
        const member = observation.profiles?.[player.playerId];
        const botId = getBotId(player.playerId);
        const profile = botId === undefined ? undefined : getBotProfile(botId);

        return {
            ...player,
            seat: seats[index],
            offline: offline.includes(player.playerId),
            name: isHuman ? translate(language, "you") : member?.nickname ?? profile?.name[language] ?? translate(language, "player", { number: player.playerId + 1 }),
            symbol: member?.avatar ?? profile?.symbol ?? "●",
            ...(member?.photo ? { photo: member.photo } : {}),
            isHuman,
            isDealer: player.playerId === observation.dealerId,
            isCurrent: observation.lastTrick === null && player.playerId === (observation.handReviewPlayerId ?? observation.challengePlayerId ?? observation.resignationPlayerId ?? observation.currentPlayerId),
            isWinner: player.playerId === observation.winnerId,
            isHighestBidder: observation.phase === GAME_PHASES.BIDDING && observation.bidding?.highestBidderId === player.playerId,
            isContractor: contract !== null,
            hasInitiative: player.playerId === initiativePlayerId,
            contractProgress: contract !== null && !contract.resigned && observation.roundResult === null ? {
                amount: contract.amount,
                remaining: Math.max(0, contract.amount - player.roundPoints)
            } : null,
            hasPassed: observation.phase === GAME_PHASES.BIDDING && (observation.bidding?.passedPlayerIds.includes(player.playerId) ?? false),
            bid: observation.phase === GAME_PHASES.BIDDING && player.isActive ? { amount: observation.confirmedBids[player.playerId] ?? null } : null
        };
    });
}

// ##############
// Hand interaction from the current observation.
// Взаимодействие с рукой по текущему наблюдению.
// ##############

export function getHandInteraction(observation: TableObservation) {
    const isPlaying = observation.phase === GAME_PHASES.PLAYING;
    const canPlay = isPlaying && observation.currentPlayerId === observation.playerId && observation.resignationPlayerId === null && observation.lastTrick === null;
    const dangerZone = observation.rules.enablePenalties && observation.rules.enableDangerZone;
    const penalizedBluff = observation.rules.enablePenalties && observation.rules.allowBidBluff;

    return {
        canPlay,
        dangerZone,
        allowMarriageHighlights: !dangerZone && !penalizedBluff,
        legalCardIds: canPlay && !dangerZone ? new Set(observation.actions.legalMoves.map(getCardId)) : null,
        marriageCardIds: canPlay ? new Set(observation.actions.marriageMoves.map(getCardId)) : null
    };
}

export function getTableDecision(observation: TableObservation): "review" | "bid" | "challenge" | "take" | "exchange" | "contract" | "resignation" | null {
    const { phase, playerId, currentPlayerId, actions } = observation;
    if (phase === GAME_PHASES.DEALING && observation.handReviewPlayerId === playerId && actions.canRequestRedeal)
        return "review";

    if (phase === GAME_PHASES.BIDDING && observation.bidding !== null) {
        if (observation.challengePlayerId === playerId && actions.canChallenge) return "challenge";
        if (observation.challengePlayerId === null && currentPlayerId === playerId && (actions.nextBid !== null || actions.canPass)) return "bid";
    }

    if (phase === GAME_PHASES.EXCHANGING && currentPlayerId === playerId) {
        if (actions.talonChoices.length > 0) return "take";
        if (observation.selectedTalonIndex !== null && actions.exchangeRecipients.length > 0) return "exchange";
    }

    if (phase === GAME_PHASES.CONTRACT && currentPlayerId === playerId && actions.minContract !== null && actions.maxContract !== null)
        return "contract";

    return phase === GAME_PHASES.PLAYING && observation.resignationPlayerId === playerId ? "resignation" : null;
}

// ##############
// Main menu cards.
// Карты главного меню.
// ##############

/** Draw without replacement for the marriage chance, otherwise show contrasting suits.
 * Для шанса марьяжа тянем без возвращения, иначе показываем карты разных цветов.
 */
export function drawMenuCards(random: () => number): readonly [Card, Card] {
    const ranks = Object.values(RANKS);
    const suits = Object.values(SUITS);
    const size = ranks.length * suits.length;
    const first = Math.floor(random() * size);
    const second = Math.floor(random() * (size - 1));

    function card(index: number): Card {
        return { suit: suits[Math.floor(index / ranks.length)], rank: ranks[index % ranks.length] };
    }

    const pair: [Card, Card] = [card(first), card(second >= first ? second + 1 : second)];
    if (findMarriages(pair).length > 0)
        return pair;

    return [
        { suit: random() < .5 ? SUITS.SPADES : SUITS.CLUBS, rank: ranks[Math.floor(random() * ranks.length)] },
        { suit: random() < .5 ? SUITS.HEARTS : SUITS.DIAMONDS, rank: ranks[Math.floor(random() * ranks.length)] }
    ];
}
