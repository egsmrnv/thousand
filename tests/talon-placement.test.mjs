import assert from "node:assert/strict";
import test from "node:test";
import {
    createGame, startRound, cutDeck, dealRound, getCardId, getVisibleTalon, RANKS
} from "thousand-game";
import { simulationRandom } from "../scripts/simulation-random.mjs";

for (const size of [2, 3, 4]) {
    test(`a successful public cut does not identify a talon at a ${size}-seat table`, () => {
        // Keep the initial dealer, ordered deck and shown card identical on every replay.
        const destinations = new Set();
        const sample = seed => {
            let random = () => 0.5;
            const game = createGame(size, undefined, () => random());
            startRound(game);
            const count = game.deck.findIndex(c => c.rank !== RANKS.NINE && c.rank !== RANKS.JACK) + 1;
            random = simulationRandom(seed, "placement");
            const cut = cutDeck(game, count);
            assert.equal(cut.outcome, 0);
            dealRound(game);
            const id = getCardId(cut.revealedCard);
            const piles = [...game.players.map(p => p.hand), game.talon, game.secondTalon];
            const matches = piles.flatMap((pile, index) => pile.some(c => getCardId(c) === id) ? [index] : []);
            assert.equal(matches.length, 1);
            for (const p of game.players) assert.deepEqual(getVisibleTalon(game, p.id), []);
            destinations.add(matches[0]);
            return piles;
        };
        for (let seed = 0; seed < 100; seed++) assert.deepEqual(sample(seed), sample(seed));
        assert.equal(destinations.size, Math.min(3, size) + (size === 2 ? 2 : 1));
        assert.ok(destinations.has(size));
        if (size === 2) assert.ok(destinations.has(size + 1));
    });
}

test("failed hidden shuffle leaves the cut available for a retry", () => {
    let draws = 0;
    let valid = true;
    const game = createGame(2, undefined, () => !valid && ++draws === 4 ? NaN : 0.5);
    startRound(game);
    const count = game.deck.findIndex(c => c.rank !== RANKS.NINE && c.rank !== RANKS.JACK) + 1;
    const before = structuredClone(game);
    valid = false;
    assert.throws(() => cutDeck(game, count), RangeError);
    assert.deepEqual(game, before);
    valid = true;
    assert.equal(cutDeck(game, count).outcome, 0);
    dealRound(game);
    assert.equal(game.secondTalon.length, 2);
});
