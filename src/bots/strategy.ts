import { GAME_PHASES } from "thousand-game";

import { BOT_DIFFICULTIES } from "./types.ts";
import type { BotStrategy } from "./types.ts";

import { chooseRandomDecision } from "./random.ts";

import { chooseBiddingDecision, chooseChallengeDecision } from "./strategies/bidding.ts";

// ##############
// Computer player strategy selector.
// Выбор стратегии компьютерного игрока.
// ##############

/**
 * Выбирает стратегию согласно профилю бота.
 * Selects a strategy according to the bot profile.
 *
 * (!) EASY uses the original random strategy.
 * (!) NORMAL and HARD use implemented heuristic strategies.
 * > Unimplemented phases fall back to the random strategy.
 */
export const chooseBotDecision: BotStrategy = (observation, profile, stage, random) => {
    // ##############
    // Easy difficulty.
    // Простой уровень сложности.
    // ##############

    if (profile.difficulty === BOT_DIFFICULTIES.EASY)
        return chooseRandomDecision(observation, profile, stage, random);

    // ##############
    // Intelligent bid challenges.
    // Интеллектуальное оспаривание.
    // ##############

    if (stage === "challenge")
        return chooseChallengeDecision(observation, random);

    // ##############
    // Intelligent bidding.
    // Интеллектуальная торговля.
    // ##############

    if (stage === "turn" && observation.phase === GAME_PHASES.BIDDING)
        return chooseBiddingDecision(observation,profile, random);

    // (!) Temporary fallback for remaining game phases.
    // > Replace progressively as new strategies are implemented.
    return chooseRandomDecision(observation, profile, stage, random);
};