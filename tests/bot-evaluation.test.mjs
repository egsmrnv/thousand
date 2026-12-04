import assert from "node:assert/strict";
import test from "node:test";
import { SUITS, RANKS } from "thousand-game";
import { evaluateHand } from "../src/bots/index.ts";

test("a lone king has the documented two- and three-hand weights and points", () => {
    const king = { suit: SUITS.HEARTS, rank: RANKS.KING };
    for (const [players, weight] of [[2, 0.38], [3, 0.20]]) {
        const hand = evaluateHand([king], players);
        assert.equal(hand.estimatedTricks, weight);
        assert.equal(hand.controlCards, 0);
        assert.equal(hand.marriagePoints, 0);
        assert.equal(hand.estimatedPoints, 4 * weight + (120 - 4) * weight);
    }
});
