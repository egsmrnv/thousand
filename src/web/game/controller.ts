import { GAME_PHASES, createGame, createGameRules, startRound, cutDeck, dealRound, getActivePlayers, requestRedeal, startBidding, raiseBid, passBid, canChallengeBid, challengeBid, takeTalon, requestTalonRedeal, exchangeCards, declareContract, canResignContract, resignContract } from "thousand-game";
import type { CutResult, CardTransfer } from "thousand-game";

import { createBotSession, createPlayerObservation } from "../../bots/index.ts";

import type { GameConfiguration, GameRandomSources, GameController, TableObservation, BidChallengeResult } from "./types.ts";

import type { BotStrategy } from "../../bots/index.ts";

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
export function createGameController(configuration: GameConfiguration, random: GameRandomSources = {}, strategy?: BotStrategy): GameController {
    const humanPlayerId = 0;

    // ##############
    // Game initialization.
    // Инициализация партии.
    // ##############

    if (configuration.opponents.length !== configuration.playerCount - 1)
        throw new Error("Invalid opponent count.");

    const game = createGame(configuration.playerCount, createGameRules(configuration.rules), random.game ?? Math.random);
    const botSession = createBotSession(game, configuration.opponents.map((botId, index) => ({ playerId: index + 1, botId: botId })), random.bots ?? botRandom, strategy);

    // ##############
    // Hand review state.
    // Состояние проверки рук.
    // ##############

    const handReviews = new Set<number>();

    // ##############
    // Bid challenge state.
    // Состояние оспаривания ставок.
    // ##############

    const challengeReviews = new Set<number>();

    let lastChallenge: BidChallengeResult | null = null;

    // ##############
    // Resignation state.
    // Состояние проверки росписи.
    // ##############

    let resignationReviewedAttempt: number | null = null;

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

    function getChallengePlayerId(): number | null {
        if (game.phase !== GAME_PHASES.BIDDING)
            return null;

        const player = getActivePlayers(game).find(player => !challengeReviews.has(player.id) && canChallengeBid(game, player.id));
        return player?.id ?? null;
    }

    /**
     * Returns the player who may consider resignation.
     * Возвращает игрока, которому доступна роспись.
     */
    function getResignationPlayerId(): number | null {
        const playerId = game.contract?.playerId;

        if (playerId === undefined || resignationReviewedAttempt === game.dealAttempt || !canResignContract(game, playerId))
            return null;

        return playerId;
    }

    function getObservation(): TableObservation {
        return {
            ...createPlayerObservation(game, humanPlayerId),
            deckCount: game.deck.length,
            talonCounts: [game.talon.length, game.secondTalon.length],
            selectedTalonIndex: game.exchange?.talonIndex ?? null,
            handReviewPlayerId: getHandReviewPlayerId(),
            challengePlayerId: getChallengePlayerId(),
            lastChallenge: lastChallenge === null ? null : { ...lastChallenge },
            resignationPlayerId: getResignationPlayerId()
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

        const result = cutDeck(game, count);
        lastChallenge = null;
        return result;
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

        lastChallenge = null;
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
        challengeReviews.clear();
        lastChallenge = null;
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
    // Bidding operations.
    // Операции торговли.
    // ##############

    function checkBiddingTurn(playerId: number): void {
        if (game.phase !== GAME_PHASES.BIDDING || game.currentPlayerId !== playerId)
            throw new Error("Bidding turn is not available.");

        // (!) Challenges must be considered before the next bid or pass.
        // (!) Оспаривание рассматривается до следующей ставки или паса.
        if (getChallengePlayerId() !== null)
            throw new Error("Bid challenge is pending.");
    }

    function resetChallengeState(): void {
        challengeReviews.clear();
        lastChallenge = null;
    }

    function raise(amount: number): void {
        checkBiddingTurn(humanPlayerId);

        raiseBid(game, humanPlayerId, amount);

        resetChallengeState();
    }

    function pass(): void {
        checkBiddingTurn(humanPlayerId);

        passBid(game, humanPlayerId);

        resetChallengeState();
    }

    function bidBot(): void {
        const playerId = game.currentPlayerId;

        if (playerId === null || botSession.getBotId(playerId) === undefined)
            throw new Error("Computer bidding is not available.");

        checkBiddingTurn(playerId);

        const decision = botSession.decide(playerId, "turn");

        if (decision.kind !== "raiseBid" && decision.kind !== "passBid")
            throw new Error("Invalid computer bidding decision.");

        botSession.apply(playerId, decision, "turn");

        resetChallengeState();
    }

    // ##############
    // Bid challenge operations.
    // Операции оспаривания ставок.
    // ##############

    function resolveChallenge(playerId: number, check: () => boolean): void {
        const bidding = game.bidding;

        if (bidding === null || getChallengePlayerId() !== playerId)
            throw new Error("Bid challenge is not available.");

        const bidderId = bidding.highestBidderId;
        const amount = bidding.currentBid;

        const confirmed = check();

        // (!) Save only the public challenge result.
        // (!) Сохраняем только публичный результат проверки.
        lastChallenge = {
            bidderId,
            challengerId: playerId,
            amount,
            confirmed
        };

        challengeReviews.clear();
    }

    function challenge(check: boolean): void {
        if (getChallengePlayerId() !== humanPlayerId)
            throw new Error("Human challenge is not available.");

        if (!check)
        {
            challengeReviews.add(humanPlayerId);
            return;
        }

        resolveChallenge(humanPlayerId, () => challengeBid(game, humanPlayerId));
    }

    function challengeBot(): void {
        const playerId = getChallengePlayerId();

        if (playerId === null || botSession.getBotId(playerId) === undefined)
            throw new Error("Computer challenge is not available.");

        const decision = botSession.decide(playerId, "challenge");

        if (decision.kind === "skip")
        {
            challengeReviews.add(playerId);
            return;
        }

        if (decision.kind !== "challengeBid")
            throw new Error("Invalid computer challenge decision.");

        resolveChallenge(playerId, () => {
            const result = botSession.apply(playerId, decision, "challenge");

            if (result.kind !== "challenge")
                throw new Error("Invalid challenge result.");

            return result.confirmed;
        });
    }

        // ##############
    // Talon and exchange operations.
    // Получение прикупа и обмен картами.
    // ##############

    function take(index: 0 | 1): void {
        takeTalon(game, humanPlayerId, index);
    }

    function redealTalon(): void {
        requestTalonRedeal(game, humanPlayerId);
    }

    function exchange(transfers: readonly CardTransfer[]): void {
        exchangeCards(game, humanPlayerId, transfers);
    }

    function exchangeBot(): void {
        const playerId = game.currentPlayerId;

        if (game.phase !== GAME_PHASES.EXCHANGING || playerId === null || botSession.getBotId(playerId) === undefined)
            throw new Error("Computer exchange is not available.");

        const decision = botSession.decide(playerId, "turn");

        if (decision.kind !== "takeTalon" && decision.kind !== "requestTalonRedeal" && decision.kind !== "exchangeCards")
            throw new Error("Invalid computer exchange decision.");

        botSession.apply(playerId, decision, "turn");
    }

        // ##############
    // Contract operations.
    // Операции окончательного заказа.
    // ##############

    function order(amount: number): void {
        declareContract(game, humanPlayerId, amount);
    }

    function orderBot(): void {
        const playerId = game.currentPlayerId;

        if (game.phase !== GAME_PHASES.CONTRACT || playerId === null || botSession.getBotId(playerId) === undefined)
            throw new Error("Computer contract is not available.");

        const decision = botSession.decide(playerId, "turn");

        if (decision.kind !== "declareContract")
            throw new Error("Invalid computer contract decision.");

        botSession.apply(playerId, decision, "turn");
    }

    // ##############
    // Contract resignation.
    // Роспись заказа.
    // ##############

    function reviewResignation(resign: boolean): void {
        if (getResignationPlayerId() !== humanPlayerId)
            throw new Error("Human resignation is not available.");

        if (resign)
            resignContract(game, humanPlayerId);

        resignationReviewedAttempt = game.dealAttempt;
    }

    function reviewBotResignation(): void {
        const playerId = getResignationPlayerId();

        if (playerId === null || botSession.getBotId(playerId) === undefined)
            throw new Error("Computer resignation is not available.");

        const decision = botSession.decide(playerId, "resignation");

        if (decision.kind !== "skip" && decision.kind !== "resignContract")
            throw new Error("Invalid computer resignation decision.");

        botSession.apply(playerId, decision, "resignation");

        resignationReviewedAttempt = game.dealAttempt;
    }

    // ##############
    // Public controller API.
    // Публичный API контроллера.
    // ##############

    return { humanPlayerId, getObservation, getBotId: botSession.getBotId, start, cut, cutBot, deal, reviewHand, reviewBot, raise, pass, bidBot, challenge, challengeBot, take, redealTalon, exchange, exchangeBot, order, orderBot, reviewResignation, reviewBotResignation };
}