import { messages } from "./i18n.ts";
import type { GameState } from "thousand-game";
import { createBotSession } from "../bots/index.ts";
import type { BotConfig, BotSession } from "../bots/index.ts";

// ##############
// CLI session association.
// Привязка сессии к партии CLI.
// ##############

const sessions = new WeakMap<GameState, BotSession>();

export function attachBotSession(game: GameState, configs: readonly BotConfig[], random: () => number): BotSession {
    if (sessions.has(game) || configs.length !== game.players.length - 1)
        throw new Error(messages.oneHumanRequired);

    const session = createBotSession(game, configs, random);
    sessions.set(game, session);
    return session;
}

export function getBotSession(game: GameState): BotSession | undefined {
    return sessions.get(game);
}