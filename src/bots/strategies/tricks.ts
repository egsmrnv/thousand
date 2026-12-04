import { GAME_PHASES, SUITS, RANKS, BARREL_SCORE, BOLT_PENALTY_LIMIT, MARRIAGE_ACE_POINTS, getCardId, getCardPoints, getCardsPoints, getMarriagePoints, getHandMarriagePoints, beats, getTrickWinner } from "thousand-game";
import type { Card, Suit, PlayedCard } from "thousand-game";

import { BOT_DIFFICULTIES } from "../types.ts";
import type { BotProfile, BotDecision, PlayerObservation } from "../types.ts";

import type { CardMemory } from "../memory.ts";
import { evaluateCardStrength } from "../evaluation.ts";

// ##############
// Trick strategy settings.
// Настройки стратегии розыгрыша.
// ##############

const THREAT_WEIGHT = [0.35, 0.25, 0.15] as const;
const CONTRACT_PRIORITY = 1.25;
const CONTROL_CARD_COST = 4;
const TRUMP_RESERVE_COST = 3;
const LEAD_VALUE = 4;
const FIRST_TRICK_VALUE = 8;
const THIRD_BOLT_VALUE = 16;
const MARRIAGE_ACCESS_VALUE = 4;
const MARRIAGE_LOSS_WEIGHT = 0.60;
const LAST_TALON_VALUE = 10;

// ##############
// Trick strategy types.
// Типы стратегии розыгрыша.
// ##############

export type TrickMoveEvaluation = {
    readonly card: Card;
    readonly declareMarriage: boolean;
    readonly effectiveTrump: Suit | null;
    readonly currentlyWinning: boolean;
    readonly remainingPlayers: number;
    readonly threatCount: number;
    readonly security: number;
    readonly trickPoints: number;
    readonly cardPoints: number;
    readonly talonValue: number;
    readonly marriageBonus: number;
    readonly marriageLoss: number;
    readonly leadValue: number;
    readonly preservationCost: number;
    readonly contractPriority: number;
    readonly utility: number;
};

// ##############
// Unknown cards and trick security.
// Неизвестные карты и надёжность взятки.
// ##############

/**
 * Возвращает память только для сложной стратегии.
 * Returns memory only for the hard strategy.
 */
function getActiveMemory(observation: PlayerObservation, profile: BotProfile): CardMemory | undefined {
    if (profile.difficulty !== BOT_DIFFICULTIES.HARD || observation.memory === undefined)
        return undefined;

    if (observation.memory.observerId !== observation.playerId || observation.memory.roundNumber !== observation.roundNumber)
        throw new Error("Card memory does not match observation.");

    return observation.memory;
}

/**
 * Считает потенциально перебивающие карты.
 * Counts potentially beating cards.
 *
 * (!) A card is counted once, even if several opponents might hold it.
 * > Missing information is not proof that a card is unavailable.
 */
function countThreats(observation: PlayerObservation, card: Card, trump: Suit | null, memory: CardMemory | undefined): number {
    const known = new Set([...observation.hand.map(getCardId), ...observation.currentTrick.map(play => getCardId(play.card)), ...(memory?.playedCards.map(play => getCardId(play.card)) ?? [])]);

    const remaining = observation.players.filter(player => player.isActive && player.playerId !== observation.playerId && !observation.currentTrick.some(play => play.playerId === player.playerId));
    const leadingSuit = observation.currentTrick[0]?.card.suit ?? card.suit;
    let count = 0;

    for (const suit of Object.values(SUITS))
    {
        for (const rank of Object.values(RANKS))
        {
            const candidate: Card = { suit, rank };
            const id = getCardId(candidate);

            if (known.has(id) || !beats(candidate, card, trump))
                continue;

            if (memory !== undefined)
            {
                const owner = memory.knownOwners.find(entry => getCardId(entry.card) === id);

                const possible = remaining.some(player => {
                    if (owner !== undefined && owner.recipientId !== player.playerId)
                        return false;

                    if (memory.voidSuits.some(entry => entry.playerId === player.playerId && entry.suit === suit))
                        return false;

                    // (!) A known unplayed leading-suit card forces following suit.
                    if (suit !== leadingSuit && memory.knownOwners.some(entry => entry.recipientId === player.playerId && entry.card.suit === leadingSuit && !known.has(getCardId(entry.card))))
                        return false;

                    return true;
                });

                if (!possible)
                    continue;
            }

            count++;
        }
    }

    return count;
}

/**
 * Учитывает уже вышедшие старшие карты при оценке резерва.
 * Accounts for spent higher cards when evaluating reserve value.
 */
function getStrengthReference(observation: PlayerObservation, memory: CardMemory | undefined): readonly Card[] {
    if (memory === undefined)
        return observation.hand;

    const cards = new Map<number, Card>();
    for (const card of [...observation.hand, ...memory.playedCards.map(play => play.card), ...observation.currentTrick.map(play => play.card)])
        cards.set(getCardId(card), card);

    return [...cards.values()];
}

// ##############
// Individual move evaluation.
// Оценка отдельного хода.
// ##############

/**
 * Оценивает допустимый ход и возможное объявление марьяжа.
 * Evaluates a legal move and an optional marriage declaration.
 *
 * (!) The security weight is not a calibrated probability.
 * (!) No access to GameState or opponents' private cards.
 */
export function evaluateTrickMove(observation: PlayerObservation, profile: BotProfile, card: Card, declareMarriage: boolean = false): TrickMoveEvaluation {
    const activeCount = observation.players.filter(player => player.isActive).length;

    if (activeCount !== 2 && activeCount !== 3)
        throw new Error("Invalid active player count.");

    const player = observation.players.find(entry => entry.playerId === observation.playerId && entry.isActive);

    if (observation.phase !== GAME_PHASES.PLAYING || observation.currentPlayerId !== observation.playerId || observation.contract === null || player === undefined || observation.currentTrick.length >= activeCount)
        throw new Error("Trick play is not available.");

    if (!observation.actions.legalMoves.some(legal => legal.suit === card.suit && legal.rank === card.rank))
        throw new Error("Illegal trick candidate.");

    if (typeof declareMarriage !== "boolean")
        throw new Error("Invalid marriage option.");

    if (declareMarriage && !observation.actions.marriageMoves.some(legal => legal.suit === card.suit && legal.rank === card.rank))
        throw new Error("Illegal marriage candidate.");

    const cardId = getCardId(card);
    const remainingHand = observation.hand.filter(owned => getCardId(owned) !== cardId);
    const isLastTrick = remainingHand.length === 0;

    // (!) A standard marriage immediately changes the trump.
    // > An Ace marriage leaves it unchanged.
    const effectiveTrump = declareMarriage && card.rank !== RANKS.ACE ? card.suit : observation.trump.suit;
    const marriageBonus = !declareMarriage ? 0 : card.rank === RANKS.ACE ? MARRIAGE_ACE_POINTS : getMarriagePoints(card.suit);
    const trick: PlayedCard[] = [...observation.currentTrick, { playerId: observation.playerId, card }];

    const winner = getTrickWinner(trick, effectiveTrump);
    const currentlyWinning = winner?.playerId === observation.playerId;
    const remainingPlayers = activeCount - trick.length;

    const memory = getActiveMemory(observation, profile);
    const threatCount = currentlyWinning && remainingPlayers > 0 ? countThreats(observation, card, effectiveTrump, memory) : 0;

    const security = currentlyWinning ? 1 / (1 + THREAT_WEIGHT[profile.risk] * threatCount * remainingPlayers) : 0;

    const cardPoints = getCardPoints(card);
    const trickPoints = getCardsPoints(trick.map(play => play.card));
    const talonValue = isLastTrick && observation.players.length === 2 ? LAST_TALON_VALUE : 0;

    // ##############
    // Marriage preservation.
    // Сохранение марьяжей.
    // ##############

    const beforeMarriage = getHandMarriagePoints(observation.hand, observation.rules);
    const afterMarriage = getHandMarriagePoints(remainingHand, observation.rules);

    // (!) Declared points must not be charged as a lost marriage.
    const marriageLoss = MARRIAGE_LOSS_WEIGHT * Math.max(0, beforeMarriage - afterMarriage - marriageBonus);

    // ##############
    // Future card and lead value.
    // Ценность будущих карт и права хода.
    // ##############

    const preservationCost = isLastTrick ? 0 : CONTROL_CARD_COST * evaluateCardStrength(card, getStrengthReference(observation, memory), activeCount) + (effectiveTrump !== null && card.suit === effectiveTrump ? TRUMP_RESERVE_COST : 0);
    let leadValue = isLastTrick ? 0 : LEAD_VALUE;

    if (player.tricksWon === 0)
    {
        // (!) A player on the barrel does not accumulate bolts.
        if (observation.rules.enableBolts && player.totalPoints !== BARREL_SCORE)
            leadValue += player.bolts === BOLT_PENALTY_LIMIT - 1 ? THIRD_BOLT_VALUE : FIRST_TRICK_VALUE;

        if (!isLastTrick && observation.rules.requireTrickBeforeMarriage && afterMarriage > 0)
            leadValue += MARRIAGE_ACCESS_VALUE;
    }

    const contractPriority = observation.contract.playerId === observation.playerId && player.roundPoints < observation.contract.amount ? CONTRACT_PRIORITY : 1;
    const utility = contractPriority * (marriageBonus + security * (trickPoints + talonValue) - cardPoints) + security * leadValue - preservationCost - marriageLoss;

    return {
        card: { suit: card.suit, rank: card.rank },
        declareMarriage,
        effectiveTrump,
        currentlyWinning,
        remainingPlayers,
        threatCount,
        security,
        trickPoints,
        cardPoints,
        talonValue,
        marriageBonus,
        marriageLoss,
        leadValue,
        preservationCost,
        contractPriority,
        utility
    };
}

// ##############
// Trick decision.
// Решение о розыгрыше.
// ##############

/**
 * Оценивает все допустимые варианты хода.
 * Evaluates every legal card play.
 */
export function getTrickMoveEvaluations(observation: PlayerObservation, profile: BotProfile): TrickMoveEvaluation[] {
    const evaluations: TrickMoveEvaluation[] = [];
    const cards = [...observation.actions.legalMoves].sort((a, b) => getCardId(a) - getCardId(b));

    for (const card of cards)
    {
        evaluations.push(evaluateTrickMove(observation, profile, card));

        if (observation.actions.marriageMoves.some(legal => getCardId(legal) === getCardId(card)))
            evaluations.push(evaluateTrickMove(observation, profile, card, true));
    }

    // (!) Stable tie-breaking: declaration, weaker rank, then card ID.
    return evaluations.sort((a, b) => b.utility - a.utility || Number(b.declareMarriage) - Number(a.declareMarriage) || b.card.rank - a.card.rank || getCardId(a.card) - getCardId(b.card));
}

/**
 * Выбирает допустимый ход с максимальной полезностью.
 * Chooses the legal move with the highest utility.
 */
export function chooseTrickDecision(observation: PlayerObservation, profile: BotProfile): BotDecision {
    const best = getTrickMoveEvaluations(observation, profile)[0];

    if (best === undefined)
        throw new Error("No legal trick decision available.");

    return {
        kind: "playCard",
        card: best.card,
        declareMarriage: best.declareMarriage
    };
}
