import test from "node:test";
import assert from "node:assert/strict";

import {
    createGameController
} from "../src/web/game/controller.ts";

import { RANKS, SUITS } from "thousand-game";
import {
    drawMenuCards,
    getTablePlayers
} from "../src/web/game/table-model.ts";

// ##############
// Table presentation tests.
// Тесты представления игрового стола.
// ##############

function createController(playerCount) {
    return createGameController(
        {
            playerCount,
            opponents: ["aries", "taurus", "gemini"]
                .slice(0, playerCount - 1)
        },
        {
            game: () => 0.99,
            bots: () => 0.5
        }
    );
}

test("Table supports all player counts", () => {
    const layouts = [
        [2, ["bottom", "top"]],
        [3, ["bottom", "left", "right"]],
        [4, ["bottom", "left", "top", "right"]]
    ];

    for (const [count, expected] of layouts) {
        const controller = createController(count);

        const players = getTablePlayers(
            controller.getObservation(),
            controller.getBotId
        );

        assert.deepEqual(
            players.map(player => player.seat),
            expected
        );

        assert.equal(players[0].isHuman, true);
    }
});

test("Table displays existing bot profiles", () => {
    const controller = createController(3);

    const players = getTablePlayers(
        controller.getObservation(),
        controller.getBotId
    );

    assert.equal(players[1].name, "Aries");
    assert.equal(players[1].symbol, "♈");

    assert.equal(players[2].name, "Taurus");
});

test("Table marks current player and dealer", () => {
    const controller = createController(4);

    controller.start();

    const observation = controller.getObservation();

    const players = getTablePlayers(
        observation,
        controller.getBotId
    );

    assert.equal(
        players.find(player => player.isDealer).playerId,
        observation.dealerId
    );

    assert.equal(
        players.find(player => player.isCurrent).playerId,
        observation.currentPlayerId
    );
});

test("Contract progress uses raw round points and belongs only to the contractor", () => {
    const controller = createController(3);
    const observation = controller.getObservation();

    for (const [points, remaining] of [[0, 110], [109, 1], [110, 0], [140, 0]]) {
        const players = getTablePlayers({
            ...observation,
            contract: { playerId: 1, amount: 110, resigned: false },
            players: observation.players.map(player => ({ ...player, totalPoints: 880, roundPoints: points }))
        }, controller.getBotId);

        assert.deepEqual(players.map(player => player.contractProgress), [null, { amount: 110, remaining }, null]);
        assert.equal(players[1].roundPoints, points);
    }
});

test("Resignation and scoring close the contract indicator", () => {
    const controller = createController(2);
    const observation = controller.getObservation();
    const contract = { playerId: 0, amount: 100, resigned: false };

    for (const state of [
        observation,
        { ...observation, contract: { ...contract, resigned: true } },
        { ...observation, contract, roundResult: { contractDone: false } }
    ]) {
        const players = getTablePlayers(state, controller.getBotId);
        assert.ok(players.every(player => player.contractProgress === null));
        assert.ok(players.every(player => player.isActive));
    }
});

test("Inactive dealer keeps a seat", () => {
    const controller = createController(4);

    controller.start();
    controller.cut(1);
    controller.deal();

    const players = getTablePlayers(
        controller.getObservation(),
        controller.getBotId
    );

    assert.equal(players.length, 4);

    const dealer = players.find(player => player.isDealer);

    assert.equal(dealer.isActive, false);
    assert.equal(dealer.handSize, 0);
});

test("Table does not expose private opponent cards", () => {
    const controller = createController(3);

    const players = getTablePlayers(
        controller.getObservation(),
        controller.getBotId
    );

    for (const player of players) {
        assert.equal("hand" in player, false);
    }
});
test("Table observation reports deck count", () => {
    const controller = createController(3);

    assert.equal(
        controller.getObservation().deckCount,
        0
    );

    controller.start();

    assert.equal(
        controller.getObservation().deckCount,
        24
    );
});

test("Table observation reports a three-card talon", () => {
    const controller = createController(3);

    controller.start();
    controller.cut(1);
    controller.deal();

    const observation = controller.getObservation();

    assert.equal(observation.deckCount, 0);

    assert.deepEqual(
        observation.talonCounts,
        [3, 0]
    );

    assert.equal(
        observation.visibleTalon.length,
        0
    );
});

test("Table observation reports two separate talons", () => {
    const controller = createController(2);

    controller.start();
    controller.cut(1);
    controller.deal();

    const observation = controller.getObservation();

    assert.deepEqual(
        observation.talonCounts,
        [2, 2]
    );

    assert.equal(
        observation.selectedTalonIndex,
        null
    );
});

test("Table observation reports four-player talon", () => {
    const controller = createController(4);

    controller.start();
    controller.cut(1);
    controller.deal();

    assert.deepEqual(
        controller.getObservation().talonCounts,
        [3, 0]
    );
});

test("Table observation does not reveal hidden piles", () => {
    const controller = createController(2);

    controller.start();
    controller.cut(1);
    controller.deal();

    const observation = controller.getObservation();

    assert.equal("deck" in observation, false);
    assert.equal("talon" in observation, false);
    assert.equal("secondTalon" in observation, false);

    assert.equal(observation.visibleTalon.length, 0);
});

test("Table pile counts are independent snapshots", () => {
    const controller = createController(3);

    controller.start();
    controller.cut(1);
    controller.deal();

    const observation = controller.getObservation();

    observation.talonCounts[0] = 999;

    assert.deepEqual(
        controller.getObservation().talonCounts,
        [3, 0]
    );
});
test("Menu cards keep all eight ordered marriages and otherwise contrast black and red", () => {
    const marriages = [];
    for (let i = 0; i < 24; i++) {
        for (let j = 0; j < 23; j++) {
            const draws = [(i + .5) / 24, (j + .5) / 23, 0, .02, .9, .99];
            const [first, second] = drawMenuCards(() => draws.shift());
            if (first.suit === second.suit) {
                assert.deepEqual(new Set([first.rank, second.rank]), new Set([RANKS.KING, RANKS.QUEEN]));
                marriages.push(first.suit);
            } else {
                assert.equal(first.suit, SUITS.SPADES);
                assert.equal(second.suit, SUITS.DIAMONDS);
                assert.notEqual(first.rank, second.rank);
            }
        }
    }
    assert.equal(marriages.length, 8);
    for (const suit of Object.values(SUITS))
        assert.equal(marriages.filter(value => value === suit).length, 2);
});
