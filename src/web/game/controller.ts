import { GAME_PHASES, createGame, createGameRules, startRound, cutDeck, dealRound, getActivePlayers, requestRedeal, startBidding } from "thousand-game";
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
    // Hand review state.
    // Состояние проверки рук.
    // ##############

    const handReviews = new Set<number>();

    // ##############
    // Player observation.
    // Наблюдение за игровым состоянием.
    // ##############

    /**
     * Returns the next player who must review their hand.
     * Возвращает следующего игрока, которому необходимо проверить руку.
     */
    function getHandReviewPlayerId(): number | null {
        if (game.phase !== GAME_PHASES.DEALING || game.deck.length !== 0)
            return null;

        const player = getActivePlayers(game).find(player => !handReviews.has(player.id));

        return player?.id ?? null;
    }

    function getObservation(): TableObservation {
        return {
            ...createPlayerObservation(game, humanPlayerId),
            deckCount: game.deck.length,
            talonCounts: [ game.talon.length, game.secondTalon.length ],
            selectedTalonIndex: game.exchange?.talonIndex ?? null,
            handReviewPlayerId: getHandReviewPlayerId()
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

        handReviews.clear();
    }

    // ##############
    // Hand review.
    // Проверка руки.
    // ##############

    function completeHandReview(playerId: number): void {
        handReviews.add(playerId);

        // (!) All active players must review their hands.
        // (!) Все активные игроки должны проверить свои руки.
        if (getHandReviewPlayerId() === null)
            startBidding(game);
    }

    function reviewHand(redeal: boolean): void {
        if (getHandReviewPlayerId() !== humanPlayerId)
            throw new Error("Human hand review is not available.");

        if (redeal)
        {
            requestRedeal(game, humanPlayerId);
            return;
        }

        completeHandReview(humanPlayerId);
    }

    function reviewBot(): void {
        const playerId = getHandReviewPlayerId();

        if (playerId === null || botSession.getBotId(playerId) === undefined)
            throw new Error("Computer hand review is not available.");

        const decision = botSession.decide(playerId, "handReview");

        if (decision.kind === "requestRedeal")
        {
            botSession.apply(playerId, decision, "handReview");
            return;
        }

        if (decision.kind !== "skip")
            throw new Error("Invalid hand review decision.");

        completeHandReview(playerId);
    }

    // ##############
    // Public controller API.
    // Публичный API контроллера.
    // ##############

    return { humanPlayerId, getObservation, getBotId: botSession.getBotId, start, cut, cutBot, deal, reviewHand, reviewBot};
}