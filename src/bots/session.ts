import { GAME_PHASES } from "thousand-game";
import type { GameState, PlayCardResult } from "thousand-game";
import type { BotConfig, BotDecision, BotDecisionStage, BotDecisionResult } from "./types.ts";
import { BOT_PROFILES, getBotProfile } from "./profiles.ts";
import type { BotId } from "./profiles.ts";
import { createPlayerObservation } from "./observation.ts";
import { createCardMemory, rememberExchange, rememberCompletedTrick, withCardMemory } from "./memory.ts";
import type { CardMemory } from "./memory.ts";
import { chooseBotDecision } from "./strategy.ts";
import { applyBotDecision } from "./decision.ts";

// ##############
// Computer opponent session.
// Сессия компьютерных соперников.
// ##############

export type BotSession = {
    readonly getBotId: (playerId: number) => BotId | undefined;
    readonly resetMemory: () => void;
    readonly getMemory: (playerId: number) => CardMemory;
    readonly decide: (playerId: number, stage: BotDecisionStage) => BotDecision;
    readonly apply: (playerId: number, decision: BotDecision) => BotDecisionResult;
    readonly recordPlay: (result: PlayCardResult) => void;
};

/**
 * Управляет профилями, решениями и памятью одной партии.
 * Manages profiles, decisions and memory for a single game.
 *
 * (!) Trusted controller boundary; strategies receive observations only.
 */
export function createBotSession(game: GameState, configs: readonly BotConfig[], random: () => number): BotSession {
    const identities = new Map<number, BotId>();
    const memories = new Map<number, CardMemory>();
    const usedIds = new Set<BotId>();

    for (const config of configs)
    {
        if (!game.players.some(player => player.id === config.playerId) || identities.has(config.playerId) || usedIds.has(config.botId) || !Object.hasOwn(BOT_PROFILES, config.botId))
            throw new Error("Invalid bot session configuration.");

        identities.set(config.playerId, config.botId);
        usedIds.add(config.botId);
    }

    function resetMemory(): void {
        memories.clear();
        for (const playerId of identities.keys())
            memories.set(playerId, createCardMemory(playerId, game.roundNumber));
    }

    function getMemory(playerId: number): CardMemory {
        const memory = memories.get(playerId);
        if (memory === undefined || memory.roundNumber !== game.roundNumber)
            throw new Error("Missing or stale bot memory.");
        return structuredClone(memory);
    }

    function getBotId(playerId: number): BotId | undefined {
        return identities.get(playerId);
    }

    /**
     * Запоминает публичную взятку после успешного хода любого игрока.
     * Records public trick cards after any successful player's move.
     */
    function recordPlay(result: PlayCardResult): void {
        if (result.outcome === 1)
        {
            resetMemory();
            return;
        }
        if (result.completedTrick === null)
            return;

        for (const [playerId, memory] of memories)
            memories.set(playerId, rememberCompletedTrick(memory, result.completedTrick.cards, game.trump.suit, game.rules.mustTrump));
    }

    function decide(playerId: number, stage: BotDecisionStage): BotDecision {
        const botId = identities.get(playerId);
        if (botId === undefined)
            throw new Error("Player is not controlled by a bot.");

        const observation = withCardMemory(createPlayerObservation(game, playerId), getMemory(playerId));
        return chooseBotDecision(observation, getBotProfile(botId), stage, random);
    }

    function apply(playerId: number, decision: BotDecision): BotDecisionResult {
        if (!identities.has(playerId))
            throw new Error("Player is not controlled by a bot.");

        // (!) Reject a stale session before changing the engine state.
        const memory = getMemory(playerId);
        const result = applyBotDecision(game, playerId, decision);

        if (decision.kind === "exchangeCards")
            memories.set(playerId, rememberExchange(memory, playerId, decision.transfers));

        if (result.kind === "play")
            recordPlay(result.result);

        // (!) A redeal or confirmed bluff can restart the same round number.
        if (game.phase === GAME_PHASES.CUTTING)
            resetMemory();

        return result;
    }

    resetMemory();
    return { getBotId, resetMemory, getMemory, decide, apply, recordPlay };
}