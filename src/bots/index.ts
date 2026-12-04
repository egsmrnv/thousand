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
// Bot strategies.
// Стратегии компьютерных игроков.
// ##############

export {
    chooseRandomDecision
} from "./random.ts";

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