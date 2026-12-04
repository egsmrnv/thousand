
import { GAME_PHASES, BID_STEP, BARREL_SCORE, SCORE_RESET_VALUE, BOLT_PENALTY_LIMIT, getMaxBid } from "thousand-game";

import type { BotProfile, BotDecision, PlayerObservation } from "../types.ts";

import { evaluateHand } from "../evaluation.ts";
import type { HandEvaluation } from "../evaluation.ts";

// ##############
// Contract strategy settings.
// Настройки стратегии заказа.
// ##############

const CONTRACT_RISK_BONUS = [-10, 0, 10] as const;

const RESIGN_DEFICIT = [25, 40, 55] as const;

const BOLT_REDUCTION = 15;
const LOW_TRICK_THRESHOLD = 1;

// ##############
// Contract strategy types.
// Типы стратегии заказа.
// ##############

export type ContractPlan = {
    readonly evaluation: HandEvaluation;

    readonly minContract: number;
    readonly maxContract: number;

    readonly riskBonus: number;
    readonly targetContract: number;
    readonly selectedContract: number;
};

export type ResignationAssessment = {
    readonly evaluation: HandEvaluation;

    readonly deficit: number;
    readonly threshold: number;

    readonly boltRisk: boolean;

    readonly opponentPayout: number;
    readonly estimatedOpponentCardPoints: number;

    readonly createsBarrelThreat: boolean;
    readonly excessivePayout: boolean;

    readonly shouldResign: boolean;
};

// ##############
// Score projection.
// Прогноз изменения общего счёта.
// ##############

/**
 * Оценивает общий счёт после отдельного начисления.
 * Projects the total score after a single score change.
 *
 * (!) Local strategic approximation.
 * > Does not replace authoritative round scoring.
 */
function projectScore(total: number, delta: number, enableScoreReset: boolean): number {
    const result = total + delta;
    if (enableScoreReset && Math.abs(result) === SCORE_RESET_VALUE)
        return 0;

    return Math.min(result, BARREL_SCORE);
}

/**
 * Оценивает выплату половины заказа при росписи.
 * Estimates the rounded resignation payout.
 *
 * (!) Exact halfway values are rounded down.
 */
function getResignationPayout(amount: number): number {
    const half = amount / 2;

    return Math.ceil((half - BID_STEP / 2) / BID_STEP) * BID_STEP;
}

// ##############
// Contract plan.
// План окончательного заказа.
// ##############

/**
 * Формирует план окончательного заказа.
 * Creates the final contract plan.
 */
export function getContractPlan(observation: PlayerObservation, profile: BotProfile): ContractPlan {
    const { minContract, maxContract } = observation.actions;

    if (observation.phase !== GAME_PHASES.CONTRACT || observation.currentPlayerId !== observation.playerId || minContract === null || maxContract === null)
        throw new Error("Contract is not available.");

    const activeCount = observation.players.filter(player => player.isActive).length;

    if (activeCount !== 2 && activeCount !== 3)
        throw new Error("Invalid active player count.");

    const player = observation.players.find(player => player.playerId === observation.playerId);

    if (player === undefined)
        throw new Error("Contract player not found.");

    const evaluation = evaluateHand(observation.hand, activeCount, observation.rules);

    const riskBonus = CONTRACT_RISK_BONUS[profile.risk];

    const estimatedTarget = Math.floor((evaluation.estimatedPoints + riskBonus) / BID_STEP) * BID_STEP;
    const targetContract = Math.max(minContract, Math.min(maxContract, estimatedTarget));

    let selectedContract = minContract;

    // (!) On the barrel, the minimum contract is sufficient
    // > to win the game if fulfilled.
    if (player.totalPoints !== BARREL_SCORE)
    {
        let bestScore = projectScore(player.totalPoints, minContract, observation.rules.enableScoreReset);

        // (!) Prefer the smallest contract producing
        // > the highest projected successful score.
        for (let amount = minContract + BID_STEP; amount <= targetContract; amount += BID_STEP)
        {
            const projected = projectScore(player.totalPoints, amount, observation.rules.enableScoreReset);

            if (projected > bestScore)
            {
                bestScore = projected;
                selectedContract = amount;
            }
        }
    }

    return {
        evaluation: evaluation,

        minContract: minContract,
        maxContract: maxContract,

        riskBonus: riskBonus,
        targetContract: targetContract,
        selectedContract: selectedContract
    };
}

/**
 * Выбирает окончательный заказ.
 * Chooses the final contract.
 */
export function chooseContractDecision(observation: PlayerObservation, profile: BotProfile): BotDecision {
    const plan = getContractPlan(observation, profile);

    return {
        kind: "declareContract",
        amount: plan.selectedContract
    };
}

// ##############
// Resignation assessment.
// Оценка целесообразности росписи.
// ##############

/**
 * Анализирует целесообразность росписи.
 * Assesses whether contract resignation is worthwhile.
 *
 * (!) Estimates are not actual future round results.
 */
export function assessResignation(observation: PlayerObservation, profile: BotProfile): ResignationAssessment {
    if (observation.phase !== GAME_PHASES.PLAYING || !observation.actions.canResign || observation.contract === null || observation.contract.playerId !== observation.playerId)
        throw new Error("Resignation is not available.");

    const activePlayers = observation.players.filter(player => player.isActive);
    const activeCount = activePlayers.length;

    if (activeCount !== 2 && activeCount !== 3)
        throw new Error("Invalid active player count.");

    const player = activePlayers.find(player => player.playerId === observation.playerId);

    if (player === undefined)
        throw new Error("Resignation player not found.");

    const evaluation = evaluateHand(observation.hand, activeCount, observation.rules);
    const amount = observation.contract.amount;
    const deficit = amount - evaluation.estimatedPoints;

    // (!) Resignation does not produce bolts.
    const boltRisk = observation.rules.enableBolts && player.bolts === BOLT_PENALTY_LIMIT - 1 && evaluation.estimatedTricks < LOW_TRICK_THRESHOLD;
    const threshold = RESIGN_DEFICIT[profile.risk] - (boltRisk ? BOLT_REDUCTION : 0);

    const opponentPayout = getResignationPayout(amount);
    const opponents = activePlayers.filter(opponent => opponent.playerId !== observation.playerId);

    // (!) Opponents already on the barrel receive no
    // > ordinary resignation payout.
    const payoutRecipients = opponents.filter(opponent => opponent.totalPoints !== BARREL_SCORE);

    const createsBarrelThreat = payoutRecipients.some(opponent => projectScore(opponent.totalPoints, opponentPayout, observation.rules.enableScoreReset) === BARREL_SCORE);

    // (!) Approximate the remaining card points.
    // > Marriage bonuses and uneven distribution are unknown.
    const deckPoints = getMaxBid([], observation.rules);

    const estimatedOpponentCardPoints = Math.max(0, deckPoints - evaluation.estimatedCardPoints) / opponents.length;
    const excessivePayout = payoutRecipients.length > 0 && opponentPayout > estimatedOpponentCardPoints;
    const shouldResign = deficit >= threshold && !createsBarrelThreat && !excessivePayout;

    return {
        evaluation: evaluation,

        deficit: deficit,
        threshold: threshold,

        boltRisk: boltRisk,

        opponentPayout: opponentPayout,
        estimatedOpponentCardPoints:
            estimatedOpponentCardPoints,

        createsBarrelThreat: createsBarrelThreat,
        excessivePayout: excessivePayout,

        shouldResign: shouldResign
    };
}

// ##############
// Resignation decision.
// Решение о росписи.
// ##############

/**
 * Выбирает роспись или продолжение розыгрыша.
 * Chooses resignation or continuation of play.
 */
export function chooseResignationDecision(observation: PlayerObservation, profile: BotProfile): BotDecision {
    if (observation.phase !== GAME_PHASES.PLAYING)
        throw new Error("Resignation is not available.");

    // (!) The engine determines eligibility.
    if (!observation.actions.canResign)
        return { kind: "skip" };

    const assessment = assessResignation(observation, profile);

    return assessment.shouldResign ? { kind: "resignContract" } : { kind: "skip" };
}