import assert from "node:assert/strict";
import test from "node:test";
import { BOT_IDS } from "../src/bots/index.ts";
import { tournamentSeats } from "../scripts/tournament-schedule.mjs";
import { createTournamentStats, matchCollector, recordMatch, tournamentRates } from "../scripts/tournament-stats.mjs";
import { evaluateStrategies, summarizePairs } from "../scripts/evaluate-strategies.mjs";
import { runBotTournament, simulateBotGame } from "../scripts/simulate-bots.mjs";
import { simulationRandom, tournamentRange } from "../scripts/simulation-random.mjs";

for (const size of [2, 3, 4]) {
    test(`all 13 profiles have equal seats and meet every opponent on ${size}-seat tables`, () => {
        const lineups = [...tournamentSeats(size, 29)];
        assert.deepEqual(lineups, [...tournamentSeats(size, 29)]);
        assert.notDeepEqual(lineups, [...tournamentSeats(size, 30)]);
        const pairs = new Map();
        const seats = Object.fromEntries(BOT_IDS.map(id => [id, Array(size).fill(0)]));
        for (const lineup of lineups) {
            assert.equal(new Set(lineup).size, size);
            for (const [seat, id] of lineup.entries()) {
                seats[id][seat]++;
                for (const opponent of lineup.slice(seat + 1)) {
                    const key = [id, opponent].sort().join("/");
                    pairs.set(key, (pairs.get(key) ?? 0) + 1);
                }
            }
        }
        assert.equal(pairs.size, 78);
        assert.ok([...pairs.values()].every(count => count === size));
        for (const counts of Object.values(seats))
            assert.ok(counts.every(count => count === 12 / (size - 1)));
    });
}

test("collected match metrics reconcile with engine scores, auctions and opponent counts", () => {
    const lineup = ["aries", "libra", "virgo", "ophiuchus"];
    const stats = createTournamentStats();
    const collect = matchCollector(stats, lineup);
    let last;
    let auctions = 0;
    const result = simulateBotGame(lineup, 8, { onEvent(event) {
        collect(event);
        if (event.kind === "score") last = event.result;
        if (event.kind === "auction") auctions++;
    } });
    recordMatch(stats, lineup, result);
    const rows = lineup.map(id => stats[id]);
    const sum = key => rows.reduce((total, row) => total + row[key], 0);
    assert.equal(sum("wins"), 1);
    assert.equal(sum("contracts"), result.rounds);
    assert.equal(sum("auctionsWon"), auctions);
    assert.equal(sum("auctionsPlayed"), auctions * 3);
    assert.equal(sum("detected"), sum("confirmed"));
    assert.equal(sum("estimatedHands"), (result.rounds - sum("resigned")) * 3);
    for (const [seat, row] of rows.entries()) {
        assert.equal(row.scoreDelta, last.players.find(p => p.playerId === seat).totalPoints);
        assert.ok(row.marriagesDeclared <= row.marriagesHeld);
        assert.ok(row.detected <= row.bluffs);
        assert.ok(row.wins <= row.barrelEntries);
    }
    assert.equal(tournamentRates(createTournamentStats().aries).challengePrecision, null);
});

test("paired intervals use seed blocks and distinguish a loss from a gain", () => {
    const blocks = [{ pairs: 4, nativeLimited: 0, alternativeLimited: 0, nativeWins: 3, alternativeWins: 1 }, { pairs: 4, nativeLimited: 0, alternativeLimited: 0, nativeWins: 0, alternativeWins: 2 }];
    const summary = summarizePairs(blocks, simulationRandom(1, "test"));
    assert.equal(summary.pairs, 8);
    assert.equal(summary.delta, 0);
    assert.deepEqual(summary.interval95, [-0.5, 0.5]);
    assert.equal(summarizePairs(blocks.slice(0, 1), () => 0).interval95, null);
});

test("an unresolved match counts for every seat with no invented winner", () => {
    const lineup = ["aries", "pisces"];
    const stats = createTournamentStats();
    const result = simulateBotGame(lineup, 1, { roundLimit: 1 });
    assert.equal(result.status, "roundLimit");
    assert.equal(result.winner, null);
    assert.equal(result.rounds, 1);
    recordMatch(stats, lineup, result);
    for (const id of lineup) {
        assert.equal(stats[id].games, 1);
        assert.equal(stats[id].limited, 1);
        assert.equal(stats[id].wins, 0);
    }
});

test("one-round tournament and evaluation reports keep every scheduled game", () => {
    const report = runBotTournament(1, 1, 1);
    let total = 0;
    for (const [size, table] of Object.entries(report.tables)) {
        const profiles = Object.values(table.profiles);
        assert.equal(profiles.length, BOT_IDS.length);
        assert.equal(table.limited, table.games);
        assert.equal(profiles.reduce((sum, p) => sum + p.games, 0), table.games * Number(size));
        total += table.games;
    }
    assert.equal(total, 286);
    const evaluation = evaluateStrategies(1, 1, 1);
    let pairs = 0;
    for (const result of Object.values(evaluation.comparisons)) {
        assert.equal(result.nativeLimited, result.pairs);
        assert.equal(result.alternativeLimited, result.pairs);
        assert.equal(result.delta, 0);
        pairs += result.pairs;
    }
    assert.equal(evaluation.games, total + pairs);
    assert.deepEqual(tournamentRange(["1", "1"]), { firstSeed: 1, count: 1, roundLimit: 200 });
    for (const value of ["0", "-1", "nan", "0.5"])
        assert.throws(() => tournamentRange(["1", "1", value]), RangeError);
});
