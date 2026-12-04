import assert from "node:assert/strict";
import test from "node:test";
import { simulateBotGame } from "../scripts/simulate-bots.mjs";
import { simulationRandom } from "../scripts/simulation-random.mjs";

test("consecutive seeds cover all dealer seats and deck draws are independent", () => {
    for (const size of [2, 3, 4]) {
        const counts = Array(size).fill(0);
        for (let seed = 1; seed <= 100; seed++) {
            const deck = simulationRandom(seed, "deck");
            const decisions = simulationRandom(seed, "decisions");
            const reference = simulationRandom(seed, "deck");
            const first = deck();
            assert.equal(first, reference());
            assert.notEqual(first, decisions());
            assert.equal(deck(), reference());
            counts[Math.floor(first * size)]++;
        }
        assert.ok(counts.every(count => count >= 10));
    }
});

for (const size of [2, 3, 4]) {
    test(`replay every decision and result of a complete ${size}-seat bot match`, () => {
        const lineup = ["virgo", "libra", "aries", "ophiuchus"].slice(0, size);
        const events = [];
        const first = simulateBotGame(lineup, 1, { onEvent: event => events.push(event) });
        let index = 0;
        const replay = simulateBotGame(lineup, 1, { onEvent: event => assert.deepEqual(event, events[index++]) });
        assert.deepEqual(replay, first);
        assert.equal(index, events.length);
        assert.ok(lineup.includes(first.winner));
        assert.equal(events.filter(event => event.kind === "score").length, first.rounds);
        const attempts = events.filter(event => event.kind === "attempt");
        assert.deepEqual(attempts.map(event => event.attempt), Array.from({length: first.attempts}, (_, i) => i + 1));
        assert.equal(first.attempts, first.rounds + events.filter(event => event.kind === "restart").length);
        const played = events.filter(event => event.kind === "score" && !event.result.resigned);
        assert.ok(played.length);
        for (const event of played) {
            assert.equal(event.observations.length, Math.min(3, size));
            assert.ok(event.observations.every(row => Number.isFinite(row.estimatedPoints) && Number.isInteger(row.roundPoints)));
        }
    });
}

test("the journal accounts for penalties, redeals, detected bluffs and resignations", () => {
    const reasons = new Set();
    let resignations = 0;
    let confirmed = 0;
    for (const seed of [2, 3, 4, 6]) {
        const bluffs = new Map();
        simulateBotGame(["aries", "scorpio", "ophiuchus"], seed, { onEvent(event) {
            if (event.kind === "decision" && event.decision.kind === "raiseBid") {
                assert.equal(event.bluff, event.decision.amount > event.justifiedLimit);
                bluffs.set(event.attempt, event.bluff);
            }
            if (event.kind === "decision" && event.result.kind === "challenge") {
                assert.equal(event.result.confirmed, bluffs.get(event.attempt));
                if (event.result.confirmed) confirmed++;
            }
            if (event.kind === "restart") {
                reasons.add(event.reason);
                if (event.reason === "cut" || event.reason === "challengeBid") {
                    assert.equal(event.scoreChanges.length, 1);
                    assert.notEqual(event.scoreChanges[0].before, event.scoreChanges[0].after);
                } else {
                    assert.deepEqual(event.scoreChanges, []);
                }
            }
            if (event.kind === "score" && event.result.resigned) {
                resignations++;
                assert.deepEqual(event.observations, []);
            }
        } });
    }
    assert.ok(confirmed > 0 && resignations > 0);
    assert.deepEqual(reasons, new Set(["cut", "challengeBid", "requestRedeal", "requestTalonRedeal"]));
});
