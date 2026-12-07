import type { CompletedRound } from "./types.ts";
import type { TablePlayer } from "./table-model.ts";

// ##############
// Player game statistics.
// Статистика игрока за партию.
// ##############

export type PlayerGameStatistics = {
    readonly player: TablePlayer;

    readonly roundsPlayed: number;
    readonly roundPoints: number;
    readonly tricksWon: number;

    readonly contracts: number;
    readonly contractsDone: number;
    readonly contractsFailed: number;
    readonly contractsResigned: number;
};

// ##############
// Game statistics.
// Статистика партии.
// ##############

/**
 * Aggregates statistics from completed rounds.
 * Собирает статистику завершённых раздач.
 */
export function getGameStatistics(players: readonly TablePlayer[], history: readonly CompletedRound[], winnerId: number | null): PlayerGameStatistics[] {
    const statistics = players.map(player => {
        const playerId = player.playerId;

        let roundsPlayed = 0;
        let roundPoints = 0;
        let tricksWon = 0;

        let contracts = 0;
        let contractsDone = 0;
        let contractsFailed = 0;
        let contractsResigned = 0;

        for (const round of history) {
            const score = round.result.players.find(score => score.playerId === playerId);
            const stats = round.players.find(stats => stats.playerId === playerId);

            if (score === undefined || stats === undefined)
                throw new Error("Round player statistics not found.");

            if (score.isActive && !round.result.resigned)
                roundsPlayed++;

            roundPoints += stats.roundPoints;
            tricksWon += stats.tricksWon;

            if (round.contractPlayerId !== playerId)
                continue;

            contracts++;

            if (round.result.resigned)
                contractsResigned++;
            else if (round.result.contractDone)
                contractsDone++;
            else
                contractsFailed++;
        }

        return { player, roundsPlayed, roundPoints, tricksWon, contracts, contractsDone, contractsFailed, contractsResigned };
    });

    // (!) The winner is determined by the engine, not by sorting.
    // (!) Победителя определяет движок, а не сортировка очков.
    return statistics.sort((a, b) => {
        if (a.player.playerId === winnerId)
            return b.player.playerId === winnerId ? 0 : -1;

        if (b.player.playerId === winnerId)
            return 1;

        return b.player.totalPoints - a.player.totalPoints || a.player.playerId - b.player.playerId;
    });
}