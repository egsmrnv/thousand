import { GAME_PHASES, BOLT_PENALTY_LIMIT, BARREL_PENALTY_POINTS, RANKS, getPenaltyPoints, createGame, startRound, cutDeck, dealRound, getActivePlayers, requestRedeal, startBidding, raiseBid, passBid, canChallengeBid, challengeBid, takeTalon, requestTalonRedeal, exchangeCards, findMarriages, findAceMarriage, declareContract, canResignContract, resignContract, getResignationBaseScores, playCard, copyCard, getCardId, getCardsPoints, scoreRound } from "thousand-game";
import type { GameRules, CutResult, CardTransfer, Card, PlayedCard, MarriageDeclaration, TrickResult, PlayCardResult, RoundResult, TrumpState } from "thousand-game";

import { createBotSession, createPlayerObservation } from "../../bots/index.ts";
import type { BotStrategy } from "../../bots/index.ts";

import type { GameConfiguration, GameRandomSources, GameController, TableObservation, GameUpdate, BidChallengeResult, CompletedRound } from "./types.ts";
import { copyNotice, getHistoryNotices } from "./events.ts";
import { getBarrelStatus, getPenaltyReset, getScoreBreakdown } from "./results-model.ts";
import type { DeckCutEvent, GameEvent, GameNotice } from "./events.ts";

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

function copyPlayedCard({ playerId, card }: PlayedCard): PlayedCard {
    return { playerId, card: copyCard(card) };
}

function copyMarriage(marriage: MarriageDeclaration): MarriageDeclaration {
    return marriage.kind === "suit" ? { kind: "suit", suit: marriage.suit, points: marriage.points } : { kind: "ace", points: marriage.points };
}

/**
 * Copies the final round result.
 * Копирует итоговый результат раздачи.
 */
function copyRoundResult(result: RoundResult): RoundResult {
    return {
        ...result,
        players: result.players.map(player => ({ ...player }))
    };
}

/**
 * Copies completed round statistics.
 * Копирует статистику завершённой раздачи.
 */
function copyCompletedRound(round: CompletedRound): CompletedRound {
    return {
        ...round,
        result: copyRoundResult(round.result),
        ownMarriages: round.ownMarriages.map(marriage => ({ ...marriage })),
        players: round.players.map(player => ({ ...player }))
    };
}

// (!) Capture the append-only boundaries without retaining the private game in the getters.
// (!) Фиксируем длину растущих списков. Геттеры не удерживают закрытое состояние партии.
function withHistory(observation: Omit<TableObservation, "notices" | "roundHistory">, noticeHistory: readonly GameNotice[], roundHistory: readonly CompletedRound[]): TableObservation {
    const noticeCount = noticeHistory.length;
    const roundCount = roundHistory.length;
    let notices: GameNotice[] | undefined;
    let rounds: CompletedRound[] | undefined;

    return {
        ...observation,
        get notices() { return notices ??= noticeHistory.slice(0, noticeCount).map(copyNotice); },
        get roundHistory() { return rounds ??= roundHistory.slice(0, roundCount).map(copyCompletedRound); }
    };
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
    if (configuration.opponents.length !== configuration.playerCount - 1)
        throw new Error("Invalid opponent count.");

    return createTable(configuration, random, strategy)(0);
}

/** One private projection per human seat in a shared game.
 * У каждого человека своя проекция общей партии.
 */
export function createRoomControllers(count: 2 | 3 | 4, rules: Partial<GameRules> = {}, random: GameRandomSources = {}, sessionId?: string): readonly GameController[] {
    const seat = createTable({ playerCount: count, opponents: [], rules }, random, undefined, sessionId);
    return Array.from({ length: count }, (_, id) => seat(id));
}

type CommandResult = Pick<GameUpdate, "batch">;

function createTable(configuration: GameConfiguration, random: GameRandomSources, strategy?: BotStrategy, restoredId?: string): (playerId: number) => GameController {
    // ##############
    // Game initialization.
    // Инициализация партии.
    // ##############

    const sessionId = restoredId ?? Array.from(crypto.getRandomValues(new Uint32Array(4)), value => value.toString(16).padStart(8, "0")).join("");
    let eventSequence = 0;
    const game = createGame(configuration.playerCount, configuration.rules, random.game ?? Math.random);
    const botSession = createBotSession(game, configuration.opponents.map((botId, index) => ({ playerId: index + 1, botId: botId })), random.bots ?? botRandom, strategy);

    // ##############
    // Hand review state.
    // Состояние проверки рук.
    // ##############

    const handReviews = new Set<number>();
    let lastCut: TableObservation["lastCut"] = null;

    // ##############
    // Bidding and challenge state.
    // Состояние торгов и оспаривания ставок.
    // ##############

    const confirmedBids = new Map<number, number>();
    const challengeReviews = new Set<number>();

    let lastChallenge: BidChallengeResult | null = null;

    // ##############
    // Resignation state.
    // Состояние проверки росписи.
    // ##############

    let resignationReviewedAttempt: number | null = null;

    // ##############
    // Trick presentation state.
    // Состояние отображения взяток.
    // ##############

    let lastTrick: TrickResult | null = null;
    let lastMarriage: TableObservation["lastMarriage"] = null;
    let trickMarriageCardId: number | null = null;
    let lastPlayPenalized = false;

    // ##############
    // Completed round history.
    // История завершённых раздач.
    // ##############
    const noticeHistory: GameNotice[] = [];
    const histories = new Map<number, { rounds: CompletedRound[]; marriages: CompletedRound["ownMarriages"] }>();
    for (const player of game.players)
        if (botSession.getBotId(player.id) === undefined)
            histories.set(player.id, { rounds: [], marriages: [] });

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

    /**
     * Copies a completed trick for the observing player.
     * Копирует результат завершённой взятки.
     */
    function copyLastTrick(): TrickResult | null {
        if (lastTrick === null)
            return null;

        return {
            ...lastTrick,
            cards: lastTrick.cards.map(copyPlayedCard),
            remainingTalon: lastTrick.remainingTalon.map(copyCard)
        };
    }

    function getObservation(humanPlayerId: number): TableObservation {
        const resignationPlayerId = getResignationPlayerId();

        return withHistory({
            ...createPlayerObservation(game, humanPlayerId),
            dealAttempt: game.dealAttempt,
            deckCount: game.deck.length,
            talonCounts: [game.talon.length, game.secondTalon.length],
            selectedTalonIndex: game.exchange?.talonIndex ?? null,
            lastCut: lastCut === null ? null : copyCutOutcome(lastCut),
            handReviewPlayerId: getHandReviewPlayerId(),
            confirmedBids: Object.fromEntries(confirmedBids),
            challengePlayerId: getChallengePlayerId(),
            lastChallenge: lastChallenge === null ? null : { ...lastChallenge },
            resignationPlayerId,
            resignationBaseScores: resignationPlayerId === humanPlayerId ? getResignationBaseScores(game, humanPlayerId) : null,
            lastTrick: copyLastTrick(),
            lastMarriage: lastMarriage === null ? null : { ...copyPlayedCard(lastMarriage), ...copyMarriage(lastMarriage) },
            trickMarriageCardId,
            lastPlayPenalized,
            roundResult: game.roundResult === null ? null : copyRoundResult(game.roundResult)
        }, noticeHistory, histories.get(humanPlayerId)?.rounds ?? []);
    }

    function notice(kind: GameNotice["kind"], playerId: number, value: number, dealAttempt = game.dealAttempt): GameNotice {
        return { kind, playerId, value, roundNumber: game.roundNumber, dealAttempt };
    }

    function penaltyNotices(penalty: GameNotice, previousPoints: number): GameNotice[] {
        const total = game.players[penalty.playerId].totalPoints;
        const reset = getPenaltyReset(previousPoints, total, penalty.value);
        if (reset === 0)
            return [penalty];

        return [penalty, notice("scoreReset", penalty.playerId, reset, penalty.dealAttempt)];
    }

    function completeWithEvents(events: readonly GameEvent[], notices: readonly GameNotice[] = []): CommandResult {
        // (!) Reserve the sequence for the committed command even if the snapshot fails.
        // (!) Закрепляем номер за принятой командой даже при сбое проекции снимка.
        const batch = { sessionId, sequence: ++eventSequence, roundNumber: game.roundNumber, dealAttempt: game.dealAttempt, events, ...(notices.length > 0 ? { notices } : {}) };
        noticeHistory.push(...getHistoryNotices(batch));
        return { batch };
    }

    function dealAttemptStarted(previousDealAttempt: number): GameEvent {
        return { kind: "dealAttemptStarted", previousDealAttempt, dealAttempt: game.dealAttempt };
    }

    function completeShuffle(previousDealAttempt: number, preceding: readonly GameEvent[] = [], notices: readonly GameNotice[] = []): CommandResult {
        confirmedBids.clear();
        for (const history of histories.values())
            history.marriages = [];
        const events = [...preceding];
        if (previousDealAttempt !== game.dealAttempt)
            events.push(dealAttemptStarted(previousDealAttempt));

        events.push({ kind: "deckShuffled", dealerId: game.dealerId, count: game.deck.length });
        return completeWithEvents(events, notices);
    }

    function completeRedeal(previousDealAttempt: number, playerId: number, source: "hand" | "talon"): CommandResult {
        const remaining = game.players[playerId].bananasRemaining;
        return completeShuffle(previousDealAttempt, [{ kind: "redealRequested", playerId, source }], game.rules.enableBananas ? [notice("banana", playerId, remaining, previousDealAttempt)] : []);
    }

    function resetTrickState(): void {
        lastTrick = null;
        lastMarriage = null;
        trickMarriageCardId = null;
        lastPlayPenalized = false;
    }

    function copyCutOutcome({ outcome, dealerChange }: Omit<CutResult, "revealedCard">): Omit<CutResult, "revealedCard"> {
        return dealerChange === undefined ? { outcome } : {
            outcome,
            dealerChange: {
                jackCount: dealerChange.jackCount,
                nineCount: dealerChange.nineCount,
                penalty: dealerChange.penalty === null ? null : { playerId: dealerChange.penalty.playerId, points: dealerChange.penalty.points }
            }
        };
    }

    function recordCut(result: CutResult, playerId: number, cutCount: number, previousDealAttempt: number, previousPoints: readonly number[]): CutResult & CommandResult {
        lastCut = copyCutOutcome(result);
        lastChallenge = null;
        resetTrickState();

        const { dealerChange } = copyCutOutcome(result);
        const event: DeckCutEvent = {
            kind: "deckCut",
            playerId,
            count: game.deck.length,
            cutCount,
            revealedCard: copyCard(result.revealedCard),
            outcome: result.outcome,
            ...(dealerChange === undefined ? {} : { dealerChange: { ...dealerChange, dealerId: game.dealerId } })
        };
        const penalty = dealerChange?.penalty;
        const notices = penalty ? penaltyNotices(notice(result.revealedCard.rank === RANKS.JACK ? "jacks" : "nines", penalty.playerId, penalty.points, previousDealAttempt), previousPoints[penalty.playerId]) : [];
        const update = result.outcome === 0 ? completeWithEvents([event]) : completeShuffle(previousDealAttempt, [event], notices);
        return { ...copyCutOutcome(result), revealedCard: copyCard(result.revealedCard), ...update };
    }

    // ##############
    // Round initialization.
    // Начало раздачи.
    // ##############

    function start(): CommandResult {
        if (lastTrick !== null)
            throw new Error("Completed trick is pending.");

        const previousDealAttempt = game.dealAttempt;
        startRound(game);

        lastCut = null;
        resetTrickState();
        return completeShuffle(previousDealAttempt);
    }

    // ##############
    // Human deck cutting.
    // Снятие колоды человеком.
    // ##############

    function cut(humanPlayerId: number, count: number): CutResult & CommandResult {
        if (game.phase !== GAME_PHASES.CUTTING || game.currentPlayerId !== humanPlayerId)
            throw new Error("Human player cannot cut.");

        const previousDealAttempt = game.dealAttempt;
        const previousPoints = game.players.map(player => player.totalPoints);
        return recordCut(cutDeck(game, count), humanPlayerId, count, previousDealAttempt, previousPoints);
    }

    // ##############
    // Computer deck cutting.
    // Снятие колоды компьютером.
    // ##############

    function cutBot(): CutResult & CommandResult {
        const playerId = game.currentPlayerId;

        if (game.phase !== GAME_PHASES.CUTTING || playerId === null || botSession.getBotId(playerId) === undefined)
            throw new Error("Computer player cannot cut.");

        const decision = botSession.decide(playerId, "turn");
        if (decision.kind !== "cut")
            throw new Error("Invalid bot cut decision.");

        const previousDealAttempt = game.dealAttempt;
        const previousPoints = game.players.map(player => player.totalPoints);
        const result = botSession.apply(playerId, decision, "turn");

        if (result.kind !== "cut")
            throw new Error("Invalid bot cut result.");

        return recordCut(result.result, playerId, decision.count, previousDealAttempt, previousPoints);
    }

    // ##############
    // Card dealing.
    // Раздача карт.
    // ##############

    function deal(): CommandResult {
        if (game.phase !== GAME_PHASES.DEALING || game.players.some(player => player.hand.length > 0))
            throw new Error("Cannot deal cards.");

        const cardCount = game.deck.length;
        dealRound(game);

        lastCut = null;
        handReviews.clear();
        challengeReviews.clear();
        lastChallenge = null;
        resetTrickState();
        return completeWithEvents([{
            kind: "cardsDealt",
            dealerId: game.dealerId,
            cardCount,
            recipients: getActivePlayers(game).map(player => ({ playerId: player.id, count: player.hand.length })),
            talonCounts: [game.talon.length, game.secondTalon.length]
        }]);
    }

    // ##############
    // Hand review.
    // Проверка руки.
    // ##############

    function completeHandReview(playerId: number): CommandResult | void {
        handReviews.add(playerId);

        // (!) All active players must review their hands.
        // (!) Все активные игроки должны проверить свои руки.
        if (getHandReviewPlayerId() === null) {
            startBidding(game);
            recordConfirmedBid();
            const bidding = game.bidding;
            if (bidding === null)
                throw new Error("Opening bid not found.");
            return completeWithEvents([{ kind: "biddingOpened", playerId: bidding.highestBidderId, amount: bidding.currentBid }]);
        }
    }

    function reviewHand(humanPlayerId: number, redeal: boolean): CommandResult | void {
        if (typeof redeal !== "boolean")
            throw new TypeError("Invalid hand review option.");

        if (getHandReviewPlayerId() !== humanPlayerId)
            throw new Error("Human hand review is not available.");

        if (redeal)
        {
            const previousDealAttempt = game.dealAttempt;
            requestRedeal(game, humanPlayerId);
            return completeRedeal(previousDealAttempt, humanPlayerId, "hand");
        }

        return completeHandReview(humanPlayerId);
    }

    function reviewBot(): CommandResult | void {
        const playerId = getHandReviewPlayerId();

        if (playerId === null || botSession.getBotId(playerId) === undefined)
            throw new Error("Computer hand review is not available.");

        const decision = botSession.decide(playerId, "handReview");

        if (decision.kind === "requestRedeal")
        {
            const previousDealAttempt = game.dealAttempt;
            botSession.apply(playerId, decision, "handReview");
            return completeRedeal(previousDealAttempt, playerId, "hand");
        }

        if (decision.kind !== "skip")
            throw new Error("Invalid hand review decision.");

        return completeHandReview(playerId);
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

    function recordConfirmedBid(): void {
        const bidding = game.bidding;

        if (game.phase === GAME_PHASES.BIDDING && bidding !== null)
            confirmedBids.set(bidding.highestBidderId, bidding.currentBid);
        else
            confirmedBids.clear();
    }

    function raise(humanPlayerId: number, amount: number): CommandResult {
        checkBiddingTurn(humanPlayerId);

        raiseBid(game, humanPlayerId, amount);

        recordConfirmedBid();
        resetChallengeState();
        return completeWithEvents([{ kind: "bidRaised", playerId: humanPlayerId, amount }]);
    }

    function pass(humanPlayerId: number): CommandResult {
        checkBiddingTurn(humanPlayerId);

        passBid(game, humanPlayerId);

        recordConfirmedBid();
        resetChallengeState();
        return completeWithEvents([{ kind: "bidPassed", playerId: humanPlayerId }]);
    }

    function bidBot(): CommandResult {
        const playerId = game.currentPlayerId;

        if (playerId === null || botSession.getBotId(playerId) === undefined)
            throw new Error("Computer bidding is not available.");

        checkBiddingTurn(playerId);

        const decision = botSession.decide(playerId, "turn");

        if (decision.kind !== "raiseBid" && decision.kind !== "passBid")
            throw new Error("Invalid computer bidding decision.");

        botSession.apply(playerId, decision, "turn");

        recordConfirmedBid();
        resetChallengeState();
        return completeWithEvents([decision.kind === "raiseBid" ? { kind: "bidRaised", playerId, amount: decision.amount } : { kind: "bidPassed", playerId }]);
    }

    // ##############
    // Bid challenge operations.
    // Операции оспаривания ставок.
    // ##############

    function resolveChallenge(playerId: number, check: () => boolean): CommandResult {
        const bidding = game.bidding;

        if (bidding === null || getChallengePlayerId() !== playerId)
            throw new Error("Bid challenge is not available.");

        const bidderId = bidding.highestBidderId;
        const amount = bidding.currentBid;

        const previousDealAttempt = game.dealAttempt;
        const previousPoints = game.players[bidderId].totalPoints;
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
        const event: GameEvent = { kind: "bidChallenged", bidderId, challengerId: playerId, amount, confirmed };
        return confirmed ? completeShuffle(previousDealAttempt, [event], penaltyNotices(notice("bluff", bidderId, getPenaltyPoints(previousPoints), previousDealAttempt), previousPoints)) : completeWithEvents([event]);
    }

    function challenge(humanPlayerId: number, check: boolean): CommandResult | void {
        if (typeof check !== "boolean")
            throw new TypeError("Invalid challenge option.");

        if (getChallengePlayerId() !== humanPlayerId)
            throw new Error("Human challenge is not available.");

        if (!check)
        {
            challengeReviews.add(humanPlayerId);
            return;
        }

        return resolveChallenge(humanPlayerId, () => challengeBid(game, humanPlayerId));
    }

    function challengeBot(): CommandResult | void {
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

        return resolveChallenge(playerId, () => {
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

    // Sample the largest hand once, before giving cards away or after receiving them.
    // Проверяем самую полную руку один раз, до передачи карт или после их получения.
    function recordOwnMarriages(humanPlayerId: number): void {
        const history = histories.get(humanPlayerId);
        if (!history)
            return;

        const hand = game.players[humanPlayerId].hand;
        const pairs = findMarriages(hand).map(kind => ({ kind, declared: false }));
        history.marriages = game.rules.allowAceMarriage && findAceMarriage(hand) ? [...pairs, { kind: "ace", declared: false }] : pairs;
    }

    function completeTalon(playerId: number): CommandResult {
        const talon = game.exchange;
        if (talon === null)
            throw new Error("Missing confirmed talon.");

        recordOwnMarriages(playerId);

        return completeWithEvents([{ kind: "talonTaken", playerId, talonIndex: talon.talonIndex, count: talon.selectedTalon.length }]);
    }

    function completeExchange(playerId: number, apply: () => void): CommandResult {
        const opponents = getActivePlayers(game).filter(player => player.id !== playerId);
        const handSizes = opponents.map(player => player.hand.length);
        apply();
        for (const player of opponents)
            recordOwnMarriages(player.id);

        const recipients = opponents.map((player, index) => ({ playerId: player.id, count: player.hand.length - handSizes[index] })).filter(({ count }) => count > 0);
        return completeWithEvents([{ kind: "cardsExchanged", playerId, recipients }]);
    }

    function take(humanPlayerId: number, index: 0 | 1): CommandResult {
        if (index !== 0 && index !== 1)
            throw new TypeError("Invalid talon index.");

        takeTalon(game, humanPlayerId, index);
        return completeTalon(humanPlayerId);
    }

    function redealTalon(humanPlayerId: number): CommandResult {
        const previousDealAttempt = game.dealAttempt;
        requestTalonRedeal(game, humanPlayerId);
        return completeRedeal(previousDealAttempt, humanPlayerId, "talon");
    }

    function exchange(humanPlayerId: number, transfers: readonly CardTransfer[]): CommandResult {
        return completeExchange(humanPlayerId, () => exchangeCards(game, humanPlayerId, transfers));
    }

    function exchangeBot(): CommandResult {
        const playerId = game.currentPlayerId;

        if (game.phase !== GAME_PHASES.EXCHANGING || playerId === null || botSession.getBotId(playerId) === undefined)
            throw new Error("Computer exchange is not available.");

        const decision = botSession.decide(playerId, "turn");

        if (decision.kind !== "takeTalon" && decision.kind !== "requestTalonRedeal" && decision.kind !== "exchangeCards")
            throw new Error("Invalid computer exchange decision.");

        if (decision.kind === "exchangeCards")
            return completeExchange(playerId, () => botSession.apply(playerId, decision, "turn"));

        const previousDealAttempt = game.dealAttempt;
        botSession.apply(playerId, decision, "turn");
        return decision.kind === "requestTalonRedeal" ? completeRedeal(previousDealAttempt, playerId, "talon") : completeTalon(playerId);
    }

    // ##############
    // Contract operations.
    // Операции окончательного заказа.
    // ##############

    function order(humanPlayerId: number, amount: number): CommandResult {
        declareContract(game, humanPlayerId, amount);
        return completeWithEvents([{ kind: "contractDeclared", playerId: humanPlayerId, amount }]);
    }

    function orderBot(): CommandResult {
        const playerId = game.currentPlayerId;

        if (game.phase !== GAME_PHASES.CONTRACT || playerId === null || botSession.getBotId(playerId) === undefined)
            throw new Error("Computer contract is not available.");

        const decision = botSession.decide(playerId, "turn");

        if (decision.kind !== "declareContract")
            throw new Error("Invalid computer contract decision.");

        botSession.apply(playerId, decision, "turn");
        return completeWithEvents([{ kind: "contractDeclared", playerId, amount: decision.amount }]);
    }

    // ##############
    // Contract resignation.
    // Роспись заказа.
    // ##############

    function reviewResignation(humanPlayerId: number, resign: boolean): CommandResult | void {
        if (typeof resign !== "boolean")
            throw new TypeError("Invalid resignation option.");

        if (getResignationPlayerId() !== humanPlayerId)
            throw new Error("Human resignation is not available.");

        if (resign)
            resignContract(game, humanPlayerId);

        resignationReviewedAttempt = game.dealAttempt;
        if (resign)
            return completeWithEvents([{ kind: "contractResigned", playerId: humanPlayerId }]);
    }

    function reviewBotResignation(): CommandResult | void {
        const playerId = getResignationPlayerId();

        if (playerId === null || botSession.getBotId(playerId) === undefined)
            throw new Error("Computer resignation is not available.");

        const decision = botSession.decide(playerId, "resignation");

        if (decision.kind !== "skip" && decision.kind !== "resignContract")
            throw new Error("Invalid computer resignation decision.");

        botSession.apply(playerId, decision, "resignation");

        resignationReviewedAttempt = game.dealAttempt;
        if (decision.kind === "resignContract")
            return completeWithEvents([{ kind: "contractResigned", playerId }]);
    }

    // ##############
    // Trick operations.
    // Операции розыгрыша взяток.
    // ##############

    function checkPlayingTurn(playerId: number): void {
        if (game.phase !== GAME_PHASES.PLAYING || game.currentPlayerId !== playerId)
            throw new Error("Playing turn is not available.");

        // (!) Resignation must be considered before the first move.
        // (!) Роспись должна быть рассмотрена до первого хода.
        if (getResignationPlayerId() !== null)
            throw new Error("Resignation review is pending.");

        if (lastTrick !== null)
            throw new Error("Completed trick is pending.");
    }

    function recordPlayResult(result: PlayCardResult, previousTrump: TrumpState, previousDealAttempt: number, previousPoints: number): CommandResult {
        lastMarriage = null;
        lastTrick = null;
        lastPlayPenalized = result.outcome === 1;

        if (result.outcome === 1)
        {
            trickMarriageCardId = null;
            return completeShuffle(previousDealAttempt, [
                { kind: "dangerZonePenalty", dealAttempt: previousDealAttempt, playerId: result.penalty.playerId, points: result.penalty.points }
            ], penaltyNotices(notice(result.penalty.reason, result.penalty.playerId, result.penalty.points, previousDealAttempt), previousPoints));
        }

        const { playerId, card } = result.played;
        const events: GameEvent[] = [{ kind: "cardPlayed", playerId, card: copyCard(card) }];
        const marriage = result.marriage;
        if (marriage !== null)
        {
            const history = histories.get(playerId);
            if (history) {
                const kind = marriage.kind === "ace" ? "ace" : marriage.suit;
                history.marriages = history.marriages.map(pair => pair.kind === kind ? { kind, declared: true } : pair);
            }

            lastMarriage = { ...copyPlayedCard(result.played), ...copyMarriage(marriage) };
            trickMarriageCardId = getCardId(card);
            events.push({ kind: "marriageDeclared", playerId, marriage: copyMarriage(marriage) });
        }

        const { suit, playerId: trumpOwnerId } = game.trump;
        if (suit !== previousTrump.suit || trumpOwnerId !== previousTrump.playerId)
            events.push({ kind: "trumpChanged", suit, playerId: trumpOwnerId });

        const trick = result.completedTrick;
        lastTrick = trick;
        if (trick !== null)
        {
            const talonPoints = getCardsPoints(trick.remainingTalon);
            events.push({ kind: "trickCompleted", winnerId: trick.winnerId, trumpSuit: trick.trumpSuit, cards: trick.cards.map(copyPlayedCard), points: trick.points - talonPoints });
            if (trick.remainingTalon.length > 0)
                events.push({ kind: "remainingTalonRevealed", winnerId: trick.winnerId, cards: trick.remainingTalon.map(copyCard), points: talonPoints });
        }

        return completeWithEvents(events);
    }

    // ##############
    // Human card play.
    // Розыгрыш карты человеком.
    // ##############

    function play(humanPlayerId: number, card: Card, declareMarriage: boolean = false): CommandResult {
        checkPlayingTurn(humanPlayerId);

        const previousTrump = game.trump;
        const previousDealAttempt = game.dealAttempt;
        const previousPoints = game.players[humanPlayerId].totalPoints;
        const result = playCard(game, humanPlayerId, card, declareMarriage);

        botSession.recordPlay(result);

        return recordPlayResult(result, previousTrump, previousDealAttempt, previousPoints);
    }

    // ##############
    // Computer card play.
    // Розыгрыш карты компьютером.
    // ##############

    function playBot(): CommandResult {
        const playerId = game.currentPlayerId;

        if (playerId === null || botSession.getBotId(playerId) === undefined)
            throw new Error("Computer play is not available.");

        checkPlayingTurn(playerId);

        const decision = botSession.decide(playerId, "turn");

        if (decision.kind !== "playCard")
            throw new Error("Invalid computer play decision.");

        const previousTrump = game.trump;
        const previousDealAttempt = game.dealAttempt;
        const previousPoints = game.players[playerId].totalPoints;
        const result = botSession.apply(playerId, decision, "turn");

        if (result.kind !== "play")
            throw new Error("Invalid computer play result.");

        return recordPlayResult(result.result, previousTrump, previousDealAttempt, previousPoints);
    }

    // ##############
    // Completed trick acknowledgement.
    // Подтверждение завершённой взятки.
    // ##############

    function continueTrick(): void {
        if (lastTrick === null)
            throw new Error("No completed trick.");

        resetTrickState();
    }

    // ##############
    // Round scoring.
    // Запись результатов раздачи.
    // ##############

    function score(): CommandResult {
        // (!) The last trick must be acknowledged before scoring.
        // (!) Последняя взятка должна быть убрана перед записью очков.
        if (lastTrick !== null)
            throw new Error("Completed trick is pending.");

        const contract = game.contract;

        if (contract === null)
            throw new Error("Round contract not found.");

        const result = scoreRound(game);

        // (!) Record history only after successful scoring.
        // (!) Записываем историю только после успешного начисления очков.
        const completed = {
            result,
            contractPlayerId: contract.playerId,
            contractAmount: contract.amount,
            players: game.players.map(player => ({
                playerId: player.id,
                roundPoints: player.roundPoints,
                tricksWon: player.tricksWon
            }))
        };
        for (const history of histories.values())
            history.rounds.push({ ...completed, ownMarriages: history.marriages });

        const notices: GameNotice[] = [];
        for (const score of result.players) {
            const { resetAfterBase, resetAfterBolt } = getScoreBreakdown(score);
            if (resetAfterBase !== 0)
                notices.push(notice("scoreReset", score.playerId, resetAfterBase));
            if (score.boltAdded)
                notices.push(notice("bolt", score.playerId, score.bolts || BOLT_PENALTY_LIMIT));
            if (score.boltDelta < 0)
                notices.push(notice("bolts", score.playerId, -score.boltDelta));

            if (resetAfterBolt !== 0)
                notices.push(notice("scoreReset", score.playerId, resetAfterBolt));

            const barrel = getBarrelStatus(score, result.winnerId);
            if (barrel === "enteredBarrel" || barrel === "staysOnBarrel" || barrel === "gameWinner")
                notices.push(notice(barrel === "gameWinner" ? "victory" : barrel, score.playerId, score.totalPoints));
            if (barrel === "fellOffBarrel" || barrel === "simultaneousEntry")
                notices.push(notice(barrel === "fellOffBarrel" ? "barrel" : "simultaneous", score.playerId, BARREL_PENALTY_POINTS));
        }

        return completeWithEvents([{ kind: "roundScored", winnerId: result.winnerId, contractDone: result.contractDone, resigned: result.resigned, scores: result.players.map(({ playerId, previousPoints, totalPoints }) => ({ playerId, previousPoints, totalPoints })) }], notices);
    }

    // ##############
    // Public controller API.
    // Публичный API контроллера.
    // ##############

    return function seat(humanPlayerId: number): GameController {
        // (!) Only the addressed observation may cross the seat boundary.
        // (!) За границу места выходит только снимок адресата.
        function view<T extends CommandResult>(result: T): T & GameUpdate;
        function view(result: CommandResult | void): GameUpdate | void;
        function view(result: CommandResult | void): GameUpdate | void {
            if (result)
                return { ...result, observation: getObservation(humanPlayerId) };
        }

        return {
            humanPlayerId, sessionId, getObservation: () => getObservation(humanPlayerId), getEventCursor: () => eventSequence, getBotId: botSession.getBotId,
            start: () => view(start()),
            cut: count => view(cut(humanPlayerId, count)),
            deal: () => view(deal()),
            reviewHand: redeal => view(reviewHand(humanPlayerId, redeal)),
            raise: amount => view(raise(humanPlayerId, amount)),
            pass: () => view(pass(humanPlayerId)),
            challenge: check => view(challenge(humanPlayerId, check)),
            take: index => view(take(humanPlayerId, index)),
            redealTalon: () => view(redealTalon(humanPlayerId)),
            exchange: transfers => view(exchange(humanPlayerId, transfers)),
            order: amount => view(order(humanPlayerId, amount)),
            reviewResignation: resign => view(reviewResignation(humanPlayerId, resign)),
            play: (card, declareMarriage) => view(play(humanPlayerId, card, declareMarriage)),
            score: () => view(score()),
            cutBot: () => view(cutBot()),
            reviewBot: () => view(reviewBot()),
            bidBot: () => view(bidBot()),
            challengeBot: () => view(challengeBot()),
            exchangeBot: () => view(exchangeBot()),
            orderBot: () => view(orderBot()),
            reviewBotResignation: () => view(reviewBotResignation()),
            playBot: () => view(playBot()),
            continueTrick
        };
    };
}
