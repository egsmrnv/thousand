
import { GAME_PHASES, BARREL_SCORE, WIN_SCORE, RANKS, getCardId, getCardPoints, getMarriagePoints } from "thousand-game";
import type { Card, CardTransfer } from "thousand-game";

import type { BotProfile, BotDecision, PlayerObservation } from "../types.ts";

import { evaluateHand } from "../evaluation.ts";
import type { HandEvaluation } from "../evaluation.ts";

// ##############
// Exchange strategy settings.
// Настройки стратегии обмена.
// ##############

const GIFT_POINTS_WEIGHT = 0.50;
const GIFT_MARRIAGE_WEIGHT = 0.10;

const REDEAL_MARGIN = [0, 10, 20] as const;
const DRUM_RESERVE_COST = 10;

// ##############
// Exchange strategy types.
// Типы стратегии обмена.
// ##############

export type ExchangePlan = {
    readonly transfers: readonly CardTransfer[];

    readonly remainingHand: readonly Card[];
    readonly evaluation: HandEvaluation;

    readonly giftCost: number;
    readonly utility: number;
};

// ##############
// Card transfer evaluation.
// Оценка передаваемой карты.
// ##############

/**
 * Оценивает потенциальное усиление соперника.
 * Estimates the potential benefit of a transferred card.
 *
 * (!) Does not inspect the recipient's hand.
 */
export function evaluateGiftCost(card: Card, hand: readonly Card[]): number {
    let cost = getCardPoints(card) * GIFT_POINTS_WEIGHT;

    if (card.rank === RANKS.KING || card.rank === RANKS.QUEEN)
    {
        const partnerRank = card.rank === RANKS.KING ? RANKS.QUEEN : RANKS.KING;
        const partnerOwned = hand.some(owned => owned.suit === card.suit && owned.rank === partnerRank);

        // (!) A missing partner may belong to an opponent.
        // > This is a heuristic risk, not a probability.
        if (!partnerOwned)
            cost += getMarriagePoints(card.suit) * GIFT_MARRIAGE_WEIGHT;
    }

    return cost;
}

// ##############
// Card combinations.
// Комбинации передаваемых карт.
// ##############

/**
 * Формирует все сочетания карт заданного размера.
 * Generates all card combinations of the requested size.
 */
function getCardCombinations(cards: readonly Card[], count: number): Card[][] {
    const combinations: Card[][] = [];

    function collect(start: number, selected: Card[]): void {
        if (selected.length === count)
        {
            combinations.push([...selected]);
            return;
        }

        const remaining = count - selected.length;

        for (let i = start; i <= cards.length - remaining; i++)
        {
            selected.push(cards[i]);

            collect(i + 1, selected);

            selected.pop();
        }
    }

    collect(0, []);

    return combinations;
}

// ##############
// Recipient selection.
// Распределение карт между соперниками.
// ##############

/**
 * Распределяет выбранные карты между получателями.
 * Assigns selected cards to opponents.
 */
function assignTransfers(observation: PlayerObservation, cards: readonly Card[]): CardTransfer[] {
    const recipients = observation.actions.exchangeRecipients
        .map(id => {
            const player = observation.players.find(player => player.playerId === id);

            if (player === undefined)
                throw new Error("Exchange recipient not found.");

            return player;
        }).sort((a, b) => b.totalPoints - a.totalPoints || a.playerId - b.playerId);

    // (!) Give the lower estimated benefit
    // > to the opponent with the higher total score.
    const sortedCards = [...cards].sort((a, b) => evaluateGiftCost(a, observation.hand) - evaluateGiftCost(b, observation.hand) || b.rank - a.rank || getCardId(a) - getCardId(b));

    return recipients.map((recipient, index) => ({
        recipientId: recipient.playerId,

        card: {
            suit: sortedCards[index].suit,
            rank: sortedCards[index].rank
        }
    }));
}

// ##############
// Exchange plan.
// План обмена.
// ##############

/**
 * Находит наиболее выгодный вариант обмена.
 * Finds the highest-utility card exchange.
 *
 * (!) Evaluates every possible remaining hand.
 * (!) Never reads opponents' private cards.
 */
export function getExchangePlan(observation: PlayerObservation): ExchangePlan {
    const recipients = observation.actions.exchangeRecipients;

    if (observation.phase !== GAME_PHASES.EXCHANGING || observation.currentPlayerId !== observation.playerId || recipients.length === 0)
        throw new Error("Card exchange is not available.");

    const activeCount = observation.players.filter(player => player.isActive).length;

    if (activeCount !== 2 && activeCount !== 3)
        throw new Error("Invalid active player count.");

    if (recipients.length !== activeCount - 1 || observation.hand.length !== (activeCount === 2 ? 12 : 10))
        throw new Error("Invalid exchange state.");

    // (!) Stable ordering makes equal-utility choices reproducible.
    const hand = [...observation.hand].sort((a, b) => getCardId(a) - getCardId(b));
    const combinations = getCardCombinations(hand, recipients.length);

    let best: ExchangePlan | null = null;

    for (const cards of combinations)
    {
        const transferredIds = new Set(cards.map(getCardId));

        const remainingHand = hand.filter(card => !transferredIds.has(getCardId(card)));
        const evaluation = evaluateHand(remainingHand, activeCount, observation.rules);

        const giftCost = cards.reduce((sum, card) => sum + evaluateGiftCost(card, hand),0);

        const utility = evaluation.estimatedPoints - giftCost;
        const better = best === null || utility > best.utility || (utility === best.utility && evaluation.estimatedPoints > best.evaluation.estimatedPoints);

        if (better)
        {
            best = {
                transfers: assignTransfers(observation, cards), remainingHand: remainingHand.map(card => ({ suit: card.suit, rank: card.rank })),
                evaluation: evaluation,
                giftCost: giftCost,
                utility: utility
            };
        }
    }

    if (best === null)
        throw new Error("No exchange plan available.");

    return best;
}

// ##############
// Talon redeal strategy.
// Стратегия пересдачи по прикупу.
// ##############

/**
 * Определяет целесообразность пересдачи.
 * Determines whether a talon redeal is worthwhile.
 */
export function shouldRequestTalonRedeal(observation: PlayerObservation, profile: BotProfile, plan: ExchangePlan): boolean {
    if (!observation.actions.canRequestTalonRedeal)
        return false;

    const player = observation.players.find(player => player.playerId === observation.playerId);

    if (player === undefined || observation.bidding === null)
        throw new Error("Invalid talon redeal state.");

    // (!) Project the mandatory contract after exchange.
    const requiredContract = player.totalPoints === BARREL_SCORE ? Math.max(observation.bidding.currentBid, WIN_SCORE - BARREL_SCORE) : observation.bidding.currentBid;
    const reserveCost = observation.rules.enableDrums ? Math.max(0, 3 - player.drumsRemaining) * DRUM_RESERVE_COST : 0;
    const margin = REDEAL_MARGIN[profile.risk] + reserveCost;

    return plan.evaluation.estimatedPoints < requiredContract - margin;
}

// ##############
// Strategic exchange decision.
// Интеллектуальное решение об обмене.
// ##############

/**
 * Выбирает прикуп, пересдачу или обмен картами.
 * Chooses talon selection, redeal or card exchange.
 */
export function chooseExchangeDecision(observation: PlayerObservation, profile: BotProfile, random: () => number): BotDecision {
    if (observation.phase !== GAME_PHASES.EXCHANGING || observation.currentPlayerId !== observation.playerId)
        throw new Error("Exchange is not available.");

    const choices = observation.actions.talonChoices;

    // (!) Closed talons are indistinguishable to the bot.
    if (choices.length > 0)
    {
        if (choices.length === 1)
        {
            return {
                kind: "takeTalon",
                index: choices[0]
            };
        }

        const sample = random();

        if (!Number.isFinite(sample) || sample < 0 || sample >= 1)
            throw new Error("Invalid random value.");

        return {
            kind: "takeTalon",
            index: choices[Math.floor(sample * choices.length)]
        };
    }

    const plan = getExchangePlan(observation);

    if (shouldRequestTalonRedeal(observation, profile, plan))
        return { kind: "requestTalonRedeal" };

    return {
        kind: "exchangeCards",
        transfers: plan.transfers
    };
}