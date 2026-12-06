import { GAME_PHASES, createGame, createGameRules, startRound, cutDeck, dealRound } from "thousand-game";
import type { CutResult } from "thousand-game";

import { createBotSession, createPlayerObservation } from "../../bots/index.ts";

import type { GameConfiguration, GameRandomSources, GameController, TableObservation } from "./types.ts";

// ##############
// Random source.
// Источник случайных чисел.
// ##############

/**
 * Independent source for computer opponents.
 * Независимый источник случайности для ботов.
 */
function botRandom(): number {
    const values = new Uint32Array(1);
    crypto.getRandomValues(values);

    return values[0] / 2 ** 32;
}

// ##############
// Browser game controller.
// Контроллер браузерной партии.
// ##############

/**
 * Creates a local game session.
 * Создаёт локальную игровую сессию.
 *
 * (!) The complete GameState remains private.
 * (!) Полное состояние партии остаётся закрытым.
 */
export function createGameController(configuration: GameConfiguration, random: GameRandomSources = {}): GameController {
    const humanPlayerId = 0;

    // ##############
    // Game initialization.
    // Инициализация партии.
    // ##############

    if (configuration.opponents.length !== configuration.playerCount - 1)
        throw new Error("Invalid opponent count.");

    const game = createGame(configuration.playerCount, createGameRules(configuration.rules), random.game ?? Math.random);
    const botSession = createBotSession(game, configuration.opponents.map((botId, index) => ({ playerId: index + 1, botId: botId })), random.bots ?? botRandom);

    // ##############
    // Player observation.
    // Наблюдение за игровым состоянием.
    // ##############

    function getObservation(): TableObservation {
    return {
        ...createPlayerObservation(game, humanPlayerId),
        deckCount: game.deck.length,
        talonCounts: [ game.talon.length, game.secondTalon.length ],
        selectedTalonIndex: game.exchange?.talonIndex ?? null
    };
}

    // ##############
    // Round initialization.
    // Начало раздачи.
    // ##############

    function start(): void {
        startRound(game);
    }

    // ##############
    // Human deck cutting.
    // Снятие колоды человеком.
    // ##############

    function cut(count: number): CutResult {
        if (game.phase !== GAME_PHASES.CUTTING || game.currentPlayerId !== humanPlayerId)
            throw new Error("Human player cannot cut.");

        return cutDeck(game, count);
    }

    // ##############
    // Computer deck cutting.
    // Снятие колоды компьютером.
    // ##############

    function cutBot(): CutResult {
        const playerId = game.currentPlayerId;

        if (game.phase !== GAME_PHASES.CUTTING || playerId === null || botSession.getBotId(playerId) === undefined)
            throw new Error("Computer player cannot cut.");

        const decision = botSession.decide(playerId, "turn");
        const result = botSession.apply(playerId, decision, "turn");

        if (result.kind !== "cut")
            throw new Error("Invalid bot cut result.");

        return result.result;
    }

    // ##############
    // Card dealing.
    // Раздача карт.
    // ##############

    function deal(): void {
        if (game.phase !== GAME_PHASES.DEALING || game.players.some(player => player.hand.length > 0))
            throw new Error("Cannot deal cards.");

        dealRound(game);
    }

    // ##############
    // Public controller API.
    // Публичный API контроллера.
    // ##############

    return {
        humanPlayerId,
        getObservation,
        getBotId: botSession.getBotId,
        start,
        cut,
        cutBot,
        deal
    };
}