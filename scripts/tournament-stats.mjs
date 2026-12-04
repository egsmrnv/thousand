import { BARREL_SCORE } from "thousand-game";
import { BOT_IDS } from "../src/bots/index.ts";

export function createTournamentStats() {
    return Object.fromEntries(BOT_IDS.map(id => [id, {
        games: 0, limited: 0, wins: 0, rounds: 0, attempts: 0, scoreDelta: 0, auctionsPlayed: 0, auctionsWon: 0,
        contracts: 0, made: 0, resigned: 0, contractTotal: 0, raises: 0, bluffs: 0, detected: 0,
        challenges: 0, confirmed: 0, marriagesHeld: 0, marriagesDeclared: 0, barrelEntries: 0,
        estimatedHands: 0, absoluteError: 0
    }]));
}

export function matchCollector(stats, lineup) {
    const seats = lineup.map(id => stats[id]);
    let dealer;
    let bidder;
    return event => {
        switch (event.kind) {
            case "attempt":
                dealer = event.dealerId;
                bidder = null;
                break;
            case "decision": {
                const row = seats[event.playerId];
                if (event.decision.kind === "raiseBid") {
                    bidder = row;
                    row.raises++;
                    if (event.bluff) row.bluffs++;
                }
                if (event.result.kind === "challenge") {
                    row.challenges++;
                    if (event.result.confirmed) {
                        row.confirmed++;
                        bidder.detected++;
                    }
                }
                if (event.decision.kind === "playCard" && event.decision.declareMarriage)
                    row.marriagesDeclared++;
                break;
            }
            case "auction":
                for (const [seat, row] of seats.entries())
                    if (seats.length < 4 || seat !== dealer) row.auctionsPlayed++;
                seats[event.winnerId].auctionsWon++;
                break;
            case "restart":
                for (const change of event.scoreChanges)
                    seats[change.playerId].scoreDelta += change.after - change.before;
                break;
            case "score": {
                const owner = seats[event.contract.playerId];
                owner.contracts++;
                owner.contractTotal += event.contract.amount;
                if (event.result.contractDone) owner.made++;
                if (event.result.resigned) owner.resigned++;
                for (const score of event.result.players) {
                    const row = seats[score.playerId];
                    row.scoreDelta += score.totalPoints - score.previousPoints;
                    if (!score.wasOnBarrel && score.totalPoints === BARREL_SCORE) row.barrelEntries++;
                }
                for (const hand of event.observations) {
                    const row = seats[hand.playerId];
                    row.marriagesHeld += hand.marriages.length + Number(hand.hasAceMarriage);
                    row.estimatedHands++;
                    row.absoluteError += Math.abs(hand.estimatedPoints - hand.roundPoints);
                }
                break;
            }
        }
    };
}

export function recordMatch(stats, lineup, result) {
    for (const id of lineup) {
        stats[id].games++;
        if (result.winner === null) stats[id].limited++;
        stats[id].rounds += result.rounds;
        stats[id].attempts += result.attempts;
    }
    if (result.winner !== null) stats[result.winner].wins++;
}

export function tournamentRates(row) {
    const ratio = (value, total) => total ? value / total : null;
    return {
        winRate: ratio(row.wins, row.games), contractSuccessRate: ratio(row.made, row.contracts),
        meanContract: ratio(row.contractTotal, row.contracts), meanRoundDelta: ratio(row.scoreDelta, row.rounds),
        bidWinRate: ratio(row.auctionsWon, row.auctionsPlayed), bluffRate: ratio(row.bluffs, row.raises),
        bluffDetectionRate: ratio(row.detected, row.bluffs), challengePrecision: ratio(row.confirmed, row.challenges),
        marriageRealization: ratio(row.marriagesDeclared, row.marriagesHeld),
        barrelConversionRate: ratio(row.wins, row.barrelEntries),
        meanRounds: ratio(row.rounds, row.games), evaluationMAE: ratio(row.absoluteError, row.estimatedHands)
    };
}
