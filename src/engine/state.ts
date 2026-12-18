import { GAME_PHASES, PENALTY_POINTS, BARREL_SCORE, BARREL_PENALTY_POINTS, SCORE_RESET_VALUE } from "./constants.ts";
import { createDeck, shuffleDeck } from "./deck.ts";
import type { Card, GameState, PlayerState } from "./types.ts";

// ##############
// Shared game state operations.
// Общие операции с состоянием партии.
// ##############

// Keep optional simulation generators outside the serializable game state.
const randomSources = new WeakMap<GameState, () => number>();

/** @internal */
export function setGameRandomSource(game: GameState, random: () => number): void {
    randomSources.set(game, random);
}

/** @internal */
export function getGameRandomSource(game: GameState): () => number {
    return randomSources.get(game) ?? Math.random;
}

/** @internal */
export function shuffleRoundDeck(game: GameState, deck: readonly Card[] = createDeck()): Card[] {
    return shuffleDeck(deck, getGameRandomSource(game));
}

/**
 * Возвращает активных игроков текущей раздачи.
 * Returns the active players of the current round.
*/
export function getActivePlayers(game: GameState): readonly PlayerState[] {
    if (game.players.length === 4)
        return game.players.filter(player => player.id !== game.dealerId);

    return game.players;
}

/**
 * Обнуляет счёт при точном попадании в +/-SCORE_RESET_VALUE (если enableScoreReset=true)
 */
export function applyScoreReset(points: number, enabled: boolean): number {
    if (enabled && Math.abs(points) === SCORE_RESET_VALUE)
        return 0;

    return points;
}

/** Nominal penalty before a possible reset. / Размер штрафа до возможного самосвала. */
export function getPenaltyPoints(totalPoints: number): number {
    return totalPoints === BARREL_SCORE ? BARREL_PENALTY_POINTS : PENALTY_POINTS;
}

/**
 * Применяет штраф к игроку.
 * Applies penalty to a player.
*/
export function applyPenalty(game: GameState, player: PlayerState): number {
    if (!game.rules.enablePenalties)
        return 0;

    const onBarrel = player.totalPoints === BARREL_SCORE;
    const points = getPenaltyPoints(player.totalPoints);
    player.totalPoints -= points;
    if (onBarrel)
        player.barrelAttemptsUsed = 0;

    // Score reset (+/- 555)
    player.totalPoints = applyScoreReset(player.totalPoints, game.rules.enableScoreReset);
    return points;
}

/**
 * @internal
 * Отменяет текущую раздачу и начинает её заново.
 * - Сбрасывает состояние розыгрыша, торгов, прикупа и контракта.
 * - Сохраняет общий счёт игроков и накопленные счётчики.
 * - При необходимости передаёт право сдачи следующему игроку.
 *
 * Cancels the current round and starts it again.
 * - Resets playing, bidding, talon and contract states.
 * - Preserves player scores and accumulated counters.
 * - Passes the deal to the next player if required.
 *
 * @param game - Current game state. / Текущее состояние игры.
 * @param rotateDealer - Whether to change the dealer. / Менять ли сдающего.
*/
export function restartUnplayedRound(game: GameState, rotateDealer: boolean = false): void {
    const allowedPhase = rotateDealer
        ? game.phase === GAME_PHASES.BIDDING || game.phase === GAME_PHASES.PLAYING
        : game.phase === GAME_PHASES.DEALING || game.phase === GAME_PHASES.EXCHANGING;
    if (!allowedPhase || game.roundNumber < 1 || game.roundResult !== null || game.winnerId !== null)
        throw new Error("Cannot restart the round in the current phase.");

    let dealerIndex = game.players.findIndex(player => player.id === game.dealerId);
    if (dealerIndex === -1)
        throw new Error("Dealer not found.");

    const deck = shuffleRoundDeck(game);

    if (rotateDealer)
    {
        dealerIndex = (dealerIndex + 1) % game.players.length;
        game.dealerId = game.players[dealerIndex].id;
    }

    const cutterIndex = (dealerIndex + 1) % game.players.length;

    resetRoundState(game, deck);

    // Return to CUTTING game phase
    game.currentPlayerId = game.players[cutterIndex].id;
    game.phase = GAME_PHASES.CUTTING;
}

/** @internal */
export function resetRoundState(game: GameState, deck: readonly Card[]): void {
    game.dealAttempt = (game.dealAttempt ?? 0) + 1;

    // Reset round state of all players
    for (const player of game.players) {
        player.hand = [];
        player.roundPoints = 0;
        player.tricksWon = 0;
    }

    // Prepare a new deck, reset trump
    game.deck = deck;
    game.talon = [];
    game.secondTalon = [];

    // Reset states
    game.bidding = null;
    game.exchange = null;
    game.contract = null;
    game.roundResult = null;

    // Reset trump and current trick
    game.currentTrick = [];
    game.trump = {
        suit: null,
        playerId: null
    };

    // Reset counters
    game.cutting = {
        revealedCard: null,
        jackCount: 0,
        nineCount: 0
    };
}
