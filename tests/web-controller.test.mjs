import test from "node:test";
import assert from "node:assert/strict";

import { GAME_PHASES } from "thousand-game";

import {
    createGameController
} from "../src/web/game/controller.ts";

// ##############
// Browser game controller tests.
// Проверка браузерного контроллера.
// ##############

function createController() {
    return createGameController(
        {
            playerCount: 3,
            opponents: ["aries", "taurus"]
        },
        {
            game: () => 0.99,
            bots: () => 0.5
        }
    );
}

test("Browser controller creates a game", () => {
    const controller = createController();

    const observation = controller.getObservation();

    assert.equal(observation.phase, GAME_PHASES.WAITING);
    assert.equal(observation.players.length, 3);
    assert.equal(controller.humanPlayerId, 0);
});

test("Browser controller assigns bot identities", () => {
    const controller = createController();

    assert.equal(controller.getBotId(0), undefined);
    assert.equal(controller.getBotId(1), "aries");
    assert.equal(controller.getBotId(2), "taurus");
});

test("Browser controller starts a round", () => {
    const controller = createController();

    controller.start();

    const observation = controller.getObservation();

    assert.equal(observation.phase, GAME_PHASES.CUTTING);
    assert.equal(observation.roundNumber, 1);
    assert.equal(observation.currentPlayerId, 0);
});

test("Browser controller cuts and deals cards", () => {
    const controller = createController();

    controller.start();

    const result = controller.cut(1);

    assert.equal(result.outcome, 0);

    controller.deal();

    const observation = controller.getObservation();

    assert.equal(observation.phase, GAME_PHASES.DEALING);
    assert.equal(observation.hand.length, 7);
    assert.ok(
        observation.players.every(player => player.handSize === 7)
    );
});

test("Browser controller rejects repeated dealing", () => {
    const controller = createController();

    controller.start();
    controller.cut(1);
    controller.deal();

    assert.throws(() => controller.deal());
});

test("Browser controller hides private information", () => {
    const controller = createController();

    controller.start();
    controller.cut(1);
    controller.deal();

    const observation = controller.getObservation();

    assert.equal("deck" in observation, false);
    assert.equal("secondTalon" in observation, false);
    assert.equal(observation.visibleTalon.length, 0);

    for (const player of observation.players) {
        assert.equal("hand" in player, false);
    }
});

test("Browser observation is independent", () => {
    const controller = createController();

    controller.start();
    controller.cut(1);
    controller.deal();

    const observation = controller.getObservation();

    observation.hand.pop();

    assert.equal(
        controller.getObservation().hand.length,
        7
    );
});

test("Browser controller rejects invalid opponent count", () => {
    assert.throws(() => createGameController({
        playerCount: 3,
        opponents: ["aries"]
    }));
});