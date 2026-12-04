
import { SUITS, RANKS, DEFAULT_GAME_RULES, MARRIAGE_ACE_POINTS, getCardPoints, getCardsPoints, getMarriagePoints, getMaxBid, findMarriages, findAceMarriage } from "thousand-game";

import type { Card, Suit, GameRules } from "thousand-game";

// ##############
// Hand evaluation settings.
// Настройки оценки руки.
// ##############

// (!) Heuristic weights, not actual win probabilities.
// > Index represents the number of missing stronger cards.
const CARD_STRENGTH_WEIGHTS = {
    2: [1, 0.65, 0.38, 0.20, 0.09, 0.03],
    3: [1, 0.45, 0.20, 0.08, 0.03, 0.01]
} as const;

// ##############
// Hand evaluation types.
// Типы оценки руки.
// ##############

export type ActivePlayerCount = 2 | 3;

export type SuitEvaluation = {
    readonly suit: Suit;
    readonly cardCount: number;
    readonly cardPoints: number;

    readonly controlCards: number;
    readonly estimatedTricks: number;

    readonly hasMarriage: boolean;
};

export type HandEvaluation = {
    readonly cardCount: number;
    readonly cardPoints: number;

    readonly aceCount: number;
    readonly tenCount: number;

    readonly controlCards: number;

    readonly marriages: readonly Suit[];
    readonly hasAceMarriage: boolean;
    readonly marriagePoints: number;

    readonly estimatedTricks: number;
    readonly estimatedCardPoints: number;
    readonly estimatedMarriagePoints: number;
    readonly estimatedPoints: number;

    readonly justifiedLimit: number;

    readonly suits: readonly SuitEvaluation[];
};

// ##############
// Card strength evaluation.
// Оценка силы отдельной карты.
// ##############

/**
 * Определяет количество старших карт масти,
 * отсутствующих в руке игрока.
 *
 * Counts stronger cards of the same suit
 * that are missing from the player's hand.
 */
export function countMissingStrongerCards(card: Card, hand: readonly Card[]): number {
    const strongerOwned = hand.filter(owned => owned.suit === card.suit && owned.rank < card.rank).length;
    return card.rank - strongerOwned;
}

/**
 * Возвращает эвристический вес карты.
 * Returns a heuristic card strength weight.
 *
 * (!) A strong card is not a guaranteed trick.
 */
export function evaluateCardStrength(card: Card, hand: readonly Card[], activePlayerCount: ActivePlayerCount): number {
    const missing = countMissingStrongerCards(card, hand);
    return CARD_STRENGTH_WEIGHTS[activePlayerCount][missing];
}

// ##############
// Suit evaluation.
// Оценка отдельной масти.
// ##############

/**
 * Анализирует силу карт одной масти.
 * Evaluates the cards of a single suit.
 */
export function evaluateSuit(suit: Suit, hand: readonly Card[], activePlayerCount: ActivePlayerCount): SuitEvaluation {
    const cards = hand.filter(card => card.suit === suit);
    let controlCards = 0;
    let estimatedTricks = 0;
    for (const card of cards)
    {
        const missing = countMissingStrongerCards(card, cards);
        if (missing === 0) controlCards++;
        estimatedTricks += CARD_STRENGTH_WEIGHTS[activePlayerCount][missing];
    }
    
    const hasMarriage = cards.some(card => card.rank === RANKS.KING) && cards.some(card => card.rank === RANKS.QUEEN);

    return {
        suit: suit,
        cardCount: cards.length,
        cardPoints: getCardsPoints(cards),

        controlCards: controlCards,
        estimatedTricks: estimatedTricks,

        hasMarriage: hasMarriage
    };
}

// ##############
// Marriage evaluation.
// Оценка потенциала марьяжей.
// ##############

/**
 * Оценивает возможные очки от объявления марьяжей.
 * Estimates realizable marriage points.
 *
 * (!) Owning a marriage does not guarantee its declaration.
 */
function estimateMarriagePoints(hand: readonly Card[], marriages: readonly Suit[], hasAceMarriage: boolean, rules: Readonly<GameRules>, activePlayerCount: ActivePlayerCount, estimatedTricks: number): number {
    const standardMarriagePoints = marriages.reduce<number>((sum, suit) => sum + getMarriagePoints(suit), 0);

    // (!) More trick potential provides more opportunities
    // > to obtain the lead and declare a marriage.
    const realization = rules.requireTrickBeforeMarriage ? 0.35 + 0.50 * Math.min(1, estimatedTricks / 3) : 0.85;
    let points = standardMarriagePoints * realization;

    // ##############
    // Ace marriage.
    // Тузовый марьяж.
    // ##############

    if (hasAceMarriage)
    {
        if (!rules.requireTrickBeforeMarriage)
        {
            points += MARRIAGE_ACE_POINTS * 0.90;
        }
        else
        {
            // (!) All four aces must remain in the hand.
            // > The first trick must be won using another card.
            const nonAceStrength = hand.filter(card => card.rank !== RANKS.ACE).reduce((sum, card) => sum + evaluateCardStrength(card, hand, activePlayerCount), 0);
            const aceRealization = 0.10 + 0.70 * Math.min(1, nonAceStrength / 2);
            points += MARRIAGE_ACE_POINTS * aceRealization;
        }
    }

    return points;
}

// ##############
// Complete hand evaluation.
// Полная оценка руки.
// ##############

/**
 * Оценивает потенциальную результативность руки.
 * Evaluates the potential performance of a hand.
 *
 * @param hand - Player's cards. / Карты игрока.
 * @param activePlayerCount - Number of active players.
 * @param rules - Current game rules. / Правила партии.
 *
 * (!) Intended for bidding and pre-play hand evaluation.
 * (!) Never reads opponents' hands or hidden talon cards.
 */
export function evaluateHand(hand: readonly Card[], activePlayerCount: ActivePlayerCount, rules: Readonly<GameRules> = DEFAULT_GAME_RULES): HandEvaluation {
    if (activePlayerCount !== 2 && activePlayerCount !== 3)
        throw new Error("Invalid active player count.");

    const cardPoints = getCardsPoints(hand);

    const aceCount = hand.filter(card => card.rank === RANKS.ACE).length;
    const tenCount = hand.filter(card => card.rank === RANKS.TEN).length;

    const suits = Object.values(SUITS).map(suit => evaluateSuit(suit, hand, activePlayerCount));
    const controlCards = suits.reduce((sum, suit) => sum + suit.controlCards, 0);
    const estimatedTricks = suits.reduce((sum, suit) => sum + suit.estimatedTricks, 0);

    // (!) The maximum bid without marriages equals
    // > the total card points in the deck.
    const deckPoints = getMaxBid([], rules);

    // Estimate retained points from the player's own cards.
    const retainedPoints = hand.reduce((sum, card) => sum + getCardPoints(card) * evaluateCardStrength(card, hand, activePlayerCount), 0);

    // Estimate the proportion of remaining card points
    // that the player may capture through tricks.
    const trickShare = hand.length === 0 ? 0 : estimatedTricks / hand.length;

    const remainingPoints = deckPoints - cardPoints;
    const estimatedCardPoints = Math.min(deckPoints, retainedPoints + remainingPoints * trickShare);

    const marriages = findMarriages(hand);
    const hasAceMarriage = rules.allowAceMarriage && findAceMarriage(hand);
    const justifiedLimit = getMaxBid(hand, rules);
    const marriagePoints = justifiedLimit - deckPoints;
    const estimatedMarriagePoints = estimateMarriagePoints(hand, marriages, hasAceMarriage, rules, activePlayerCount, estimatedTricks);

    return {
        cardCount: hand.length,
        cardPoints: cardPoints,

        aceCount: aceCount,
        tenCount: tenCount,

        controlCards: controlCards,

        marriages: marriages,
        hasAceMarriage: hasAceMarriage,

        marriagePoints: marriagePoints,

        estimatedTricks: estimatedTricks,
        estimatedCardPoints: estimatedCardPoints,
        estimatedMarriagePoints: estimatedMarriagePoints,

        estimatedPoints:
            estimatedCardPoints + estimatedMarriagePoints,

        justifiedLimit: justifiedLimit,

        suits: suits
    };
}