import assert from "node:assert/strict";
import test from "node:test";
import {
    createGame, startRound, cutDeck, dealRound, getActivePlayers, getCardId, getVisibleTalon, RANKS
} from "thousand-game";
import { createPlayerObservation } from "../src/bots/index.ts";
import { simulationRandom } from "../scripts/simulation-random.mjs";

function successfulCut(size, sample) {
    let random = () => 0.5;
    const game = createGame(size, undefined, () => random());
    startRound(game);
    assert.equal(game.cutting.revealedCard, null);
    const deck = [...game.deck];
    const count = deck.findIndex((c, i) => i > 0 && c.rank !== RANKS.NINE && c.rank !== RANKS.JACK) + 1;
    const order = [...deck.slice(count), ...deck.slice(0, count)];
    random = () => assert.fail("A successful cut must not consume randomness");
    const result = cutDeck(game, count);
    assert.equal(result.outcome, 0);
    assert.deepEqual(result.revealedCard, order.at(-1));
    assert.deepEqual(game.deck, order);
    random = sample;
    return { game, order };
}

function checkPlayers(game, order, cardsPerHand) {
    const active = getActivePlayers(game);
    const shown = order.at(-1);
    for (const [seat, player] of active.entries()) {
        const expected = Array.from({ length: cardsPerHand }, (_, i) => order[i * active.length + seat]);
        assert.deepEqual(player.hand, expected);
    }
    for (const player of game.players) {
        const observation = createPlayerObservation(game, player.id);
        assert.deepEqual(observation.cutting.revealedCard, shown);
        assert.notEqual(observation.cutting.revealedCard, game.cutting.revealedCard);
        assert.deepEqual(observation.visibleTalon, []);
        assert.deepEqual(getVisibleTalon(game, player.id), []);
    }
}

for (const size of [3, 4]) {
    test(`sequential hands and public bottom card in the only talon at ${size} seats`, () => {
        const { game, order } = successfulCut(size, () => assert.fail("Unexpected shuffle while dealing"));
        dealRound(game);
        checkPlayers(game, order, 7);
        assert.deepEqual(game.talon, order.slice(21));
        assert.deepEqual(game.secondTalon, []);
        if (size === 4) assert.deepEqual(game.players.find(p => p.id === game.dealerId).hand, []);
    });
}

test("all 24 hidden orders of the last four cards preserve hands and public information", () => {
    const orders = new Set();
    const counts = [0, 0];
    let baseline;
    for (let a = 0; a < 4; a++) for (let b = 0; b < 3; b++) for (let c = 0; c < 2; c++) {
        const draws = [a / 4, b / 3, c / 2];
        const { game, order } = successfulCut(2, () => draws.shift());
        dealRound(game);
        checkPlayers(game, order, 10);
        assert.deepEqual(draws, []);
        const talons = [...game.talon, ...game.secondTalon].map(getCardId);
        assert.equal(game.talon.length, 2);
        assert.equal(game.secondTalon.length, 2);
        assert.deepEqual(talons.toSorted(), order.slice(20).map(getCardId).toSorted());
        orders.add(talons.join(","));
        counts[game.talon.some(card => getCardId(card) === getCardId(order.at(-1))) ? 0 : 1]++;
        const observations = game.players.map(p => createPlayerObservation(game, p.id));
        baseline ??= observations;
        assert.deepEqual(observations, baseline);
    }
    assert.equal(orders.size, 24);
    assert.deepEqual(counts, [12, 12]);
});

test("failed two-player talon shuffle preserves the entire deal and can be retried", () => {
    let draws = [0.5, NaN];
    const { game } = successfulCut(2, () => draws.shift());
    const before = structuredClone(game);
    assert.throws(() => dealRound(game), RangeError);
    assert.deepEqual(game, before);
    draws = [0.5, 0.25, 0];
    dealRound(game);
    assert.equal(game.secondTalon.length, 2);
});

test("seeded two-player dealing replays the cut, hands and both shuffled talons", () => {
    function replay(seed) {
        const game = createGame(2, undefined, simulationRandom(seed, "deck"));
        startRound(game);
        for (let cuts = 0; cutDeck(game, 1).outcome !== 0; cuts++)
            assert.ok(cuts < 100, "No successful cut in the seeded replay");
        dealRound(game);
        return game;
    }
    for (const seed of [0, 1, 42]) assert.deepEqual(replay(seed), replay(seed));
});
