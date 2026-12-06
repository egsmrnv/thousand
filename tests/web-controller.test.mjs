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
test("Browser observation remains a separate snapshot", () => {
    const controller = createController();

    controller.start();
    controller.cut(1);

    const before = controller.getObservation();

    controller.deal();

    const after = controller.getObservation();

    assert.notEqual(before, after);
    assert.equal(before.hand.length, 0);
    assert.equal(after.hand.length, 7);
});

test("Browser controller supports two players", () => {
    const controller = createGameController(
        {
            playerCount: 2,
            opponents: ["aries"]
        },
        {
            game: () => 0.99,
            bots: () => 0.5
        }
    );

    controller.start();
    controller.cut(1);
    controller.deal();

    const observation = controller.getObservation();

    assert.equal(observation.players.length, 2);
    assert.equal(observation.hand.length, 10);

    assert.ok(
        observation.players.every(
            player => player.handSize === 10
        )
    );
});

test("Browser controller supports four players", () => {
    const controller = createGameController(
        {
            playerCount: 4,
            opponents: ["aries", "taurus", "gemini"]
        },
        {
            game: () => 0.99,
            bots: () => 0.5
        }
    );

    controller.start();
    controller.cut(1);
    controller.deal();

    const observation = controller.getObservation();

    assert.equal(observation.players.length, 4);

    const activePlayers = observation.players.filter(
        player => player.isActive
    );

    assert.equal(activePlayers.length, 3);

    assert.ok(
        activePlayers.every(player => player.handSize === 7)
    );

    const dealer = observation.players.find(
        player => player.playerId === observation.dealerId
    );

    assert.equal(dealer.isActive, false);
    assert.equal(dealer.handSize, 0);
});
test("New browser game has independent state", () => {
    const first = createController();

    first.start();
    first.cut(1);
    first.deal();

    const second = createController();

    const observation = second.getObservation();

    assert.equal(observation.phase, GAME_PHASES.WAITING);
    assert.equal(observation.roundNumber, 0);
    assert.equal(observation.hand.length, 0);

    assert.ok(
        observation.players.every(
            player => player.totalPoints === 0 &&
                player.handSize === 0
        )
    );

    assert.equal(first.getObservation().hand.length, 7);
});
test("Browser controller accepts custom rules", () => {
    const controller = createGameController({
        playerCount: 3,
        opponents: ["virgo", "leo"],
        rules: {
            allowAceMarriage: false,
            enableDrums: true,
            allowBidBluff: true
        }
    });

    const observation = controller.getObservation();

    assert.equal(observation.rules.allowAceMarriage, false);
    assert.equal(observation.rules.enableDrums, true);
    assert.equal(observation.rules.allowBidBluff, true);

    assert.equal(controller.getBotId(1), "virgo");
    assert.equal(controller.getBotId(2), "leo");
});

test("Browser controller rejects duplicate opponents", () => {
    assert.throws(() => createGameController({
        playerCount: 3,
        opponents: ["leo", "leo"]
    }));
});

test("Browser controller rejects unknown opponent", () => {
    assert.throws(() => createGameController({
        playerCount: 2,
        opponents: ["unknown"]
    }));
});

test("Browser controller supports three distinct opponents", () => {
    const controller = createGameController({
        playerCount: 4,
        opponents: [
            "ophiuchus",
            "libra",
            "scorpio"
        ]
    });

    assert.equal(controller.getBotId(0), undefined);
    assert.equal(controller.getBotId(1), "ophiuchus");
    assert.equal(controller.getBotId(2), "libra");
    assert.equal(controller.getBotId(3), "scorpio");
});

test("Browser controller keeps independent game rules", () => {
    const rules = {
        allowAceMarriage: false
    };

    const controller = createGameController({
        playerCount: 2,
        opponents: ["aries"],
        rules
    });

    rules.allowAceMarriage = true;

    assert.equal(
        controller.getObservation().rules.allowAceMarriage,
        false
    );
});

function createReviewController(playerCount = 3) {
    return createGameController(
        { playerCount, opponents: ["aries", "taurus", "gemini"].slice(0, playerCount - 1), rules: { allowRedeal: false } },
        { game: () => 0.99, bots: () => 0.5 }
    );
}

test("Hand review starts after dealing", () => {
    const controller = createReviewController();

    controller.start();
    controller.cut(1);

    assert.equal(controller.getObservation().handReviewPlayerId, null);

    controller.deal();

    assert.equal(controller.getObservation().handReviewPlayerId, 0);
});

test("Hand review moves to the next player", () => {
    const controller = createReviewController();

    controller.start();
    controller.cut(1);
    controller.deal();

    controller.reviewHand(false);

    assert.equal(controller.getObservation().handReviewPlayerId, 1);
    assert.throws(() => controller.reviewHand(false));
});

test("Bidding starts after all hand reviews", () => {
    const controller = createReviewController();

    controller.start();
    controller.cut(1);
    controller.deal();

    controller.reviewHand(false);
    controller.reviewBot();

    assert.equal(controller.getObservation().phase, GAME_PHASES.DEALING);

    controller.reviewBot();

    assert.equal(controller.getObservation().phase, GAME_PHASES.BIDDING);
    assert.equal(controller.getObservation().handReviewPlayerId, null);
    assert.equal(controller.getObservation().bidding.currentBid, 100);
});

test("Inactive dealer does not review a hand", () => {
    const controller = createReviewController(4);

    controller.start();
    controller.cut(1);
    controller.deal();

    controller.reviewHand(false);
    controller.reviewBot();
    controller.reviewBot();

    assert.equal(controller.getObservation().phase, GAME_PHASES.BIDDING);
    assert.equal(controller.getObservation().handReviewPlayerId, null);
});

test("Hand review rejects a disabled redeal", () => {
    const controller = createReviewController();

    controller.start();
    controller.cut(1);
    controller.deal();

    assert.throws(() => controller.reviewHand(true));
    assert.equal(controller.getObservation().handReviewPlayerId, 0);
});
function raisingStrategy(observation, profile, stage) {
    if (stage !== "turn")
        return { kind: "skip" };

    return { kind: "raiseBid", amount: observation.actions.nextBid };
}

function createBiddingController(strategy = raisingStrategy, overrides = {}) {
    const controller = createGameController(
        { playerCount: 3, opponents: ["aries", "taurus"], rules: { allowRedeal: false, allowBidBluff: true, ...overrides } },
        { game: () => 0.99, bots: () => 0.5 },
        strategy
    );

    controller.start();
    controller.cut(1);
    controller.deal();

    controller.reviewHand(false);
    controller.reviewBot();
    controller.reviewBot();

    return controller;
}

test("Computer raises the bid through the browser controller", () => {
    const controller = createBiddingController();

    controller.bidBot();

    assert.equal(controller.getObservation().bidding.currentBid, 105);
    assert.equal(controller.getObservation().bidding.highestBidderId, 1);
});

test("A pending challenge blocks the next bidding action", () => {
    const controller = createBiddingController();

    controller.bidBot();

    assert.equal(controller.getObservation().challengePlayerId, 0);
    assert.throws(() => controller.bidBot());
});

test("Human can decline a challenge", () => {
    const controller = createBiddingController();

    controller.bidBot();
    controller.challenge(false);

    assert.equal(controller.getObservation().challengePlayerId, 2);
    assert.throws(() => controller.challenge(false));

    controller.challengeBot();

    assert.equal(controller.getObservation().challengePlayerId, null);
});

test("A justified bid survives a challenge", () => {
    const controller = createBiddingController();

    controller.bidBot();
    controller.challenge(true);

    const observation = controller.getObservation();

    assert.equal(observation.phase, GAME_PHASES.BIDDING);
    assert.equal(observation.lastChallenge.confirmed, false);
    assert.equal(observation.lastChallenge.amount, 105);
    assert.equal(observation.challengePlayerId, null);
});

test("A new bid opens another challenge window", () => {
    const controller = createBiddingController();

    controller.bidBot();
    controller.challenge(false);
    controller.challengeBot();

    controller.bidBot();

    assert.equal(controller.getObservation().bidding.currentBid, 110);
    assert.equal(controller.getObservation().challengePlayerId, 0);
});

test("Human can pass after challenges are resolved", () => {
    const controller = createBiddingController();

    controller.bidBot();
    controller.challenge(false);
    controller.challengeBot();

    controller.bidBot();
    controller.challenge(true);

    controller.pass();

    assert.ok(controller.getObservation().bidding.passedPlayerIds.includes(0));
});

test("Bidding does not open challenges when bluffing is disabled", () => {
    const controller = createBiddingController(raisingStrategy, { allowBidBluff: false });

    controller.bidBot();

    assert.equal(controller.getObservation().challengePlayerId, null);
    assert.throws(() => controller.challenge(true));
});

test("Bidding automatically finishes after all opponents pass", () => {
    const strategy = (observation, profile, stage) => stage === "turn" ? { kind: "passBid" } : { kind: "skip" };

    const controller = createBiddingController(strategy);

    controller.bidBot();
    controller.bidBot();

    assert.equal(controller.getObservation().phase, GAME_PHASES.EXCHANGING);
    assert.equal(controller.getObservation().currentPlayerId, 0);
});