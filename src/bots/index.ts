// ##############
// Public bot API.
// Публичный API компьютерных игроков.
// ##############

export {
    BOT_DIFFICULTIES,
    BOT_RISK_LEVELS,
    BOT_BLUFF_LEVELS
} from "./types.ts";

export type {
    BotDifficulty,
    BotRisk,
    BotBluff,
    BotLanguage,
    BotProfile,
    BotConfig,
    PublicPlayerState,
    PlayerActions,
    PlayerObservation,
    BotDecisionStage,
    BotDecision,
    BotDecisionResult,
    BotStrategy
} from "./types.ts";

// ##############
// Computer player profiles.
// Профили компьютерных игроков.
// ##############

export {
    BOT_PROFILES,
    BOT_IDS,
    getBotProfile,
    getBotName,
    getBotSymbol,
    pickBotIds
} from "./profiles.ts";

export type { BotId } from "./profiles.ts";

// ##############
// Player observation.
// Наблюдение за игровым состоянием.
// ##############

export {
    createPlayerObservation
} from "./observation.ts";

// ##############
// Card memory.
// Память карт.
// ##############

export { createCardMemory, rememberExchange, rememberCompletedTrick, withCardMemory } from "./memory.ts";
export type { CardMemory, VoidSuit } from "./memory.ts";

// ##############
// Hand evaluation.
// Оценка руки.
// ##############

export {
    countMissingStrongerCards,
    evaluateCardStrength,
    evaluateSuit,
    evaluateHand
} from "./evaluation.ts";

export type {
    ActivePlayerCount,
    SuitEvaluation,
    HandEvaluation
} from "./evaluation.ts";

// ##############
// Random strategy.
// Случайная стратегия.
// ##############

export {
    chooseRandomDecision
} from "./random.ts";

// ##############
// Bidding strategy.
// Стратегия торговли.
// ##############

export {
    getBiddingPlan,
    assessBidChallenge,
    chooseBiddingDecision,
    chooseChallengeDecision
} from "./strategies/bidding.ts";

export type {
    BiddingPlan,
    ChallengeAssessment
} from "./strategies/bidding.ts";

// ##############
// Exchange strategy.
// Стратегия обмена.
// ##############

export {
    evaluateGiftCost,
    getExchangePlan,
    shouldRequestTalonRedeal,
    chooseExchangeDecision
} from "./strategies/exchange.ts";

export type {
    ExchangePlan
} from "./strategies/exchange.ts";

// ##############
// Contract strategy.
// Стратегия заказа.
// ##############

export {
    getContractPlan,
    chooseContractDecision,
    assessResignation,
    chooseResignationDecision
} from "./strategies/contract.ts";

export type {
    ContractPlan,
    ResignationAssessment
} from "./strategies/contract.ts";

// ##############
// Trick strategy.
// Стратегия розыгрыша.
// ##############

export {
    evaluateTrickMove,
    getTrickMoveEvaluations,
    chooseTrickDecision
} from "./strategies/tricks.ts";

export type { TrickMoveEvaluation } from "./strategies/tricks.ts";

// ##############
// Strategy selection.
// Выбор стратегии.
// ##############

export {
    chooseBotDecision
} from "./strategy.ts";

// ##############
// Decision execution.
// Исполнение решений.
// ##############

export {
    applyBotDecision
} from "./decision.ts";

// ##############
// Computer opponent session.
// Сессия компьютерных соперников.
// ##############

export { createBotSession } from "./session.ts";
export type { BotSession } from "./session.ts";
