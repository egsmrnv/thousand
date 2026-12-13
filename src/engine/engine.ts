import { RANKS, GAME_PHASES, CUT_PENALTY_LIMIT, MIN_HAND_POINTS, BANANAS_COUNT, MIN_HAND_POINTS_TWO_PLAYERS } from "./constants.ts";
import { createGameRules, DEFAULT_GAME_RULES } from "./settings.ts";
import type { GameRules } from "./settings.ts";
import { getRandomIndex, validateDeck, dealCards, validateDeal } from "./deck.ts";
import type { Card, GameState, PlayerState, CutResult } from "./types.ts";
import { copyCard, getCardsPoints } from "./cards.ts";
import { getActivePlayers, applyPenalty, restartUnplayedRound, resetRoundState, setGameRandomSource, getGameRandomSource, shuffleRoundDeck } from "./state.ts";

// ##############
// Logic for game phases, rounds, and states.
// Логика игровых фаз, раундов и состояний.
// ##############

/**
 * Creates the new game with initial state.
 *
 * @param playerCount - Number of players. / Количество игроков.
 * @param rules - Game rules. / Правила игры.
 * @param random - Source of numbers in [0, 1). / Источник чисел от 0 включительно до 1 исключительно.
 * @returns Initial game state. / Начальное состояние игры.
*/
export function createGame(playerCount: 2 | 3 | 4, rules: Parameters<typeof createGameRules>[0] = DEFAULT_GAME_RULES, random: () => number = Math.random): GameState {
    if (playerCount !== 2 && playerCount !== 3 && playerCount !== 4)
        throw new Error("Unsupported player count.");

    const gameRules = createGameRules(rules);
    const players: PlayerState[] = [];

    for (let i = 0; i < playerCount; i++) {
        players.push({
            id: i,
            hand: [],
            totalPoints: 0,
            roundPoints: 0,
            tricksWon: 0,
            bolts: 0,
            bananasRemaining: gameRules.enableBananas ? BANANAS_COUNT : 0,
            barrelAttemptsUsed: 0
        });
    }

    const game: GameState = {
        rules: Object.freeze(gameRules),
        players: players,
        bidding: null,
        exchange: null,
        contract: null,
        phase: GAME_PHASES.WAITING,
        roundNumber: 0,
        dealAttempt: 0,
        roundResult: null,
        cutting: {
            revealedCard: null,
            jackCount: 0,
            nineCount: 0
        },
        deck: [],
        talon: [],
        secondTalon: [],
        dealerId: players[getRandomIndex(players.length, random)].id,
        currentPlayerId: null,
        trump: {
            suit: null,
            playerId: null
        },
        currentTrick: [],
        winnerId: null
    };

    if (random !== Math.random)
        setGameRandomSource(game, random);

    return game;
}

/**
 * Подготавливает новую раздачу.
 * Prepares a new round.
 *
 * @param game - Current game state. / Текущее состояние игры.
*/
export function startRound(game: GameState): void {
    if (game.phase !== GAME_PHASES.WAITING && game.phase !== GAME_PHASES.SCORING)
        throw new Error("Cannot start a round in the current phase.");

    if (game.winnerId !== null)
        throw new Error("The game is already finished.");

    if (game.phase === GAME_PHASES.SCORING && (game.roundResult === null || game.roundResult.roundNumber !== game.roundNumber))
        throw new Error("The previous round has not been scored.");

    let dealerIndex = game.players.findIndex(player => player.id === game.dealerId);

    if (dealerIndex === -1)
        throw new Error("Dealer not found.");

    // Prepare a new deck
    const deck = shuffleRoundDeck(game);

    if (game.phase === GAME_PHASES.SCORING) {
        dealerIndex = (dealerIndex + 1) % game.players.length;
        game.dealerId = game.players[dealerIndex].id;
    }

    const cutterIndex = (dealerIndex + 1) % game.players.length;
    const cutter = game.players[cutterIndex];

    resetRoundState(game, deck);
    game.roundNumber++;

    // Start deck cutting phase
    game.currentPlayerId = cutter.id;
    game.phase = GAME_PHASES.CUTTING;
}

/**
 * Cнятие колоды (перед раздачей).
 * Performs a deck cut.
 *
 * @param game - Current game state. / Состояние партии.
 * @param cutCount - Number of cards to cut. / Количество снимаемых карт.
 * @returns Result of the deck cut. / Результат снятия колоды.
*/
export function cutDeck(game: GameState, cutCount: number): CutResult {
    // (!) Validate game phase
    if (game.phase !== GAME_PHASES.CUTTING)
        throw new Error("Cannot cut the deck in the current phase.");

    // Validate deck
    if (!validateDeck(game.deck))
        throw new Error("Invalid deck.");

    // (!) Validate the selected number of cards
    if (
        !Number.isInteger(cutCount) ||
        cutCount < 1 ||
        cutCount >= game.deck.length
    )
        throw new Error("Invalid cut count.");

    // Find the dealer and cutter
    const dealerIndex = game.players.findIndex(
        player => player.id === game.dealerId
    );

    if (dealerIndex === -1)
        throw new Error("Dealer not found.");

    const cutterIndex = (dealerIndex + 1) % game.players.length;
    const dealer = game.players[dealerIndex];
    const cutter = game.players[cutterIndex];

    // Cut the deck
    const top = game.deck.slice(0, cutCount);
    const bottom = game.deck.slice(cutCount);

    const cutCards = [...bottom, ...top];

    // Reveal the bottom card
    const revealedCard = copyCard(cutCards[cutCards.length - 1]);

    // (!) Check the revealed card
    if (revealedCard.rank !== RANKS.JACK && revealedCard.rank !== RANKS.NINE) {
        // > Successful cut
        game.deck = cutCards;
        game.cutting.revealedCard = copyCard(revealedCard);
        game.phase = GAME_PHASES.DEALING;
        game.currentPlayerId = null;

        return {
            revealedCard,
            outcome: 0
        };
    }

    // > Shuffle the deck and repeat the cut
    game.deck = shuffleRoundDeck(game, cutCards);
    game.cutting.revealedCard = copyCard(revealedCard);
    if (revealedCard.rank === RANKS.JACK)
        game.cutting.jackCount++;
    else
        game.cutting.nineCount++;

    // Determine the player responsible for the penalty
    const penalizedPlayer =
        game.cutting.jackCount >= CUT_PENALTY_LIMIT
            ? dealer
            : game.cutting.nineCount >= CUT_PENALTY_LIMIT
                ? cutter
                : null;

    // (!) Penalty limit reached
    if (penalizedPlayer !== null) {
        const points = applyPenalty(game, penalizedPlayer);
        const dealerChange = {
            jackCount: game.cutting.jackCount,
            nineCount: game.cutting.nineCount,
            penalty: points === 0 ? null : { playerId: penalizedPlayer.id, points }
        };

        // Rotate the dealer
        game.dealerId = cutter.id;

        const nextCutterIndex =
            (cutterIndex + 1) % game.players.length;

        game.currentPlayerId =
            game.players[nextCutterIndex].id;

        game.dealAttempt = (game.dealAttempt ?? 0) + 1;

        // Reset cutting counters
        game.cutting.jackCount = 0;
        game.cutting.nineCount = 0;

        return {
            revealedCard,
            outcome: 2,
            dealerChange
        };
    }

    // (!) First or second Jack / Nine
    return {
        revealedCard,
        outcome: 1
    };
}

/**
 * Распределяет карты между игроками.
 * Distributes cards between players.
 *
 * @param game - Current game state.
*/
export function dealRound(game: GameState): void {
    if (game.phase !== GAME_PHASES.DEALING)
        throw new Error("Cannot deal cards in the current phase.");

    const playerCount = game.players.length;

    if (playerCount !== 2 && playerCount !== 3 && playerCount !== 4)
        throw new Error("Unsupported player count.");

    const dealer = game.players.find(player => player.id === game.dealerId); // Find the dealer

    if (dealer === undefined)
        throw new Error("Dealer not found.");

    const handCount = playerCount === 2 ? 2 : 3;
    const { hands, talon, secondTalon } = dealCards(game.deck, handCount, getGameRandomSource(game));

    if (!validateDeal(hands, talon, handCount, secondTalon))
        throw new Error("Invalid card distribution.");

    // Assign hands
    const activePlayers = getActivePlayers(game);
    for (let i = 0; i < activePlayers.length; i++)
        activePlayers[i].hand = hands[i];

    // (!) 4-player game:
    // > The dealer does not participate in the round.
    if (playerCount === 4)
        dealer.hand = [];

    game.talon = talon;
    game.secondTalon = secondTalon;
    game.deck = [];
}

/**
 * Проверяет право на пересдачу.
 * Checks if a player can redeal.
 *
 * @param game - Current game state.
 * @param playerId 
 * @returns Whether a redeal is allowed. (true / false)
*/
export function canRequestRedeal(game: GameState, playerId: number): boolean {
    return findEligibleRedealPlayer(game, playerId) !== undefined;
}

/**
 * Returns the hand conditions for a redeal.
 * Возвращает основания пересдачи по составу руки.
*/
export function getHandRedealReasons(hand: readonly Card[], playerCount: number): { readonly points: number; readonly minPoints: number; readonly lowPoints: boolean; readonly fourNines: boolean; readonly fourJacks: boolean } {
    // (!) Not enough card points
    const points = getCardsPoints(hand);
    const minPoints = playerCount === 2 ? MIN_HAND_POINTS_TWO_PLAYERS : MIN_HAND_POINTS;

    // 4x9 or 4xJ
    const nineCount = hand.filter(card => card.rank === RANKS.NINE).length;
    const jackCount = hand.filter(card => card.rank === RANKS.JACK).length;

    return { points, minPoints, lowPoints: points < minPoints, fourNines: nineCount === 4, fourJacks: jackCount === 4 };
}

function findEligibleRedealPlayer(game: GameState, playerId: number): PlayerState | undefined {
    if (!game.rules.allowRedeal)
        return undefined;

    // (!) Redeal is allowed after dealing
    if (game.phase !== GAME_PHASES.DEALING)
        return undefined;

    const player = getActivePlayers(game).find(player => player.id === playerId);
    const handSize = game.players.length === 2 ? 10 : 7;

    // (!) Player must have a full dealt hand
    if (player === undefined || player.hand.length !== handSize)
        return undefined;

    if (game.rules.enableBananas && player.bananasRemaining <= 0)
        return undefined;

    const reasons = getHandRedealReasons(player.hand, game.players.length);
    return reasons.fourNines || reasons.fourJacks || reasons.lowPoints ? player : undefined;
}

export function requestRedeal(game: GameState, playerId: number): void {
    const player = findEligibleRedealPlayer(game, playerId);
    if (player === undefined)
        throw new Error("Redeal is not allowed.");

    restartUnplayedRound(game);

    if (game.rules.enableBananas)
        player.bananasRemaining--;
}
