import assert from "node:assert/strict";
import test from "node:test";
import { createGame, createGameRules, startRound, startBidding, raiseBid, passBid } from "thousand-game";
import { createBotSession } from "../src/bots/index.ts";
import { dealWithTalon } from "./fixtures.mjs";

test("a new raise reopens an invitation for a bot which declined a previous challenge", () => {
    const game = createGame(3, createGameRules({ allowBidBluff: true, enablePenalties: true }), () => 0);
    startRound(game);
    dealWithTalon(game);
    startBidding(game);
    const id = game.currentPlayerId;
    passBid(game, id);
    const session = createBotSession(game, [{ playerId: id, botId: "leo" }], () => 0, () => ({ kind: "skip" }));
    for (let amount = 105; amount <= 120; amount += 5)
        raiseBid(game, game.currentPlayerId, amount);
    for (const bid of [125, 130]) {
        raiseBid(game, game.currentPlayerId, bid);
        const before = structuredClone(game);
        assert.equal(session.decide(id, "challenge").kind, "skip");
        assert.throws(() => session.decide(id, "challenge"));
        assert.deepEqual(game, before);
    }
});
