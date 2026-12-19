import { BARREL_SCORE } from "thousand-game";
import type { FinalPlayerRoundScore } from "thousand-game";

import type { CompletedRound, TableObservation } from "./types.ts";
import type { TablePlayer } from "./table-model.ts";

// ##############
// Confirmed score breakdown.
// Расклад подтверждённого счёта.
// ##############

export function getScoreBreakdown(score: FinalPlayerRoundScore) {
    const pointsBeforeReset = score.previousPoints + score.baseDelta;
    const pointsBeforeBarrel = score.totalPoints - score.barrelDelta;
    const pointsAfterBolt = score.pointsAfterBase + score.boltDelta;
    return { pointsBeforeReset, pointsBeforeBarrel, pointsAfterBolt, resetAfterBase: score.pointsAfterBase - pointsBeforeReset, resetAfterBolt: pointsBeforeBarrel - pointsAfterBolt };
}

export function getBarrelStatus(score: FinalPlayerRoundScore, winnerId: number | null) {
    if (winnerId !== null)
        return score.playerId === winnerId ? "gameWinner" : null;

    if (score.wasOnBarrel)
        return score.totalPoints === BARREL_SCORE ? "staysOnBarrel" : "fellOffBarrel";

    if (score.totalPoints === BARREL_SCORE)
        return "enteredBarrel";

    return getScoreBreakdown(score).pointsBeforeBarrel >= BARREL_SCORE ? "simultaneousEntry" : null;
}

export function getRoundScoreStages(score: FinalPlayerRoundScore): number[] {
    const { pointsBeforeReset, pointsBeforeBarrel, pointsAfterBolt, resetAfterBase, resetAfterBolt } = getScoreBreakdown(score);
    const stages = [score.previousPoints];
    if (resetAfterBase !== 0)
        stages.push(pointsBeforeReset, score.pointsAfterBase);
    if (resetAfterBolt !== 0)
        stages.push(pointsAfterBolt, pointsBeforeBarrel);
    stages.push(score.totalPoints);
    return stages.filter((value, index) => index === 0 || stages[index - 1] !== value);
}

// (!) A known nominal deduction can show the intermediate value of a confirmed reset.
// (!) Известный номинал штрафа позволяет показать промежуточный счёт при подтверждённом обнулении.
export function getPenaltyReset(previous: number, total: number, points?: number): number {
    if (previous === total || points === undefined || points <= 0 || total !== 0)
        return 0;

    return total - (previous - points);
}

export function getPenaltyScoreStages(previous: number, total: number, points?: number): number[] {
    if (previous === total)
        return [total];

    const reset = getPenaltyReset(previous, total, points);
    return reset === 0 ? [previous, total] : [previous, total - reset, total];
}

type ObservedCounters = Pick<TableObservation["players"][number], "bolts" | "barrelAttemptsUsed">;

export function getScoreCounterChanges(before: ObservedCounters | undefined, after: ObservedCounters | undefined) {
    if (before === undefined || after === undefined)
        return { boltsChanged: false, barrelAttemptUsed: false };

    return { boltsChanged: after.bolts !== before.bolts, barrelAttemptUsed: after.barrelAttemptsUsed > before.barrelAttemptsUsed };
}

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
