import { randomInt } from "node:crypto";
import type { GameState, GameRules } from "thousand-game";
import { BOT_IDS, getBotProfile, getBotName, getBotSymbol, pickBotIds } from "../bots/index.ts";
import type { BotId } from "../bots/index.ts";
import { language, messages } from "./i18n.ts";
import { askChoice } from "./input.ts";
import type { CLIInput } from "./input.ts";
import { clearScreen, renderHDR, renderMNU, renderTXT } from "./render.ts";
import { setupGame } from "./setup.ts";
import { attachBotSession } from "./bot-session.ts";

// ##############
// Computer opponent setup.
// Настройка компьютерных соперников.
// ##############

// (!) Independent deterministic streams, seeded separately from the deck.
function createRandom(seed = randomInt(0, 2 ** 32)): () => number {
    let state = seed >>> 0;
    return () => { state = (Math.imul(state, 1664525) + 1013904223) >>> 0; return state / 2 ** 32; };
}

export function formatBotProfile(id: BotId): string {
    const profile = getBotProfile(id);
    return `${getBotSymbol(id)} ${getBotName(id, language)} — ${messages.botTraits(profile.difficulty, profile.risk, profile.bluff)}`;
}

/**
 * Создаёт партию с одним человеком и выбранными ботами.
 * Sets up a game with one human and selected bots.
 */
export async function setupBotGame(input: CLIInput, rules: Readonly<GameRules>, identityRandom = createRandom(), botRandom = createRandom()): Promise<GameState | null> {
    const game = await setupGame(input, rules);
    if (game === null)
        return null;

    const count = game.players.length - 1;
    clearScreen();
    renderHDR();
    renderMNU(messages.botSelection, [messages.randomOpponents, messages.manualOpponents, messages.back]);
    const mode = await askChoice(input, messages.selectOption, ["1", "2", "0"]);
    if (mode === "0")
        return null;

    const selected: BotId[] = mode === "1" ? pickBotIds(count, identityRandom) : [];

    while (selected.length < count)
    {
        const available = BOT_IDS.filter(id => !selected.includes(id));
        clearScreen();
        renderHDR();
        renderMNU(messages.chooseOpponent(selected.length + 1, count), [...available.map((id, index) => `${index + 1}. ${formatBotProfile(id)}`), messages.back]);
        const choice = await askChoice(input, messages.selectOption, [...available.map((_, index) => String(index + 1)), "0"]);
        if (choice === "0")
            return null;
        selected.push(available[Number(choice) - 1]);
    }

    clearScreen();
    renderHDR();
    renderTXT(messages.opponents);
    for (const id of selected)
        renderTXT(formatBotProfile(id));
    renderMNU(messages.confirmOpponents, [messages.continueOption, messages.back]);
    if (await askChoice(input, messages.selectOption, ["1", "0"]) === "0")
        return null;

    // (!) Player 0 is human, profiles are bound to the other seats.
    attachBotSession(game, game.players.slice(1).map((player, index) => ({ playerId: player.id, botId: selected[index] })), botRandom);
    return game;
}