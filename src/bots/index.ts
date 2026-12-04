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
    PlayerObservation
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