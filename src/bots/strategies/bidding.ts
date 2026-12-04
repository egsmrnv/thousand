
import { GAME_PHASES, SUITS, RANKS, BID_STEP, MAX_BLUFF_BID, MARRIAGE_ACE_POINTS, getCardId, getMaxBid, getMarriagePoints, findMarriages, findAceMarriage } from "thousand-game";

import type { Card } from "thousand-game";
import type { BotProfile, BotDecision, PlayerObservation } from "../types.ts";

import { evaluateHand } from "../evaluation.ts";
import type { HandEvaluation } from "../evaluation.ts";

// ##############
// Bidding strategy settings.
// Настройки стратегии торговли.
// ##############

const RISK_BONUS = [0, 10, 20] as const;

const BLUFF_CHANCE = [0, 0.15, 0.40] as const;
const BLUFF_MARGIN = [0, 10, 25] as const;

// ##############
// Bidding strategy types.
// Типы стратегии торговли.
// ##############

export type BiddingPlan = {
    readonly evaluation: HandEvaluation;

    readonly talonBonus: number;
    readonly riskBonus: number;

    readonly targetBid: number;
    readonly justifiedLimit: number;

    readonly bluffLimit: number | null;
};

export type ChallengeAssessment = {
    readonly bidderId: number;
    readonly currentBid: number;

    readonly requiredMarriagePoints: number;
    readonly expectedMarriagePoints: number;

    readonly opponentBidUpperBound: number;
    readonly impossible: boolean;
};

type PossibleMarriage = {
    readonly points: number;
    readonly cardsRequired: number;
};

// ##############
// Random event helper.
// Вспомогательная функция случайного события.
// ##############

function chance(probability: number, random: () => number): boolean {
    if (probability <= 0)
        return false;

    if (probability >= 1)
        return true;

    const sample = random();

    if (!Number.isFinite(sample) || sample < 0 || sample >= 1)
        throw new Error("Invalid random value.");

    return sample < probability;
}

// ##############
// Bidding plan.
// План торговли.
// ##############

/**
 * Формирует план торговли на основе оценки руки.
 * Creates a bidding plan using hand evaluation.
 */
export function getBiddingPlan(observation: PlayerObservation, profile: BotProfile): BiddingPlan {
    const activeCount = observation.players.filter(player => player.isActive).length;

    if (activeCount !== 2 && activeCount !== 3)
        throw new Error("Invalid active player count.");

    const evaluation = evaluateHand(observation.hand, activeCount, observation.rules);

    // (!) Small speculative allowance for hand improvement.
    // > The actual talon cards remain unknown.
    const talonBonus = activeCount === 2 ? 5 : 8;
    const riskBonus = RISK_BONUS[profile.risk];

    const estimatedTarget = evaluation.estimatedPoints + talonBonus + riskBonus;
    const targetBid = Math.max(0, Math.floor(estimatedTarget / BID_STEP) * BID_STEP);

    const justifiedLimit = evaluation.justifiedLimit;
    let bluffLimit: number | null = null;

    // (!) Bluffing requires both rule settings.
    if (observation.rules.allowBidBluff && observation.rules.enablePenalties && profile.bluff > 0)
    {
        const margin = BLUFF_MARGIN[profile.bluff];
        const limit = Math.min(MAX_BLUFF_BID, justifiedLimit + margin, targetBid + margin);

        if (limit > justifiedLimit)
            bluffLimit = limit;
    }

    return {
        evaluation: evaluation,

        talonBonus: talonBonus,
        riskBonus: riskBonus,

        targetBid: targetBid,
        justifiedLimit: justifiedLimit,

        bluffLimit: bluffLimit
    };
}

// ##############
// Strategic bidding decision.
// Интеллектуальное решение о ставке.
// ##############

/**
 * Выбирает повышение ставки или пас.
 * Chooses whether to raise or pass.
 */
export function chooseBiddingDecision(observation: PlayerObservation, profile: BotProfile, random: () => number): BotDecision {
    if (observation.phase !== GAME_PHASES.BIDDING || observation.currentPlayerId !== observation.playerId)
        throw new Error("Bidding is not available.");

    const nextBid = observation.actions.nextBid;

    if (nextBid !== null)
    {
        const plan = getBiddingPlan(observation, profile);

        // (!) Justified raise within the estimated target.
        if (nextBid <= plan.justifiedLimit && nextBid <= plan.targetBid)
        {
            return {
                kind: "raiseBid",
                amount: nextBid
            };
        }

        // (!) A bluff is a separate personality decision.
        if (nextBid > plan.justifiedLimit && plan.bluffLimit !== null && nextBid <= plan.bluffLimit && chance(BLUFF_CHANCE[profile.bluff], random))
        {
            return {
                kind: "raiseBid",
                amount: nextBid
            };
        }
    }

    if (observation.actions.canPass)
        return { kind: "passBid" };

    throw new Error("No bidding action available.");
}

// ##############
// Unknown cards.
// Неизвестные карты.
// ##############

/**
 * Формирует множество неизвестных карт.
 * Creates a set of unknown cards.
 *
 * (!) Contains no actual information about opponents' hands.
 */
function getUnknownCards(observation: PlayerObservation): Card[] {
    const knownIds = new Set(observation.hand.map(getCardId));
    const unknown: Card[] = [];

    for (const suit of Object.values(SUITS))
    {
        for (const rank of Object.values(RANKS))
        {
            const card: Card = {
                suit: suit,
                rank: rank
            };

            if (!knownIds.has(getCardId(card)))
                unknown.push(card);
        }
    }

    return unknown;
}

// ##############
// Possible opponent marriages.
// Возможные марьяжи соперника.
// ##############

function getPossibleMarriages(unknown: readonly Card[], observation: PlayerObservation): PossibleMarriage[] {
    const marriages: PossibleMarriage[] = findMarriages(unknown).map(suit => ({ points: getMarriagePoints(suit), cardsRequired: 2 }));

    if (observation.rules.allowAceMarriage && findAceMarriage(unknown))
        marriages.push({ points: MARRIAGE_ACE_POINTS, cardsRequired: 4 });

    return marriages;
}

// ##############
// Marriage probability.
// Вероятность наличия марьяжа.
// ##############

/**
 * Вероятность нахождения всех заданных карт в руке
 * при равномерном распределении неизвестных карт.
 *
 * Probability that all specified cards are present
 * in a uniformly distributed unknown hand.
 */
function probabilityAllCards(unknownCount: number, handSize: number, required: number): number {
    if (handSize < required || unknownCount < required || handSize > unknownCount)
        return 0;

    let probability = 1;

    for (let i = 0; i < required; i++)
        probability *= (handSize - i) / (unknownCount - i);

    return probability;
}

// ##############
// Maximum possible marriage bonus.
// Максимально возможный бонус марьяжей.
// ##############

/**
 * Определяет верхний предел очков марьяжей
 * с учётом количества карт в руке соперника.
 *
 * Determines the maximum possible marriage bonus
 * within the opponent's hand size.
 */
function getMaximumPossibleBonus(marriages: readonly PossibleMarriage[], handSize: number): number {
    let maximum = 0;

    // (!) Standard and Ace marriages use distinct cards.
    // > At most five combinations exist.
    const combinationCount = 2 ** marriages.length;

    for (let mask = 0; mask < combinationCount; mask++)
    {
        let usedCards = 0;
        let points = 0;

        for (let i = 0; i < marriages.length; i++)
        {
            if ((mask & (1 << i)) !== 0)
            {
                usedCards += marriages[i].cardsRequired;
                points += marriages[i].points;
            }
        }

        if (usedCards <= handSize)
            maximum = Math.max(maximum, points);
    }

    return maximum;
}

// ##############
// Bid challenge assessment.
// Оценка обоснованности чужой ставки.
// ##############

/**
 * Анализирует чужую ставку без доступа к чужой руке.
 * Assesses an opponent's bid without seeing their hand.
 */
export function assessBidChallenge(observation: PlayerObservation): ChallengeAssessment {
    if (observation.phase !== GAME_PHASES.BIDDING || observation.bidding === null)
        throw new Error("Bidding is not active.");

    const bidding = observation.bidding;

    if (bidding.highestBidderId === observation.playerId)
        throw new Error("Cannot assess own bid as a challenge.");

    const bidder = observation.players.find(player => player.playerId === bidding.highestBidderId);

    if (bidder === undefined)
        throw new Error("Bidder not found.");

    const unknown = getUnknownCards(observation);

    const possibleMarriages = getPossibleMarriages(unknown, observation);

    const deckPoints = getMaxBid([], observation.rules);

    const requiredMarriagePoints = Math.max(0, bidding.currentBid - deckPoints);
    const expectedMarriagePoints = possibleMarriages.reduce((sum, marriage) => sum + marriage.points * probabilityAllCards(unknown.length, bidder.handSize, marriage.cardsRequired), 0);

    const maximumBonus = getMaximumPossibleBonus(possibleMarriages, bidder.handSize);
    const opponentBidUpperBound = deckPoints + maximumBonus;

    return {
        bidderId: bidder.playerId,
        currentBid: bidding.currentBid,

        requiredMarriagePoints: requiredMarriagePoints,
        expectedMarriagePoints: expectedMarriagePoints,

        opponentBidUpperBound: opponentBidUpperBound,

        impossible:
            bidding.currentBid > opponentBidUpperBound
    };
}

// ##############
// Strategic challenge decision.
// Интеллектуальное решение об оспаривании.
// ##############

/**
 * Определяет необходимость оспаривания ставки.
 * Determines whether an opponent's bid should be challenged.
 */
export function chooseChallengeDecision(observation: PlayerObservation, random: () => number): BotDecision {
    if (observation.phase !== GAME_PHASES.BIDDING)
        throw new Error("Challenge is not available.");

    if (!observation.actions.canChallenge)
        return { kind: "skip" };

    const assessment = assessBidChallenge(observation);

    // (!) No marriages are required for this bid.
    if (assessment.requiredMarriagePoints === 0)
        return { kind: "skip" };

    // (!) The opponent cannot legally justify this bid.
    if (assessment.impossible)
        return { kind: "challengeBid" };

    // (!) Expected marriage points are a statistical prior,
    // > not evidence of the opponent's actual cards.
    const suspicion = assessment.requiredMarriagePoints / Math.max(1, assessment.expectedMarriagePoints);

    const probability = suspicion >= 3 ? 0.65 : suspicion >= 2 ? 0.35 : suspicion >= 1 ? 0.15 : 0.05;

    if (chance(probability, random))
        return { kind: "challengeBid" };

    return { kind: "skip" };
}