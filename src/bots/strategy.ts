import { GAME_PHASES } from "thousand-game";

import { BOT_DIFFICULTIES } from "./types.ts";
import type { BotStrategy } from "./types.ts";

import { chooseRandomDecision } from "./random.ts";

import { chooseBiddingDecision, chooseChallengeDecision } from "./strategies/bidding.ts";
import { chooseExchangeDecision } from "./strategies/exchange.ts";
import { chooseContractDecision, chooseResignationDecision } from "./strategies/contract.ts";
import { chooseTrickDecision } from "./strategies/tricks.ts";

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
        return chooseBiddingDecision(observation, profile, random);

    // ##############
    // Intelligent exchange.
    // Интеллектуальный обмен.
    // ##############

    if (stage === "turn" && observation.phase === GAME_PHASES.EXCHANGING)
        return chooseExchangeDecision(observation, profile, random);

    // ##############
    // Intelligent contract.
    // Интеллектуальный заказ.
    // ##############

    if (stage === "turn" && observation.phase === GAME_PHASES.CONTRACT)
        return chooseContractDecision(observation, profile);

    // ##############
    // Intelligent resignation.
    // Интеллектуальная роспись.
    // ##############

    if (stage === "resignation")
        return chooseResignationDecision(observation, profile);

    // ##############
    // Intelligent trick play.
    // Интеллектуальный розыгрыш.
    // ##############

    if (stage === "turn" && observation.phase === GAME_PHASES.PLAYING)
        return chooseTrickDecision(observation, profile);

    // (!) Temporary fallback for remaining game phases.
    // > Replace progressively as new strategies are implemented.
    return chooseRandomDecision(observation, profile, stage, random);
}