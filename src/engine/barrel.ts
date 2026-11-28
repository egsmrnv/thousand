
import { BARREL_SCORE, BARREL_ATTEMPTS, BARREL_PENALTY_POINTS, WIN_SCORE } from "./constants.ts";
import type { GameState, PlayerRoundScore, RoundScoreResult, FinalPlayerRoundScore, RoundResult } from "./types.ts";

// ##############
// Barrel logic and victory conditions.
// Логика бочки и условия победы.
// ##############

/**
 * После изменений счёта и попыток на бочке.
 * After changed points and barrel attempts.
 */
function createFinalPlayerScore(player: PlayerRoundScore, totalPoints: number = player.totalPoints, barrelAttemptsUsed: number = player.barrelAttemptsUsed): FinalPlayerRoundScore {
    return {
        ...player,
        totalPoints: totalPoints,
        barrelAttemptsUsed: barrelAttemptsUsed,
        barrelDelta: totalPoints - player.totalPoints
    };
}

function enterBarrel(player: PlayerRoundScore): FinalPlayerRoundScore {
    return createFinalPlayerScore(player, BARREL_SCORE, 0);
}

function leaveBarrel(player: PlayerRoundScore): FinalPlayerRoundScore {
    return createFinalPlayerScore(player, BARREL_SCORE - BARREL_PENALTY_POINTS, 0);
}

/**
 * Проверяет победу игрока.
 * Victory check.
 */
function canWinOnBarrel(game: GameState, result: RoundScoreResult, player: PlayerRoundScore): boolean {
    const contract = game.contract;

    return contract !== null && player.wasOnBarrel && player.isActive && !result.resigned && result.contractDone && contract.playerId === player.playerId && contract.amount >= WIN_SCORE - BARREL_SCORE;
}

/**
 * Обрабатывает события бочки:
 * - Победу текущего владельца
 * - Попытки.
 * - Попадание на бочку.
 * - Вытеснение и одновременная бочка.
 *
 * Computes barrel events:
 * - Victory of the current barrel owner.
 * - Attempts.
 * - Entering on the barrel.
 * - Displacement from barrel and simultaneous entry.
 *
 * (!) Does not modify the game state.
 */
export function resolveBarrel(game: GameState, result: RoundScoreResult): RoundResult {
    const previousOwners = result.players.filter(player => player.wasOnBarrel);

    // (!) Only one player on the barrel.
    if (previousOwners.length > 1)
        throw new Error("Multiple barrel owners.");

    const previousOwner = previousOwners[0];

    // (!) Victory has priority over all other barrel events (entries and etc.).
    if (previousOwner !== undefined && canWinOnBarrel(game, result, previousOwner))
    {
        const players = result.players.map(player => player.playerId === previousOwner.playerId ? createFinalPlayerScore(player, WIN_SCORE, 0) : createFinalPlayerScore(player));

        return {
            roundNumber: game.roundNumber,
            resigned: result.resigned,
            contractDone: result.contractDone,
            winnerId: previousOwner.playerId,
            players: players
        };
    }

    // Find all new barrel candidates.
    const candidates = result.players.filter(player => !player.wasOnBarrel && player.totalPoints >= BARREL_SCORE);
    const candidateIds = new Set(candidates.map(player => player.playerId));

    const players = result.players.map(player => {
        // (!) Previous barrel owner
        if (player.wasOnBarrel)
        {
            let attemptsUsed = player.barrelAttemptsUsed;

            // An attempt is consumed only after actual play. Resignation and an inactive dealer preserve attempts.
            if (!result.resigned && player.isActive)
                attemptsUsed++;

            // Displacement or all attempts used. Only one barrel penalty is applied.
            if (candidates.length > 0 || attemptsUsed >= BARREL_ATTEMPTS)
                return leaveBarrel(player);

            // Keep the current barrel owner.
            return createFinalPlayerScore(player, BARREL_SCORE, attemptsUsed);
        }

        // New barrel candidates
        if (candidateIds.has(player.playerId)) {
            // If several players enter the barrel simultaneously, then all candidates leave the barrel.
            if (candidates.length > 1)
                return leaveBarrel(player);

            return enterBarrel(player);
        }

        // Regular player without barrel events.
        return createFinalPlayerScore(player);
    });

    return {
        roundNumber: game.roundNumber,
        resigned: result.resigned,
        contractDone: result.contractDone,
        winnerId: null,
        players: players
    };
}