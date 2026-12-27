import test from "node:test";
import assert from "node:assert/strict";

import { GAME_PHASES, SUITS, RANKS, MARRIAGE_ACE_POINTS, getCardId, getCardsPoints, getMarriagePoints } from "thousand-game";
import { createDeck } from "../src/engine/deck.ts";

import { createGameController } from "../src/web/game/controller.ts";
import { createGameEventDelivery, getHistoryNotices, isAlert, isPersonalNotice } from "../src/web/game/events.ts";
import { canReviewTakenTalon, captureCardExchange, captureTalonTransfer } from "../src/web/animations/transfer-motion.ts";
import { getContractFill, getRoundPointChanges, interpolateScore } from "../src/web/animations/score-motion.ts";

import { getAutomaticAction, getAutomaticDelay, getAutomaticPlayerId, runAutomaticAction } from "../src/web/game/automation.ts";
import { CARD_PLAY_UNITS, DEAL_INTERVAL_UNITS, MARRIAGE_ANIMATION_UNITS, TRUMP_ANIMATION_UNITS, getAnimationDuration, getDealDuration, getTalonTransferDuration, getTrickAnimationUnits, scaleDuration } from "../src/web/timing.ts";

import { getBarrelStatus, getGameStatistics, getPenaltyReset, getPenaltyScoreStages, getRoundScoreStages, getScoreCounterChanges } from "../src/web/game/results-model.ts";
import { DEFAULT_PLAYER_COUNT, TABLE_DISTRIBUTION } from "../src/web/game/types.ts";
import { getHandInteraction, getTableDecision, getTablePlayers } from "../src/web/game/table-model.ts";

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

    const deliver = createGameEventDelivery(controller.sessionId, controller.getEventCursor());
    const { batch } = controller.start();

    const observation = controller.getObservation();

    assert.equal(observation.phase, GAME_PHASES.CUTTING);
    assert.equal(observation.roundNumber, 1);
    assert.equal(observation.currentPlayerId, 0);
    assert.deepEqual(batch.events, [
        { kind: "dealAttemptStarted", previousDealAttempt: 0, dealAttempt: observation.dealAttempt },
        { kind: "deckShuffled", dealerId: observation.dealerId, count: 24 }
    ]);
    const delivered = [];
    deliver(batch, item => delivered.push(item));
    controller.getObservation();
    deliver(batch, item => delivered.push(item));
    assert.deepEqual(delivered, [batch]);
});

test("Browser controller cuts and deals cards", () => {
    const controller = createController();

    controller.start();

    const result = controller.cut(1);

    assert.equal(result.outcome, 0);
    const cut = controller.getObservation();
    assert.equal(cut.lastCut.outcome, 0);
    assert.deepEqual(cut.cutting.revealedCard, result.revealedCard);
    assert.equal(getAutomaticDelay("deal", cut, "fast"), 1900);
    assert.deepEqual(result.batch.events, [{ kind: "deckCut", playerId: 0, count: 24, cutCount: 1, outcome: 0, revealedCard: result.revealedCard }]);
    result.batch.events[0].revealedCard.rank = RANKS.JACK;
    assert.deepEqual(result.revealedCard, cut.cutting.revealedCard);
    assert.deepEqual(controller.getObservation(), cut);

    controller.deal();

    const observation = controller.getObservation();

    assert.equal(observation.phase, GAME_PHASES.DEALING);
    assert.equal(observation.lastCut, null);
    assert.equal(observation.hand.length, 7);
    assert.ok(
        observation.players.every(player => player.handSize === 7)
    );
});

test("Browser controller preserves the dealer change independently of the reset cut counters", () => {
    const controller = createController();
    controller.start();
    const previous = controller.getObservation();

    // With an identity shuffle, consecutive jacks are six cards apart.
    // При перемешивании без перестановок валеты идут через шесть карт.
    for (const count of [5, 6])
    {
        const { batch } = controller.cut(count);
        assert.deepEqual(batch.events.map(event => event.kind), ["deckCut", "deckShuffled"]);
        assert.equal(batch.dealAttempt, previous.dealAttempt);
    }
    const { batch } = controller.cut(6);

    const observation = controller.getObservation();
    assert.equal(observation.roundNumber, previous.roundNumber);
    assert.equal(observation.dealAttempt, previous.dealAttempt + 1);
    assert.equal(observation.cutting.jackCount, 0);
    assert.equal(observation.cutting.nineCount, 0);
    assert.equal(observation.dealerId, 0);
    assert.equal(observation.currentPlayerId, 1);
    assert.deepEqual(observation.lastCut, { outcome: 2, dealerChange: { jackCount: 3, nineCount: 0, penalty: { playerId: 2, points: 100 } } });
    assert.equal(getAutomaticDelay("cut", observation, "fast"), 3350);
    assert.deepEqual(batch.events, [
        { kind: "deckCut", playerId: 0, count: 24, cutCount: 6, outcome: 2, revealedCard: observation.cutting.revealedCard, dealerChange: { ...observation.lastCut.dealerChange, dealerId: 0 } },
        { kind: "dealAttemptStarted", previousDealAttempt: previous.dealAttempt, dealAttempt: observation.dealAttempt },
        { kind: "deckShuffled", dealerId: 0, count: 24 }
    ]);

    assert.deepEqual(batch.notices, [{ kind: "jacks", playerId: 2, value: 100, roundNumber: previous.roundNumber, dealAttempt: previous.dealAttempt }]);
    assert.deepEqual(observation.notices.map(item => item.kind), ["attempt", "cutRetry", "cutRetry", "dealerChange", "jacks", "attempt"]);
    assert.deepEqual(observation.notices.filter(isAlert), batch.notices);
    observation.notices.at(-2).value = 999;
    batch.notices[0].value = 888;
    assert.equal(controller.getObservation().notices.at(-2).value, 100);
    observation.lastCut.dealerChange.penalty.points = 999;
    batch.events[0].dealerChange.penalty.points = 888;
    assert.equal(controller.getObservation().lastCut.dealerChange.penalty.points, 100);
});

test("A human cut projects the actual split at 1, 12 and 23 cards", () => {
    for (const [cutCount, rank] of [[1, RANKS.ACE], [12, RANKS.NINE], [23, RANKS.JACK]])
    {
        const controller = createController();
        controller.start();
        const { batch, revealedCard, outcome } = controller.cut(cutCount);
        assert.equal(revealedCard.rank, rank);
        assert.deepEqual(batch.events[0], { kind: "deckCut", playerId: 0, count: 24, cutCount, outcome, revealedCard });
    }
});

test("Automation publishes the bot's chosen cut", () => {
    const controller = createGameController({ playerCount: 4, opponents: ["aries", "taurus", "gemini"] }, { game: () => 0, bots: () => .5 }, () => ({ kind: "cut", count: 12 }));
    controller.start();
    const before = controller.getObservation();
    assert.equal(before.currentPlayerId, 1);
    const { batch } = runAutomaticAction(controller, "cut");
    const event = batch.events[0];
    assert.equal(event.kind, "deckCut");
    assert.equal(event.playerId, before.currentPlayerId);
    assert.equal(event.cutCount, 12);
});

test("Rejected cuts preserve the observation and event cursor", () => {
    const controller = createController();
    controller.start();
    const before = controller.getObservation();
    const sequence = controller.getEventCursor();
    for (const count of [0, 24, 1.5, NaN])
        assert.throws(() => controller.cut(count));

    assert.deepEqual(controller.getObservation(), before);
    assert.equal(controller.getEventCursor(), sequence);
});

test("Three nines rotate the dealer and shuffle with penalties disabled", () => {
    const controller = createGameController({ playerCount: 3, opponents: ["aries", "taurus"], rules: { enablePenalties: false } }, { game: () => .99 });
    controller.start();
    const before = controller.getObservation();
    for (let attempt = 1; attempt < 3; attempt++)
    {
        const { observation, batch } = controller.cut(6);
        assert.equal(observation.cutting.nineCount, attempt);
        assert.equal(batch.dealAttempt, before.dealAttempt);
        assert.deepEqual(batch.events.map(event => event.kind), ["deckCut", "deckShuffled"]);
    }

    const { observation, batch } = controller.cut(6);
    assert.equal(observation.dealerId, 0);
    assert.deepEqual(batch.events[0].dealerChange, { dealerId: 0, jackCount: 0, nineCount: 3, penalty: null });
    assert.deepEqual(batch.events.map(event => event.kind), ["deckCut", "dealAttemptStarted", "deckShuffled"]);
    assert.deepEqual(observation.players.map(player => player.totalPoints), before.players.map(player => player.totalPoints));
});

test("Browser controller rejects repeated dealing", () => {
    const controller = createController();

    controller.start();
    controller.cut(1);
    controller.deal();

    const before = controller.getObservation();
    const cursor = controller.getEventCursor();
    assert.throws(() => controller.deal());
    assert.deepEqual(controller.getObservation(), before);
    assert.equal(controller.getEventCursor(), cursor);
});

for (const playerCount of [2, 3, 4]) {
    test(`A deal for ${playerCount} players publishes only counts in engine order`, () => {
        const opponents = ["aries", "taurus", "gemini"].slice(0, playerCount - 1);
        const samples = [1.5 / playerCount];
        const controller = createGameController({ playerCount, opponents }, { game: () => samples.shift() ?? .99, bots: () => .5 }, () => ({ kind: "cut", count: 1 }));
        controller.start();
        if (playerCount === 2)
            controller.cut(1);
        else
            runAutomaticAction(controller, "cut");

        const cursor = controller.getEventCursor();
        const { observation, batch } = runAutomaticAction(controller, "deal");
        const active = playerCount === 4 ? [0, 2, 3] : playerCount === 3 ? [0, 1, 2] : [0, 1];
        const perHand = playerCount === 2 ? 10 : 7;
        const talonCounts = playerCount === 2 ? [2, 2] : [3, 0];
        assert.deepEqual(batch.events, [{
            kind: "cardsDealt",
            dealerId: 1,
            cardCount: 24,
            recipients: active.map(playerId => ({ playerId, count: perHand })),
            talonCounts
        }]);
        assert.equal(batch.sequence, cursor + 1);
        assert.equal(observation.deckCount, 0);
        assert.deepEqual(observation.visibleTalon, []);
        assert.deepEqual(observation.talonCounts, talonCounts);
        if (playerCount === 4)
            assert.equal(observation.players.find(player => player.playerId === 1).handSize, 0);

        const deck = createDeck();
        const afterCut = [...deck.slice(1), deck[0]];
        const expected = Array.from({ length: perHand }, (_, index) => afterCut[index * active.length]);
        assert.deepEqual(observation.hand, expected);

        const deliver = createGameEventDelivery(controller.sessionId, cursor);
        const delivered = [];
        deliver(batch, item => delivered.push(item));
        controller.getObservation();
        deliver(batch, item => delivered.push(item));
        assert.deepEqual(delivered, [batch]);
        batch.events[0].recipients[0].count = 0;
        batch.events[0].talonCounts[0] = 0;
        assert.deepEqual(controller.getObservation(), observation);

        controller.reviewHand(false);
        const next = controller.getObservation();
        assert.equal(getAutomaticAction(next), "handReview");
        assert.equal(getAutomaticDelay("handReview", next), 450);
        assert.equal(controller.getEventCursor(), cursor + 1);
    });
}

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
            enableBananas: true,
            allowBidBluff: true
        }
    });

    const observation = controller.getObservation();

    assert.equal(observation.rules.allowAceMarriage, false);
    assert.equal(observation.rules.enableBananas, true);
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
    assert.deepEqual(controller.getObservation().confirmedBids, {});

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

    const observation = controller.getObservation();
    assert.equal(observation.phase, GAME_PHASES.BIDDING);
    assert.equal(observation.handReviewPlayerId, null);
    const players = getTablePlayers(observation, controller.getBotId);
    assert.equal(players.find(player => player.isDealer).bid, null);
    assert.equal(players.filter(player => player.bid !== null).length, 3);
    assert.deepEqual(observation.confirmedBids, { [observation.bidding.highestBidderId]: 100 });
});

test("Hand review rejects a disabled redeal", () => {
    const controller = createReviewController();

    controller.start();
    controller.cut(1);
    controller.deal();

    assert.throws(() => controller.reviewHand(true));
    assert.equal(controller.getObservation().handReviewPlayerId, 0);
});
test("Controller rejects malformed review decisions while invitations are open", () => {
    const review = createReviewController();
    review.start();
    review.cut(1);
    review.deal();

    const bidding = createChallengeController();

    const playing = createPlayingController();
    for (const [controller, command, invitation] of [[review, "reviewHand", "handReviewPlayerId"], [bidding, "challenge", "challengePlayerId"], [playing, "reviewResignation", "resignationPlayerId"]]) {
        const before = controller.getObservation();
        assert.equal(before[invitation], controller.humanPlayerId);
        for (const invalid of ["false", 1, null, undefined]) {
            assert.throws(() => controller[command](invalid), TypeError);
            assert.deepEqual(controller.getObservation(), before);
        }
    }
});

function raisingStrategy(observation, profile, stage) {
    if (stage !== "turn")
        return { kind: "skip" };

    return { kind: "raiseBid", amount: observation.actions.nextBid };
}

function createBiddingController(strategy = raisingStrategy, overrides = {}, game = () => 0.99) {
    const controller = createGameController(
        { playerCount: 3, opponents: ["aries", "taurus"], rules: { allowRedeal: false, allowBidBluff: true, ...overrides } },
        { game, bots: () => 0.5 },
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

function createChallengeController(overrides = {}) {
    const samples = [0.99];
    const controller = createBiddingController(raisingStrategy, overrides, () => samples.shift() ?? 0.39);
    controller.bidBot();
    controller.bidBot();
    controller.raise(115);
    controller.bidBot();
    assert.equal(controller.getObservation().challengePlayerId, null);
    runAutomaticAction(controller, "bid");
    assert.equal(controller.getObservation().bidding.currentBid, 125);
    return controller;
}

test("Computer raises the bid through the browser controller", () => {
    const controller = createBiddingController();

    controller.bidBot();

    assert.equal(controller.getObservation().bidding.currentBid, 105);
    assert.equal(controller.getObservation().bidding.highestBidderId, 1);
});

test("The bid leader follows accepted bids independently of the turn and disappears after bidding", () => {
    const strategy = (observation, profile, stage) => stage === "turn" && observation.bidding.currentBid >= 110
        ? { kind: "passBid" }
        : raisingStrategy(observation, profile, stage);
    const controller = createBiddingController(strategy);
    const tablePlayers = () => getTablePlayers(controller.getObservation(), controller.getBotId);
    const leaders = () => tablePlayers().filter(player => player.isHighestBidder);

    assert.equal(controller.getObservation().bidding.currentBid, 100);
    assert.deepEqual(tablePlayers().map(player => player.bid?.amount), [100, null, null]);
    assert.deepEqual(leaders().map(player => player.playerId), [0]);
    assert.equal(leaders()[0].isCurrent, false);

    controller.bidBot();
    const before = controller.getObservation();
    const cursor = controller.getEventCursor();
    assert.equal(before.challengePlayerId, null);
    assert.deepEqual(before.confirmedBids, { 0: 100, 1: 105 });
    controller.getObservation().confirmedBids[0] = 999;
    assert.deepEqual(leaders().map(player => player.playerId), [1]);
    assert.throws(() => controller.raise(999));
    assert.deepEqual(controller.getObservation(), before);
    assert.equal(controller.getEventCursor(), cursor);
    assert.throws(() => controller.challenge(true));
    assert.deepEqual(leaders().map(player => player.playerId), [1]);
    assert.deepEqual(controller.getObservation().confirmedBids, before.confirmedBids);

    controller.bidBot();
    assert.deepEqual(tablePlayers().map(player => player.bid?.amount), [100, 105, 110]);
    assert.deepEqual(leaders().map(player => player.playerId), [2]);
    assert.equal(leaders()[0].isDealer, true);
    controller.pass();
    assert.equal(tablePlayers()[0].hasPassed, true);
    assert.equal(tablePlayers()[0].bid.amount, 100);
    assert.deepEqual(leaders().map(player => player.playerId), [2]);
    controller.bidBot();
    assert.equal(controller.getObservation().phase, GAME_PHASES.EXCHANGING);
    assert.deepEqual(controller.getObservation().confirmedBids, {});
    assert.ok(tablePlayers().every(player => player.bid === null));
    assert.deepEqual(leaders(), []);
});

test("A pending challenge blocks the next bidding action", () => {
    const controller = createChallengeController();

    assert.equal(controller.getObservation().challengePlayerId, 0);
    assert.throws(() => controller.pass());
});

test("Human can decline a challenge", () => {
    const controller = createChallengeController();
    const sequence = controller.getEventCursor();
    assert.equal(controller.challenge(false), undefined);

    assert.equal(controller.getObservation().challengePlayerId, 1);
    assert.throws(() => controller.challenge(false));

    assert.equal(controller.challengeBot(), undefined);

    assert.equal(controller.getObservation().challengePlayerId, null);
    assert.equal(controller.getEventCursor(), sequence);
});

test("A justified bid survives a challenge", () => {
    const controller = createChallengeController();
    const cursor = controller.getEventCursor();
    const before = controller.getObservation();
    const { batch, observation } = controller.challenge(true);
    assert.equal(batch.sequence, cursor + 1);
    assert.equal(batch.dealAttempt, before.dealAttempt);
    assert.deepEqual(batch.events, [{ kind: "bidChallenged", bidderId: 2, challengerId: 0, amount: 125, confirmed: false }]);
    assert.deepEqual(observation.players, before.players);
    const delivered = [];
    const deliver = createGameEventDelivery(controller.sessionId, cursor);
    deliver(batch, item => delivered.push(item));
    deliver(batch, item => delivered.push(item));
    assert.deepEqual(delivered, [batch]);

    assert.equal(observation.phase, GAME_PHASES.BIDDING);
    assert.deepEqual(observation.confirmedBids, before.confirmedBids);
    assert.equal(observation.lastChallenge.confirmed, false);
    assert.equal(observation.lastChallenge.amount, 125);
    assert.equal(observation.challengePlayerId, null);
});

for (const computer of [false, true]) {
    test(`A confirmed bluff publishes a shuffle after a ${computer ? "computer" : "human"} challenge`, () => {
        const strategy = (observation, profile, stage) => stage === "challenge" && computer && observation.bidding.currentBid === 125
            ? { kind: "challengeBid" }
            : raisingStrategy(observation, profile, stage);
        const controller = createBiddingController(strategy);
        for (let amount = 105; amount <= 125; amount += 5)
        {
            const beforeBid = controller.getObservation();
            if (beforeBid.currentPlayerId === 0)
                controller.raise(amount);
            else
                controller.bidBot();
            assert.equal(controller.getObservation().confirmedBids[beforeBid.currentPlayerId], amount);

            if (amount < 125)
                assert.equal(controller.getObservation().challengePlayerId, null);
        }

        const before = controller.getObservation();
        assert.equal(before.challengePlayerId, 0);
        if (computer)
            controller.challenge(false);

        const challengerId = controller.getObservation().challengePlayerId;
        const { batch, observation } = computer ? runAutomaticAction(controller, "challenge") : controller.challenge(true);
        assert.deepEqual(observation.notices.filter(isAlert), [{ kind: "bluff", playerId: before.bidding.highestBidderId, value: 100, roundNumber: before.roundNumber, dealAttempt: before.dealAttempt }]);
        assert.equal(observation.lastChallenge.confirmed, true);
        assert.deepEqual(observation.confirmedBids, {});
        assert.deepEqual(batch.events, [
            { kind: "bidChallenged", bidderId: before.bidding.highestBidderId, challengerId, amount: 125, confirmed: true },
            { kind: "dealAttemptStarted", previousDealAttempt: before.dealAttempt, dealAttempt: observation.dealAttempt },
            { kind: "deckShuffled", dealerId: observation.dealerId, count: 24 }
        ]);
    });
}

test("A new bid opens another challenge window", () => {
    const controller = createChallengeController();
    controller.challenge(false);
    controller.challengeBot();

    controller.raise(130);
    controller.challengeBot();
    controller.challengeBot();
    controller.bidBot();

    assert.equal(controller.getObservation().bidding.currentBid, 135);
    assert.equal(controller.getObservation().challengePlayerId, 0);
});

test("Human can pass after challenges are resolved", () => {
    const controller = createChallengeController();
    controller.challenge(false);
    controller.challengeBot();

    controller.pass();

    assert.ok(controller.getObservation().bidding.passedPlayerIds.includes(0));
});

test("Bidding does not open challenges when bluffing is disabled", () => {
    for (const overrides of [{ allowBidBluff: false }, { enablePenalties: false }]) {
        const controller = createChallengeController(overrides);
        const before = controller.getObservation();
        const cursor = controller.getEventCursor();
        assert.equal(before.challengePlayerId, null);
        assert.throws(() => controller.challenge(true));
        assert.deepEqual(controller.getObservation(), before);
        assert.equal(controller.getEventCursor(), cursor);
    }
});

test("Bidding automatically finishes after all opponents pass", () => {
    const strategy = (observation, profile, stage) => stage === "turn" ? { kind: "passBid" } : { kind: "skip" };

    const controller = createBiddingController(strategy);

    controller.bidBot();
    controller.bidBot();

    assert.equal(controller.getObservation().phase, GAME_PHASES.EXCHANGING);
    assert.equal(controller.getObservation().currentPlayerId, 0);
});

// ##############
// Exchange and contract test strategy.
// Тестовая стратегия обмена и заказа.
// ##############

function exchangeStrategy(observation, profile, stage) {
    if (stage !== "turn")
        return { kind: "skip" };

    switch (observation.phase) {
        case GAME_PHASES.CUTTING:
            return { kind: "cut", count: 1 };

        case GAME_PHASES.BIDDING:
            return { kind: "passBid" };

        case GAME_PHASES.EXCHANGING:
            if (observation.actions.talonChoices.length > 0)
                return { kind: "takeTalon", index: observation.actions.talonChoices[0] };

            return {
                kind: "exchangeCards",
                transfers: observation.actions.exchangeRecipients.map((recipientId, index) => ({ recipientId, card: observation.hand[index] }))
            };

        case GAME_PHASES.CONTRACT:
            return { kind: "declareContract", amount: observation.actions.minContract };

        default:
            throw new Error("Unexpected test strategy phase.");
    }
}

function createExchangeController(playerCount = 3, strategy = exchangeStrategy, rules = {}, random = () => 0.99) {
    const controller = createGameController(
        { playerCount, opponents: ["aries", "taurus", "gemini"].slice(0, playerCount - 1), rules: { allowRedeal: false, allowBidBluff: false, ...rules } },
        { game: random, bots: () => 0.5 },
        strategy
    );

    controller.start();

    if (controller.getObservation().currentPlayerId === controller.humanPlayerId)
        controller.cut(1);
    else
        controller.cutBot();

    controller.deal();

    while (controller.getObservation().handReviewPlayerId !== null) {
        if (controller.getObservation().handReviewPlayerId === controller.humanPlayerId)
            controller.reviewHand(false);
        else
            controller.reviewBot();
    }

    while (controller.getObservation().phase === GAME_PHASES.BIDDING) {
        if (controller.getObservation().currentPlayerId === controller.humanPlayerId)
            controller.pass();
        else
            controller.bidBot();
    }

    return controller;
}

function completeExchange(controller, index = 0) {
    controller.take(index);

    const observation = controller.getObservation();
    const transfers = observation.actions.exchangeRecipients.map((recipientId, index) => ({ recipientId, card: observation.hand[index] }));

    controller.exchange(transfers);
}

// ##############
// Browser exchange tests.
// Проверка браузерного обмена.
// ##############

for (const playerCount of [2, 3, 4]) {
    test(`Browser exchange supports ${playerCount} players`, () => {
        const controller = createExchangeController(playerCount);

        const cursor = controller.getEventCursor();
        const deliver = createGameEventDelivery(controller.sessionId, cursor);
        const { batch: takeBatch, observation: before } = controller.take(0);
        assert.deepEqual(takeBatch.events, [{ kind: "talonTaken", playerId: 0, talonIndex: 0, count: playerCount === 2 ? 2 : 3 }]);
        assert.deepEqual(before.talonCounts, [0, playerCount === 2 ? 2 : 0]);

        assert.equal(before.hand.length, playerCount === 2 ? 12 : 10);
        assert.equal(before.actions.exchangeRecipients.length, playerCount === 2 ? 1 : 2);

        const transfers = before.actions.exchangeRecipients.map((recipientId, index) => ({ recipientId, card: before.hand[index] })).reverse();
        const { batch, observation: after } = controller.exchange(transfers);
        const recipients = before.players.filter(player => player.isActive && player.playerId !== 0).map(player => ({ playerId: player.playerId, count: 1 }));
        assert.deepEqual(batch.events, [{ kind: "cardsExchanged", playerId: 0, recipients }]);
        const origins = new Map(transfers.map(({ card }, index) => [`.player-hand .hand-slot[data-card-id="${getCardId(card)}"]`, { left: index * 10 }]));
        const table = { querySelector: selector => origins.has(selector) ? { querySelector: () => ({ getBoundingClientRect: () => origins.get(selector) }) } : null };
        const transfer = captureCardExchange(table, batch.events[0], "exchange", before, after, transfers);
        assert.deepEqual(transfer.arrivals.map(({ playerId, from }) => [playerId, from.left]), recipients.map(({ playerId }) => [playerId, transfers.findIndex(item => item.recipientId === playerId) * 10]));
        assert.equal(batch.sequence, cursor + 2);
        assert.equal(batch.dealAttempt, takeBatch.dealAttempt);
        const delivered = [];
        for (const packet of [takeBatch, takeBatch, batch, batch])
            deliver(packet, item => delivered.push(item));
        assert.deepEqual(delivered, [takeBatch, batch]);
        batch.events[0].recipients[0].count = 9;
        assert.deepEqual(controller.getObservation(), after);

        assert.equal(after.phase, GAME_PHASES.CONTRACT);
        assert.equal(after.hand.length, playerCount === 2 ? 11 : 8);
        assert.ok(after.players.filter(player => player.isActive).every(player => player.handSize === after.hand.length));
    });
}

test("Human can select the second talon", () => {
    const controller = createExchangeController(2);

    const { batch, observation } = controller.take(1);

    assert.equal(observation.selectedTalonIndex, 1);
    assert.deepEqual(observation.talonCounts, [2, 0]);
    assert.equal(observation.visibleTalon.length, 2);
    assert.deepEqual(batch.events, [{ kind: "talonTaken", playerId: 0, talonIndex: 1, count: 2 }]);
    assert.equal(canReviewTakenTalon(batch.events[0], observation), false);
});

test("A missing choice cannot silently take the first of two talons", () => {
    const controller = createExchangeController(2);
    const before = controller.getObservation();
    const cursor = controller.getEventCursor();
    assert.deepEqual(before.actions.talonChoices, [0, 1]);
    assert.throws(() => controller.take(), /talon/i);
    assert.deepEqual(controller.getObservation(), before);
    assert.equal(controller.getEventCursor(), cursor);
    controller.take(1);
    assert.equal(controller.getObservation().selectedTalonIndex, 1);
});

test("Browser controller rejects repeated talon selection", () => {
    const controller = createExchangeController();

    controller.take(0);

    const before = controller.getObservation();

    assert.throws(() => controller.take(0));
    assert.deepEqual(controller.getObservation(), before);
});

test("Browser exchange rejects duplicate cards", () => {
    const controller = createExchangeController();

    controller.take(0);

    const before = controller.getObservation();
    const cursor = controller.getEventCursor();
    const transfers = before.actions.exchangeRecipients.map(recipientId => ({ recipientId, card: before.hand[0] }));

    assert.throws(() => controller.exchange(transfers));
    assert.deepEqual(controller.getObservation(), before);
    assert.equal(controller.getEventCursor(), cursor);
});

test("Browser exchange rejects incomplete transfers", () => {
    const controller = createExchangeController();

    controller.take(0);

    const before = controller.getObservation();

    assert.throws(() => controller.exchange([]));
    assert.deepEqual(controller.getObservation(), before);
});

test("Browser controller rejects a disabled talon redeal", () => {
    const controller = createExchangeController();

    controller.take(0);

    const before = controller.getObservation();

    assert.throws(() => controller.redealTalon());
    assert.deepEqual(controller.getObservation(), before);
});

for (const alwaysRevealTalon of [false, true]) {
    test(`Computer exchanges after taking the second talon with alwaysRevealTalon=${alwaysRevealTalon}`, () => {
        const samples = [0];
        const strategy = (observation, profile, stage) => observation.actions.talonChoices.includes(1) && stage === "turn"
            ? { kind: "takeTalon", index: 1 }
            : exchangeStrategy(observation, profile, stage);
        const controller = createExchangeController(2, strategy, { alwaysRevealTalon }, () => samples.shift() ?? .99);

        const before = controller.getObservation();
        const { batch, observation } = controller.exchangeBot();
        assert.equal(observation.bidding.hasRaised, false);
        assert.equal(observation.currentPlayerId, 1);
        assert.equal(observation.visibleTalon.length, alwaysRevealTalon ? 2 : 0);
        assert.deepEqual(observation.talonCounts, [2, 0]);
        assert.equal(observation.hand.length, 10);
        assert.deepEqual(batch.events, [{ kind: "talonTaken", playerId: 1, talonIndex: 1, count: 2 }]);
        const table = { querySelectorAll: selector => {
            assert.equal(selector, '[data-talon-index="1"] .talon-cards .card-back');
            return [{ getBoundingClientRect: () => ({ left: 10 }) }, { getBoundingClientRect: () => ({ left: 30 }) }];
        } };
        assert.equal(canReviewTakenTalon(batch.events[0], observation), alwaysRevealTalon);
        assert.deepEqual(captureTalonTransfer(table, batch.events[0], "talon", before, observation), {
            kind: "talon", key: "talon", arrivals: [{ from: { left: 10 }, playerId: 1, backIndex: 10 }, { from: { left: 30 }, playerId: 1, backIndex: 11 }], review: alwaysRevealTalon
        });

        const after = controller.exchangeBot();
        assert.equal(after.observation.phase, GAME_PHASES.CONTRACT);
        assert.equal(after.observation.hand.length, 11);
        assert.equal(after.observation.talonCounts[0], 2);
        assert.equal(after.observation.hand.filter(card => !observation.hand.some(before => getCardId(before) === getCardId(card))).length, 1);
        assert.deepEqual(after.batch.events, [{ kind: "cardsExchanged", playerId: 1, recipients: [{ playerId: 0, count: 1 }] }]);
    });
}

test("A raised bid reveals the bot's talon, but exchange publishes counts for both recipients", () => {
    const strategy = (observation, profile, stage) => stage === "turn" && observation.phase === GAME_PHASES.BIDDING && !observation.bidding.hasRaised
        ? raisingStrategy(observation, profile, stage)
        : exchangeStrategy(observation, profile, stage);
    const controller = createBiddingController(strategy);
    for (let action = 0; action < 8 && controller.getObservation().phase === GAME_PHASES.BIDDING; action++) {
        const { challengePlayerId, currentPlayerId } = controller.getObservation();
        if (challengePlayerId === 0) controller.challenge(false);
        else if (challengePlayerId !== null) controller.challengeBot();
        else if (currentPlayerId === 0) controller.pass();
        else controller.bidBot();
    }

    assert.equal(controller.getObservation().phase, GAME_PHASES.EXCHANGING);
    const taken = controller.exchangeBot();
    assert.equal(taken.observation.rules.alwaysRevealTalon, false);
    assert.equal(taken.observation.visibleTalon.length, 3);
    assert.deepEqual(taken.batch.events, [{ kind: "talonTaken", playerId: 1, talonIndex: 0, count: 3 }]);
    const exchanged = controller.exchangeBot();
    assert.deepEqual(exchanged.batch.events, [{ kind: "cardsExchanged", playerId: 1, recipients: [{ playerId: 0, count: 1 }, { playerId: 2, count: 1 }] }]);
    const from = { left: 100 };
    const table = { querySelector: selector => selector === '.player-seat[data-player-id="1"] .hidden-hand' ? { getBoundingClientRect: () => from } : null };
    const received = exchanged.observation.hand.find(card => !taken.observation.hand.some(before => getCardId(before) === getCardId(card)));
    const transfer = captureCardExchange(table, exchanged.batch.events[0], "exchange", taken.observation, exchanged.observation);
    assert.deepEqual(transfer.arrivals, [{ from, playerId: 0, cardId: getCardId(received) }, { from, playerId: 2, backIndex: 7 }]);
});

// ##############
// Browser contract tests.
// Проверка окончательного заказа.
// ##############

test("Human declares a contract", () => {
    const controller = createExchangeController();

    completeExchange(controller);

    const before = controller.getObservation();

    controller.order(before.actions.minContract);

    const after = controller.getObservation();

    assert.equal(after.phase, GAME_PHASES.PLAYING);
    assert.equal(after.contract.playerId, 0);
    assert.equal(after.contract.amount, before.actions.minContract);
    assert.equal(after.bidding.currentBid, before.bidding.currentBid);
    assert.equal(after.resignationPlayerId, 0);
});

test("Contract cannot be lower than the winning bid", () => {
    const controller = createExchangeController();

    completeExchange(controller);

    const before = controller.getObservation();

    assert.throws(() => controller.order(before.actions.minContract - 5));
    assert.deepEqual(controller.getObservation(), before);
});

test("Contract cannot exceed the maximum allowed amount", () => {
    const controller = createExchangeController();

    completeExchange(controller);

    const before = controller.getObservation();

    assert.throws(() => controller.order(before.actions.maxContract + 5));
    assert.deepEqual(controller.getObservation(), before);
});

test("Human can decline resignation only once", () => {
    const controller = createExchangeController();

    completeExchange(controller);

    controller.order(controller.getObservation().actions.minContract);
    const preview = controller.getObservation().resignationBaseScores;
    assert.deepEqual(preview.map(score => score.baseDelta), [-100, 50, 50]);
    controller.reviewResignation(false);

    assert.equal(controller.getObservation().phase, GAME_PHASES.PLAYING);
    assert.equal(controller.getObservation().resignationPlayerId, null);
    assert.equal(controller.getObservation().resignationBaseScores, null);
    assert.throws(() => controller.reviewResignation(false));
    assert.throws(() => controller.reviewResignation(true));
});

test("Human resignation moves the game to scoring", () => {
    const controller = createExchangeController();

    completeExchange(controller);

    controller.order(controller.getObservation().actions.minContract);
    controller.reviewResignation(true);

    const observation = controller.getObservation();

    assert.equal(observation.phase, GAME_PHASES.SCORING);
    assert.equal(observation.contract.resigned, true);
    assert.equal(observation.resignationPlayerId, null);

    // (!) Scoring has not been applied yet.
    assert.ok(observation.players.every(player => player.totalPoints === 0));
});

test("Resignation is not available before contract declaration", () => {
    const controller = createExchangeController();

    completeExchange(controller);

    assert.throws(() => controller.reviewResignation(true));
    assert.equal(controller.getObservation().phase, GAME_PHASES.CONTRACT);
});

test("Computer declares a contract and declines resignation", () => {
    let first = true;

    const random = () => {
        if (first) {
            first = false;
            return 0;
        }

        return 0.99;
    };

    const controller = createExchangeController(2, exchangeStrategy, {}, random);

    controller.exchangeBot();
    controller.exchangeBot();
    controller.orderBot();

    assert.equal(controller.getObservation().phase, GAME_PHASES.PLAYING);
    assert.equal(controller.getObservation().resignationPlayerId, 1);
    assert.equal(controller.getObservation().resignationBaseScores, null);

    controller.reviewBotResignation();

    assert.equal(controller.getObservation().resignationPlayerId, null);
    assert.equal(controller.getObservation().contract.resigned, false);
    assert.throws(() => controller.reviewBotResignation());
});

test("Computer can resign its contract", () => {
    const strategy = (observation, profile, stage) => stage === "resignation" ? { kind: "resignContract" } : exchangeStrategy(observation, profile, stage);

    let first = true;

    const random = () => {
        if (first) {
            first = false;
            return 0;
        }

        return 0.99;
    };

    const controller = createExchangeController(2, strategy, {}, random);

    controller.exchangeBot();
    controller.exchangeBot();
    controller.orderBot();
    controller.reviewBotResignation();

    assert.equal(controller.getObservation().phase, GAME_PHASES.SCORING);
    assert.equal(controller.getObservation().contract.resigned, true);
});

// ##############
// Trick test strategy.
// Тестовая стратегия розыгрыша.
// ##############

function trickStrategy(observation, profile, stage) {
    if (stage === "turn" && observation.phase === GAME_PHASES.PLAYING)
        return { kind: "playCard", card: observation.actions.legalMoves[0], declareMarriage: false };

    return exchangeStrategy(observation, profile, stage);
}

function createPlayingController(playerCount = 3, rules = {}) {
    const controller = createExchangeController(playerCount, trickStrategy, rules);

    completeExchange(controller);

    controller.order(controller.getObservation().actions.minContract);

    return controller;
}

// ##############
// Browser trick tests.
// Проверка браузерного розыгрыша.
// ##############

test("Card play is blocked until resignation review", () => {
    const controller = createPlayingController();
    const before = controller.getObservation();

    assert.throws(() => controller.play(before.hand[0]));
    assert.deepEqual(controller.getObservation(), before);
});

test("Human card play updates the hand and trick", () => {
    const controller = createPlayingController();

    controller.reviewResignation(false);

    const before = controller.getObservation();
    const card = before.actions.legalMoves[0];

    controller.play(card);

    const after = controller.getObservation();

    assert.equal(after.hand.length, before.hand.length - 1);
    assert.equal(after.currentTrick.length, 1);
    assert.deepEqual(after.currentTrick[0].card, card);
    assert.equal(after.currentTrick[0].playerId, 0);
});

test("Human cannot play twice in the same trick", () => {
    const controller = createPlayingController();

    controller.reviewResignation(false);
    controller.play(controller.getObservation().actions.legalMoves[0]);

    const before = controller.getObservation();

    assert.throws(() => controller.play(before.hand[0]));
    assert.deepEqual(controller.getObservation(), before);
});

test("Completed trick is preserved until acknowledgement", () => {
    const controller = createPlayingController();

    controller.reviewResignation(false);
    controller.play(controller.getObservation().actions.legalMoves[0]);

    controller.playBot();
    controller.playBot();

    const observation = controller.getObservation();

    assert.equal(observation.currentTrick.length, 0);
    assert.equal(observation.lastTrick.cards.length, 3);
    assert.equal(observation.currentPlayerId, observation.lastTrick.winnerId);

    controller.continueTrick();

    assert.equal(controller.getObservation().lastTrick, null);
});

test("Pending completed trick blocks new moves", () => {
    const controller = createPlayingController();

    controller.reviewResignation(false);
    controller.play(controller.getObservation().actions.legalMoves[0]);
    controller.playBot();
    controller.playBot();

    const before = controller.getObservation();

    assert.throws(() => controller.play(before.hand[0]));
    assert.throws(() => controller.playBot());

    assert.deepEqual(controller.getObservation(), before);
});

test("Completed trick observation is an independent snapshot", () => {
    const controller = createPlayingController();

    controller.reviewResignation(false);
    controller.play(controller.getObservation().actions.legalMoves[0]);
    controller.playBot();
    controller.playBot();

    const observation = controller.getObservation();
    const expected = structuredClone(observation.lastTrick);

    observation.lastTrick.cards[0].card.rank = 999;
    observation.lastTrick.cards.pop();

    assert.deepEqual(controller.getObservation().lastTrick, expected);
});

// ##############
// Complete browser trick play.
// Полный браузерный розыгрыш.
// ##############

for (const playerCount of [2, 3, 4]) {
    test(`Browser completes trick play with ${playerCount} players`, () => {
        const controller = createPlayingController(playerCount);

        controller.reviewResignation(false);

        const completedTricks = [];
        let initiativePlayerId = controller.getObservation().contract.playerId;

        const expectedTrickCount = playerCount === 2 ? 11 : 8;
        const activeCount = playerCount === 2 ? 2 : 3;

        for (let step = 0; step < expectedTrickCount * activeCount + expectedTrickCount; step++) {
            const observation = controller.getObservation();

            if (observation.lastTrick !== null)
                initiativePlayerId = observation.lastTrick.winnerId;

            const players = getTablePlayers(observation, controller.getBotId);
            const expected = observation.phase === GAME_PHASES.PLAYING || observation.lastTrick !== null ? [initiativePlayerId] : [];
            assert.deepEqual(players.filter(player => player.hasInitiative).map(player => player.playerId), expected);

            if (observation.lastTrick !== null)
            {
                completedTricks.push(observation.lastTrick);
                const cursor = controller.getEventCursor();
                assert.equal(runAutomaticAction(controller, "continueTrick"), undefined);
                assert.equal(controller.getEventCursor(), cursor);
                assert.deepEqual(controller.getObservation().players, observation.players);
                continue;
            }

            if (observation.phase !== GAME_PHASES.PLAYING)
                break;

            const update = observation.currentPlayerId === observation.playerId
                ? controller.play(observation.actions.legalMoves[0])
                : runAutomaticAction(controller, "play");
            const [played, trick, talon] = update.batch.events;
            assert.equal(played.kind, "cardPlayed");
            assert.equal(played.playerId, observation.currentPlayerId);

            const finished = update.observation.lastTrick;
            if (finished === null)
            {
                assert.equal(update.batch.events.length, 1);
                assert.deepEqual(played.card, update.observation.currentTrick.at(-1).card);
                assert.deepEqual(getRoundPointChanges(observation, update.observation), []);
                continue;
            }

            assert.deepEqual(played.card, finished.cards.at(-1).card);
            assert.equal(getAutomaticDelay("continueTrick", update.observation), finished.remainingTalon.length === 0 ? 1600 : 2500);
            assert.deepEqual(trick, { kind: "trickCompleted", winnerId: finished.winnerId, trumpSuit: finished.trumpSuit, cards: finished.cards, points: getCardsPoints(finished.cards.map(({ card }) => card)) });
            if (finished.remainingTalon.length === 0)
                assert.equal(update.batch.events.length, 2);
            else
            {
                assert.equal(update.batch.events.length, 3);
                assert.deepEqual(talon, { kind: "remainingTalonRevealed", winnerId: finished.winnerId, cards: finished.remainingTalon, points: getCardsPoints(finished.remainingTalon) });
                assert.notEqual(talon.cards[0], finished.remainingTalon[0]);
                assert.equal(update.observation.phase, GAME_PHASES.SCORING);
                assert.equal(update.observation.roundResult, null);
                assert.equal(update.observation.players[finished.winnerId].roundPoints, observation.players[finished.winnerId].roundPoints + trick.points + talon.points);
            }
            const previous = observation.players[finished.winnerId].roundPoints;
            const total = previous + trick.points + (talon?.points ?? 0);
            assert.deepEqual(getRoundPointChanges(observation, update.observation), total === previous ? [] : [{ playerId: finished.winnerId, previous, roundPoints: total }]);
        }

        const after = controller.getObservation();

        assert.equal(after.phase, GAME_PHASES.SCORING);
        assert.equal(completedTricks.length, expectedTrickCount);
        assert.ok(after.players.every(player => player.handSize === 0));
        assert.ok(getTablePlayers(after, controller.getBotId).every(player => !player.hasInitiative));

        const totalPoints = completedTricks.reduce((sum, trick) => sum + trick.points, 0);

        assert.equal(totalPoints, 120);

        const playedCards = completedTricks.flatMap(trick => trick.cards.map(play => play.card));
        const remainingTalon = completedTricks.at(-1).remainingTalon;

        assert.equal(remainingTalon.length, playerCount === 2 ? 2 : 0);

        const allCards = [...playedCards, ...remainingTalon];

        assert.equal(allCards.length, 24);
        assert.equal(new Set(allCards.map(getCardId)).size, 24);

        const cursor = controller.getEventCursor();
        const scored = runAutomaticAction(controller, "score");
        const result = scored.observation.roundResult;
        assert.equal(scored.batch.sequence, cursor + 1);
        assert.deepEqual(scored.observation.players.map(player => player.roundPoints), after.players.map(player => player.roundPoints));
        assert.deepEqual(scored.batch.events, [{ kind: "roundScored", winnerId: result.winnerId, contractDone: result.contractDone, resigned: result.resigned, scores: result.players.map(({ playerId, previousPoints, totalPoints }) => ({ playerId, previousPoints, totalPoints })) }]);
        for (const score of result.players)
        {
            const stages = getRoundScoreStages(score);
            assert.equal(interpolateScore(stages, 0), score.previousPoints);
            assert.equal(interpolateScore(stages, 1), score.totalPoints);
        }
        assert.deepEqual(scored.observation.roundHistory.at(-1).result, result);
        const bolts = result.players.filter(score => score.boltAdded).map(score => ({ kind: "bolt", value: score.bolts, roundNumber: result.roundNumber, dealAttempt: after.dealAttempt, playerId: score.playerId }));
        assert.deepEqual(scored.batch.notices ?? [], bolts);
        assert.deepEqual(scored.observation.notices, [...after.notices, ...bolts]);
        assert.equal(after.notices.filter(item => item.kind === "trick").length, completedTricks.length);
        assert.throws(() => controller.score());
        assert.equal(controller.getEventCursor(), scored.batch.sequence);
        assert.deepEqual(controller.getObservation(), scored.observation);
    });
}

test("Browser declares a marriage and exposes the new trump", () => {
    const controller = createGameController(
        { playerCount: 2, opponents: ["aries"], rules: { allowRedeal: false, requireTrickBeforeMarriage: false } },
        { game: () => 0.99, bots: () => 0.5 },
        trickStrategy
    );

    controller.start();
    controller.cut(3);
    controller.deal();

    controller.reviewHand(false);
    controller.reviewBot();

    controller.bidBot();
    controller.take(1);

    const before = controller.getObservation();
    const transferCard = before.hand.find(card => card.suit !== SUITS.HEARTS);

    controller.exchange([{ recipientId: 1, card: transferCard }]);

    controller.order(controller.getObservation().actions.minContract);
    controller.reviewResignation(false);

    const marriageCard = controller.getObservation().actions.marriageMoves.find(card => card.suit === SUITS.HEARTS && card.rank === RANKS.KING);

    assert.ok(marriageCard);

    const input = { ...marriageCard, privateData: { text: "not public" } };
    const beforeMarriage = controller.getObservation();
    assert.equal(beforeMarriage.trickMarriageCardId, null);
    const { batch, observation } = controller.play(input, true);

    const after = controller.getObservation();

    assert.deepEqual(observation, after);
    assert.equal(after.trump.suit, SUITS.HEARTS);
    assert.equal(after.trump.playerId, 0);
    assert.equal(after.players[0].roundPoints, 100);
    assert.deepEqual(getRoundPointChanges(beforeMarriage, after), [{ playerId: 0, previous: 0, roundPoints: 100 }]);
    assert.deepEqual(after.lastMarriage, { playerId: 0, card: marriageCard, kind: "suit", suit: SUITS.HEARTS, points: 100 });
    assert.equal(after.trickMarriageCardId, getCardId(marriageCard));
    assert.deepEqual(batch.events, [
        { kind: "cardPlayed", playerId: 0, card: marriageCard },
        { kind: "marriageDeclared", playerId: 0, marriage: { kind: "suit", suit: SUITS.HEARTS, points: 100 } },
        { kind: "trumpChanged", playerId: 0, suit: SUITS.HEARTS }
    ]);

    input.rank = RANKS.NINE;
    batch.events[0].card.rank = RANKS.JACK;
    batch.events[1].marriage.points = 0;
    assert.equal(observation.lastMarriage.points, 100);
    assert.deepEqual(observation.lastMarriage.card, marriageCard);
    observation.lastMarriage.card.rank = RANKS.ACE;
    assert.deepEqual(controller.getObservation(), after);

    const completed = controller.playBot().observation;
    assert.equal(completed.lastMarriage, null);
    assert.ok(completed.lastTrick.cards.some(play => getCardId(play.card) === completed.trickMarriageCardId));
    assert.equal(completed.trickMarriageCardId, getCardId(marriageCard));
    controller.continueTrick();
    assert.equal(controller.getObservation().trickMarriageCardId, null);
});

function randomForOpeningHand(requiredCards, playerId = 0) {
    const deck = createDeck();
    const requiredIds = new Set(requiredCards.map(getCardId));
    const otherCards = deck.filter(card => !requiredIds.has(getCardId(card)));
    const bottomIndex = otherCards.findLastIndex(card => card.rank !== RANKS.JACK && card.rank !== RANKS.NINE);
    const [bottom] = otherCards.splice(bottomIndex, 1);
    const afterCut = [];
    for (const card of requiredCards)
    {
        const other = otherCards.shift();
        afterCut.push(...(playerId === 0 ? [card, other] : [other, card]));
    }
    afterCut.push(...otherCards, bottom);

    // Choose the dealer, then arrange the shuffled deck before the one-card cut.
    // Выбираем сдающего, затем задаём порядок колоды перед снятием одной карты.
    const samples = [playerId === 0 ? 0.99 : 0];
    const beforeCut = [bottom, ...afterCut.slice(0, -1)];
    for (let i = deck.length - 1; i > 0; i--) {
        const index = deck.findIndex(card => getCardId(card) === getCardId(beforeCut[i]));
        assert.ok(index >= 0 && index <= i);
        samples.push((index + 0.5) / (i + 1));
        [deck[i], deck[index]] = [deck[index], deck[i]];
    }

    return () => samples.shift() ?? 0.99;
}

for (const allowAceMarriage of [false, true]) {
    test(`Only the local player's scored marriages count, including a transferred pair, allowAceMarriage=${allowAceMarriage}`, () => {
        const cards = createDeck().filter(card => card.rank === RANKS.ACE || ([SUITS.HEARTS, SUITS.SPADES].includes(card.suit) && [RANKS.KING, RANKS.QUEEN].includes(card.rank)));
        const controller = createExchangeController(2, trickStrategy, { allowAceMarriage, requireTrickBeforeMarriage: false }, randomForOpeningHand(cards));
        controller.take(0);
        controller.exchange([{ recipientId: 1, card: { suit: SUITS.SPADES, rank: RANKS.QUEEN } }]);
        controller.order(controller.getObservation().actions.minContract);
        controller.reviewResignation(false);
        controller.play({ suit: SUITS.HEARTS, rank: RANKS.KING }, true);
        for (let step = 0; step < 35; step++) {
            const state = controller.getObservation();
            if (state.lastTrick)
                controller.continueTrick();
            else if (state.phase !== GAME_PHASES.PLAYING)
                break;
            else if (state.currentPlayerId === state.playerId)
                controller.play(state.actions.legalMoves[0]);
            else
                controller.playBot();
        }
        assert.deepEqual(controller.getObservation().roundHistory, []);
        const { ownMarriages } = controller.score().observation.roundHistory[0];
        assert.deepEqual(ownMarriages.filter(m => m.kind === SUITS.HEARTS), [{ kind: SUITS.HEARTS, declared: true }]);
        assert.deepEqual(ownMarriages.filter(m => m.kind === SUITS.SPADES), [{ kind: SUITS.SPADES, declared: false }]);
        assert.equal(ownMarriages.some(m => m.kind === "ace"), allowAceMarriage);
        ownMarriages[0].declared = false;
        assert.equal(controller.getObservation().roundHistory[0].ownMarriages[0].declared, true);
    });
}

test("A defender counts a marriage completed by a transfer without learning the bidder's other pair", () => {
    const queen = { suit: SUITS.HEARTS, rank: RANKS.QUEEN };
    const random = randomForOpeningHand([queen, { suit: SUITS.CLUBS, rank: RANKS.KING }, { suit: SUITS.CLUBS, rank: RANKS.QUEEN }], 1);
    const strategy = (observation, profile, stage) => {
        if (stage === "resignation")
            return { kind: "resignContract" };
        if (stage === "turn" && observation.phase === GAME_PHASES.EXCHANGING && !observation.actions.talonChoices.length)
            return { kind: "exchangeCards", transfers: [{ recipientId: 0, card: queen }] };
        return exchangeStrategy(observation, profile, stage);
    };
    const controller = createExchangeController(2, strategy, {}, random);
    const before = controller.getObservation();
    assert(before.hand.some(card => card.suit === SUITS.HEARTS && card.rank === RANKS.KING));
    assert(!before.hand.some(card => getCardId(card) === getCardId(queen)));
    controller.exchangeBot();
    controller.exchangeBot();
    controller.orderBot();
    controller.reviewBotResignation();
    const { ownMarriages } = controller.score().observation.roundHistory[0];
    assert.deepEqual(ownMarriages.filter(pair => pair.kind === SUITS.HEARTS), [{ kind: SUITS.HEARTS, declared: false }]);
    assert(!ownMarriages.some(pair => pair.kind === SUITS.CLUBS));
});

test("Playing a marriage card without declaring leaves no trick marker", () => {
    const card = { suit: SUITS.HEARTS, rank: RANKS.KING };
    const random = randomForOpeningHand([card, { suit: SUITS.HEARTS, rank: RANKS.QUEEN }]);
    const controller = createExchangeController(2, trickStrategy, { requireTrickBeforeMarriage: false }, random);
    controller.take(0);
    const transfer = controller.getObservation().hand.find(card => card.suit !== SUITS.HEARTS);
    assert.ok(transfer);
    controller.exchange([{ recipientId: 1, card: transfer }]);
    controller.order(controller.getObservation().actions.minContract);
    controller.reviewResignation(false);

    assert(getHandInteraction(controller.getObservation()).marriageCardIds.has(getCardId(card)));
    const { observation } = controller.play(card, false);
    assert.equal(observation.trickMarriageCardId, null);
});

for (const [firstSuit, newSuit] of [[SUITS.HEARTS, SUITS.DIAMONDS], [SUITS.DIAMONDS, SUITS.CLUBS], [SUITS.CLUBS, SUITS.SPADES], [SUITS.SPADES, SUITS.HEARTS]]) {
    test(`A suit marriage changes an existing trump to suit ${newSuit}`, () => {
        const required = createDeck().filter(card => [firstSuit, newSuit].includes(card.suit) && [RANKS.ACE, RANKS.TEN, RANKS.KING, RANKS.QUEEN].includes(card.rank));
        const controller = createExchangeController(2, trickStrategy, { requireTrickBeforeMarriage: false }, randomForOpeningHand(required));
        controller.take(0);
        const transfer = controller.getObservation().hand.find(card => card.suit !== firstSuit && card.rank !== RANKS.KING && card.rank !== RANKS.QUEEN);
        assert.ok(transfer);
        controller.exchange([{ recipientId: 1, card: transfer }]);
        controller.order(controller.getObservation().actions.minContract);
        controller.reviewResignation(false);
        controller.play({ suit: firstSuit, rank: RANKS.KING }, true);
        controller.playBot();
        controller.continueTrick();

        assert.deepEqual(controller.getObservation().trump, { playerId: 0, suit: firstSuit });
        const card = { suit: newSuit, rank: RANKS.KING };
        assert(getHandInteraction(controller.getObservation()).marriageCardIds.has(getCardId(card)));
        const { batch, observation } = controller.play(card, true);
        const points = getMarriagePoints(newSuit);
        assert.deepEqual(batch.events, [
            { kind: "cardPlayed", playerId: 0, card },
            { kind: "marriageDeclared", playerId: 0, marriage: { kind: "suit", suit: newSuit, points } },
            { kind: "trumpChanged", playerId: 0, suit: newSuit }
        ]);
        assert.deepEqual(observation.lastMarriage, { playerId: 0, card, kind: "suit", suit: newSuit, points });
    });
}

test("A bot marriage publishes the same confirmed presentation facts", () => {
    const card = { suit: SUITS.HEARTS, rank: RANKS.KING };
    const random = randomForOpeningHand([card, { suit: SUITS.HEARTS, rank: RANKS.QUEEN }], 1);
    const strategy = (observation, profile, stage) => {
        if (stage === "turn" && observation.phase === GAME_PHASES.PLAYING)
            return { kind: "playCard", card, declareMarriage: true };
        if (stage === "turn" && observation.phase === GAME_PHASES.EXCHANGING && observation.actions.talonChoices.length === 0)
            return { kind: "exchangeCards", transfers: [{ recipientId: 0, card: observation.hand.find(card => card.suit !== SUITS.HEARTS) }] };
        return exchangeStrategy(observation, profile, stage);
    };
    const controller = createExchangeController(2, strategy, { requireTrickBeforeMarriage: false }, random);
    controller.exchangeBot();
    controller.exchangeBot();
    controller.orderBot();
    controller.reviewBotResignation();
    const { batch, observation } = runAutomaticAction(controller, "play");
    assert.deepEqual(batch.events, [
        { kind: "cardPlayed", playerId: 1, card },
        { kind: "marriageDeclared", playerId: 1, marriage: { kind: "suit", suit: SUITS.HEARTS, points: 100 } },
        { kind: "trumpChanged", playerId: 1, suit: SUITS.HEARTS }
    ]);
    assert.equal(observation.currentPlayerId, 0);
    assert.equal(getAutomaticAction(observation), null);
    assert.equal(observation.trickMarriageCardId, getCardId(card));
});

test("An ace marriage emits its bonus and preserves an existing trump", () => {
    const humanCards = createDeck().filter(card => card.rank === RANKS.ACE || (card.suit === SUITS.HEARTS && [RANKS.TEN, RANKS.KING, RANKS.QUEEN].includes(card.rank)));
    const controller = createExchangeController(2, trickStrategy, { allowAceMarriage: true, requireTrickBeforeMarriage: false }, randomForOpeningHand(humanCards));
    controller.take(0);
    const transfer = controller.getObservation().hand.find(card => card.suit !== SUITS.HEARTS && card.rank !== RANKS.ACE);
    assert.ok(transfer);
    controller.exchange([{ recipientId: 1, card: transfer }]);
    controller.order(controller.getObservation().actions.minContract);
    controller.reviewResignation(false);

    controller.play({ suit: SUITS.HEARTS, rank: RANKS.KING }, true);
    controller.playBot();
    controller.continueTrick();

    const before = controller.getObservation();
    assert.deepEqual(before.trump, { playerId: 0, suit: SUITS.HEARTS });
    const card = { suit: SUITS.DIAMONDS, rank: RANKS.ACE };
    assert(getHandInteraction(before).marriageCardIds.has(getCardId(card)));
    const { batch, observation } = controller.play(card, true);
    assert.deepEqual(batch.events, [
        { kind: "cardPlayed", playerId: 0, card },
        { kind: "marriageDeclared", playerId: 0, marriage: { kind: "ace", points: MARRIAGE_ACE_POINTS } }
    ]);
    assert.deepEqual(observation.lastMarriage, { playerId: 0, card, kind: "ace", points: MARRIAGE_ACE_POINTS });
    assert.equal(observation.trickMarriageCardId, getCardId(card));
    assert.deepEqual(observation.trump, before.trump);
    assert.equal(observation.players[0].roundPoints, before.players[0].roundPoints + MARRIAGE_ACE_POINTS);
    assert.deepEqual(getRoundPointChanges(before, observation), [{ playerId: 0, previous: before.players[0].roundPoints, roundPoints: observation.players[0].roundPoints }]);
});

test("Confirmed batches reach the screen once and resume from the current cursor", () => {
    const controller = createPlayingController();
    const anotherGame = createPlayingController();
    controller.reviewResignation(false);
    anotherGame.reviewResignation(false);

    const delivered = [];
    const consume = batch => delivered.push(batch);
    const initialCursor = controller.getEventCursor();
    const foreignCursor = anotherGame.getEventCursor();
    const deliver = createGameEventDelivery(controller.sessionId, initialCursor);
    const foreign = anotherGame.play(anotherGame.getObservation().actions.legalMoves[0]).batch;
    assert.notEqual(foreign.sessionId, controller.sessionId);
    deliver(foreign, consume);
    assert.deepEqual(delivered, []);

    const first = controller.play(controller.getObservation().actions.legalMoves[0]);
    deliver(first.batch, consume);
    const second = runAutomaticAction(controller, "play");
    deliver(second.batch, consume);
    deliver(first.batch, consume);
    deliver(second.batch, consume);
    assert.deepEqual(delivered, [first.batch, second.batch]);
    assert.equal(first.batch.sequence, initialCursor + 1);
    assert.equal(second.batch.sequence, initialCursor + 2);
    assert.equal(anotherGame.getEventCursor(), foreignCursor + 1);

    const resumedObservation = controller.getObservation();
    const resumeCursor = controller.getEventCursor();
    assert.deepEqual(controller.getObservation(), resumedObservation);
    assert.equal(resumeCursor, initialCursor + 2);
    const resumedDelivery = createGameEventDelivery(controller.sessionId, resumeCursor);
    resumedDelivery(second.batch, consume);
    assert.equal(delivered.length, 2);

    const third = runAutomaticAction(controller, "play");
    assert.equal(third.batch.sequence, resumeCursor + 1);
    resumedDelivery(third.batch);
    resumedDelivery(third.batch, consume);
    assert.equal(delivered.length, 2);
    assert.equal(runAutomaticAction(controller, "continueTrick"), undefined);

    const next = controller.getObservation();
    const fourth = next.currentPlayerId === next.playerId
        ? controller.play(next.actions.legalMoves[0])
        : runAutomaticAction(controller, "play");
    resumedDelivery(fourth.batch, () => { throw new Error("Presentation interrupted."); });
    resumedDelivery(fourth.batch, consume);
    assert.equal(delivered.length, 2);

    const following = controller.getObservation();
    const fifth = following.currentPlayerId === following.playerId
        ? controller.play(following.actions.legalMoves[0])
        : runAutomaticAction(controller, "play");
    resumedDelivery(fifth.batch, consume);
    assert.deepEqual(delivered, [first.batch, second.batch, fifth.batch]);
    assert.equal(fifth.batch.sequence, resumeCursor + 3);
});

test("Independent consumers receive the original confirmed facts once even if another consumer fails", async () => {
    const controller = createPlayingController();
    controller.reviewResignation(false);
    const deliver = createGameEventDelivery(controller.sessionId, controller.getEventCursor());
    const { batch } = controller.play(controller.getObservation().actions.legalMoves[0]);
    const original = structuredClone(batch);
    const delivered = [];
    deliver(batch, first => {
        first.events[0].card.rank = -1;
        first.events.length = 0;
        throw new Error("Card effect failed.");
    }, async second => {
        delivered.push(second);
        throw new Error("Score effect failed.");
    }, third => delivered.push(third));
    deliver(batch, () => delivered.push("duplicate"));
    assert.deepEqual(delivered, [original, original]);
    assert.deepEqual(batch, original);
    assert.notEqual(delivered[0].events[0].card, delivered[1].events[0].card);
    await new Promise(resolve => setImmediate(resolve));
});

test("A rejected asynchronous effect cannot replay a batch or block the next one", async () => {
    const controller = createPlayingController();
    controller.reviewResignation(false);
    const cursor = controller.getEventCursor();
    const deliver = createGameEventDelivery(controller.sessionId, cursor);
    const first = controller.play(controller.getObservation().actions.legalMoves[0]);
    const delivered = [];
    deliver(first.batch, async batch => {
        delivered.push(batch.sequence);
        throw new Error("Audio unavailable.");
    });
    deliver(first.batch, batch => delivered.push(batch.sequence));
    const second = runAutomaticAction(controller, "play");
    deliver(second.batch, batch => delivered.push(batch.sequence));
    await new Promise(resolve => setImmediate(resolve));
    assert.deepEqual(delivered, [cursor + 1, cursor + 2]);
});

test("A talon redeal reports a new deal attempt in the same round", () => {
    const samples = [...Array(24).fill(0.99), 0.99, 0.5, 0.99];
    const controller = createExchangeController(2, exchangeStrategy, { allowRedeal: true }, () => samples.shift() ?? 0.99);
    controller.take(0);
    const before = controller.getObservation();
    assert.equal(getCardsPoints(before.visibleTalon), 3);
    const cursor = controller.getEventCursor();

    const { batch, observation } = controller.redealTalon();
    assert.deepEqual(observation.notices.slice(-2).map(item => item.kind), ["talonRedeal", "attempt"]);
    assert.equal(batch.notices, undefined);
    assert.deepEqual(observation.notices.filter(isAlert), []);
    assert.equal(batch.sessionId, controller.sessionId);
    assert.equal(batch.sequence, cursor + 1);
    assert.equal(batch.roundNumber, before.roundNumber);
    assert.equal(batch.dealAttempt, before.dealAttempt + 1);
    assert.equal(observation.phase, GAME_PHASES.CUTTING);
    assert.deepEqual(observation.visibleTalon, []);
    assert.ok(getTablePlayers(observation, controller.getBotId).every(player => !player.isHighestBidder));
    assert.deepEqual(batch.events, [
        { kind: "redealRequested", playerId: 0, source: "talon" },
        { kind: "dealAttemptStarted", previousDealAttempt: before.dealAttempt, dealAttempt: observation.dealAttempt },
        { kind: "deckShuffled", dealerId: observation.dealerId, count: 24 }
    ]);
});

test("A computer talon redeal publishes the replacement shuffle", () => {
    const samples = [0, ...Array(23).fill(.99), .99, .5, .99];
    const strategy = (observation, profile, stage) => stage === "turn" && observation.actions.canRequestTalonRedeal
        ? { kind: "requestTalonRedeal" }
        : exchangeStrategy(observation, profile, stage);
    const controller = createExchangeController(2, strategy, { allowRedeal: true }, () => samples.shift() ?? .99);
    assert.equal(runAutomaticAction(controller, "exchange").batch.events[0].kind, "talonTaken");
    const before = controller.getObservation();
    const { batch, observation } = runAutomaticAction(controller, "exchange");
    assert.deepEqual(batch.events, [
        { kind: "redealRequested", playerId: 1, source: "talon" },
        { kind: "dealAttemptStarted", previousDealAttempt: before.dealAttempt, dealAttempt: observation.dealAttempt },
        { kind: "deckShuffled", dealerId: observation.dealerId, count: 24 }
    ]);
});

for (const playerId of [0, 1]) {
    test(`A hand redeal by player ${playerId} publishes the replacement shuffle`, () => {
        const game = randomForOpeningHand(Object.values(SUITS).map(suit => ({ suit, rank: RANKS.NINE })), playerId);
        const strategy = (observation, profile, stage) => stage === "handReview"
            ? { kind: "requestRedeal" }
            : exchangeStrategy(observation, profile, stage);
        const controller = createGameController({ playerCount: 2, opponents: ["aries"], rules: { allowRedeal: true, enableBananas: true } }, { game, bots: () => .5 }, strategy);
        controller.start();
        if (playerId === 0)
            controller.cut(1);
        else
            runAutomaticAction(controller, "cut");
        controller.deal();
        if (playerId === 1)
            controller.reviewHand(false);

        const before = controller.getObservation();
        assert.equal(before.handReviewPlayerId, playerId);
        const { batch, observation } = playerId === 0 ? controller.reviewHand(true) : runAutomaticAction(controller, "handReview");
        assert.deepEqual(batch.notices, [{ kind: "banana", playerId, value: 2, roundNumber: before.roundNumber, dealAttempt: before.dealAttempt }]);
        assert.deepEqual(observation.notices.filter(isAlert), batch.notices);
        assert.deepEqual(observation.notices.slice(-3).map(item => item.kind), ["handRedeal", "banana", "attempt"]);
        assert.equal(observation.phase, GAME_PHASES.CUTTING);
        assert.deepEqual(batch.events, [
            { kind: "redealRequested", playerId, source: "hand" },
            { kind: "dealAttemptStarted", previousDealAttempt: before.dealAttempt, dealAttempt: observation.dealAttempt },
            { kind: "deckShuffled", dealerId: observation.dealerId, count: 24 }
        ]);
        if (observation.currentPlayerId === 0)
            controller.cut(1);
        else
            runAutomaticAction(controller, "cut");
        const replacement = runAutomaticAction(controller, "deal");
        assert.equal(replacement.batch.dealAttempt, observation.dealAttempt);
        assert.deepEqual(replacement.batch.events, [{
            kind: "cardsDealt",
            dealerId: observation.dealerId,
            cardCount: 24,
            recipients: [{ playerId: 0, count: 10 }, { playerId: 1, count: 10 }],
            talonCounts: [2, 2]
        }]);
    });
}

test("Trick initiative transfers from the contractor to the trick winner", () => {
    const controller = createPlayingController(2, { enablePenalties: true, enableDangerZone: false });

    function getPlayers() {
        return getTablePlayers(controller.getObservation(), controller.getBotId);
    }

    function checkInitiative(playerId) {
        const players = getPlayers();
        assert.deepEqual(players.filter(player => player.hasInitiative).map(player => player.playerId), [playerId]);
        assert.deepEqual(players.filter(player => player.contractProgress !== null).map(player => player.playerId), [0]);
    }

    controller.reviewResignation(false);
    checkInitiative(0);

    const firstCard = controller.getObservation().hand.find(card => card.suit === SUITS.HEARTS && card.rank === RANKS.QUEEN);
    assert.ok(firstCard);
    controller.play(firstCard);
    checkInitiative(0);
    assert.equal(getPlayers().find(player => player.isCurrent).playerId, 1);

    controller.playBot();
    assert.equal(controller.getObservation().lastTrick.winnerId, 1);
    checkInitiative(1);
    assert.ok(getPlayers().every(player => !player.isCurrent));

    controller.continueTrick();
    checkInitiative(1);
    assert.equal(getPlayers().find(player => player.isCurrent).playerId, 1);

    controller.playBot();
    checkInitiative(1);
    assert.equal(getPlayers().find(player => player.isCurrent).playerId, 0);
});

function createIllegalPlayScenario(dangerZone) {
    const controller = createPlayingController(2, { enablePenalties: true, enableDangerZone: dangerZone });

    controller.reviewResignation(false);

    const firstCard = controller.getObservation().hand.find(card => card.suit === SUITS.HEARTS && card.rank === RANKS.QUEEN);

    assert.ok(firstCard);

    controller.play(firstCard);
    controller.playBot();

    assert.equal(controller.getObservation().lastTrick.winnerId, 1);

    controller.continueTrick();
    controller.playBot();

    const observation = controller.getObservation();
    const legalIds = new Set(observation.actions.legalMoves.map(getCardId));
    const illegalCard = observation.hand.find(card => !legalIds.has(getCardId(card)));

    assert.equal(observation.currentPlayerId, 0);
    assert.ok(illegalCard);

    return { controller, illegalCard };
}

test("Illegal card play without DangerZone preserves game state", () => {
    const { controller, illegalCard } = createIllegalPlayScenario(false);
    const before = controller.getObservation();
    const cursor = controller.getEventCursor();

    assert.throws(() => controller.play(illegalCard));
    assert.deepEqual(controller.getObservation(), before);
    assert.equal(controller.getEventCursor(), cursor);
});

test("DangerZone penalizes an illegal card play", () => {
    const { controller, illegalCard } = createIllegalPlayScenario(true);
    const before = controller.getObservation();

    const { observation, batch } = controller.play(illegalCard);

    const after = controller.getObservation();

    assert.equal(after.phase, GAME_PHASES.CUTTING);
    assert.equal(after.players[0].totalPoints, -100);
    assert.notEqual(after.dealerId, before.dealerId);
    assert.equal(after.lastPlayPenalized, true);
    assert.equal(after.lastTrick, null);
    assert.equal(after.lastMarriage, null);
    assert.equal(after.trickMarriageCardId, null);
    assert.deepEqual(observation, after);
    assert.equal(batch.dealAttempt, before.dealAttempt + 1);
    assert.equal(batch.roundNumber, before.roundNumber);
    assert.deepEqual(batch.events, [
        { kind: "dangerZonePenalty", dealAttempt: before.dealAttempt, playerId: 0, points: 100 },
        { kind: "dealAttemptStarted", previousDealAttempt: before.dealAttempt, dealAttempt: after.dealAttempt },
        { kind: "deckShuffled", dealerId: after.dealerId, count: 24 }
    ]);
    assert.deepEqual(after.notices.filter(isAlert), [{ kind: "followSuit", playerId: 0, value: 100, roundNumber: before.roundNumber, dealAttempt: before.dealAttempt }]);
    assert.ok(getTablePlayers(after, controller.getBotId).every(player => !player.hasInitiative));
    assert.ok(after.players.every(player => player.handSize === 0));
});

test("Invalid marriage command does not trigger DangerZone", () => {
    const { controller, illegalCard } = createIllegalPlayScenario(true);
    const before = controller.getObservation();
    const cursor = controller.getEventCursor();

    assert.throws(() => controller.play(illegalCard, true));
    assert.deepEqual(controller.getObservation(), before);
    assert.equal(controller.getEventCursor(), cursor);
});

test("A card outside the player's hand does not trigger DangerZone", () => {
    const { controller } = createIllegalPlayScenario(true);
    const before = controller.getObservation();

    const foreignCard = before.currentTrick[0].card;

    assert.throws(() => controller.play(foreignCard));
    assert.deepEqual(controller.getObservation(), before);
});

// ##############
// Browser automation tests.
// Проверка браузерной автоматизации.
// ##############

test("Automation waits for the human player to start", () => {
    const controller = createController();

    assert.equal(getAutomaticAction(controller.getObservation()), null);
});

test("Decision windows follow the human invitation rather than the phase alone", () => {
    const observation = createController().getObservation();
    const playerId = observation.playerId;
    const bidding = { ...observation, phase: GAME_PHASES.BIDDING, bidding: { currentBid: 100 }, currentPlayerId: playerId, actions: { ...observation.actions, canPass: true, canChallenge: true } };
    assert.equal(getTableDecision(observation), null);
    assert.equal(getTableDecision(bidding), "bid");
    assert.equal(getTableDecision({ ...bidding, challengePlayerId: 1 }), null);
    assert.equal(getTableDecision({ ...bidding, challengePlayerId: playerId, currentPlayerId: 1 }), "challenge");

    const exchange = { ...observation, phase: GAME_PHASES.EXCHANGING, currentPlayerId: playerId };
    assert.equal(getTableDecision({ ...exchange, actions: { ...exchange.actions, talonChoices: [0, 1] } }), "take");
    assert.equal(getTableDecision({ ...exchange, selectedTalonIndex: 0, actions: { ...exchange.actions, exchangeRecipients: [1] } }), "exchange");

    const contract = { ...observation, phase: GAME_PHASES.CONTRACT, currentPlayerId: playerId };
    assert.equal(getTableDecision(contract), null);
    assert.equal(getTableDecision({ ...contract, actions: { ...contract.actions, minContract: 100, maxContract: 120 } }), "contract");

    const review = { ...observation, phase: GAME_PHASES.DEALING, handReviewPlayerId: playerId };
    assert.equal(getTableDecision(review), null);
    assert.equal(getTableDecision({ ...review, actions: { ...review.actions, canRequestRedeal: true } }), "review");
    assert.equal(getTableDecision({ ...observation, phase: GAME_PHASES.PLAYING, currentPlayerId: playerId }), null);
    assert.equal(getTableDecision({ ...observation, phase: GAME_PHASES.PLAYING, resignationPlayerId: playerId }), "resignation");
});

test("Automatic activity belongs to the player invited to act", () => {
    const observation = { ...createController().getObservation(), currentPlayerId: 1, handReviewPlayerId: 2, challengePlayerId: 2, resignationPlayerId: 2 };

    for (const action of ["handReview", "challenge", "resignation"])
        assert.equal(getAutomaticPlayerId(action, observation), 2);

    for (const action of ["cut", "bid", "exchange", "contract", "play"])
        assert.equal(getAutomaticPlayerId(action, observation), 1);

    for (const action of [null, "deal", "continueTrick", "score"])
        assert.equal(getAutomaticPlayerId(action, observation), null);
});

test("Automation waits for the human player to cut", () => {
    const controller = createController();

    controller.start();

    assert.equal(getAutomaticAction(controller.getObservation()), null);
});

test("Automation deals cards after a successful cut", () => {
    const controller = createController();

    controller.start();
    controller.cut(1);

    assert.equal(getAutomaticAction(controller.getObservation()), "deal");

    runAutomaticAction(controller, "deal");

    assert.equal(controller.getObservation().hand.length, 7);
    assert.equal(getAutomaticAction(controller.getObservation()), null);
});

test("Automation reviews computer hands", () => {
    const controller = createReviewController();

    controller.start();
    controller.cut(1);
    controller.deal();

    assert.equal(getAutomaticAction(controller.getObservation()), null);

    controller.reviewHand(false);

    assert.equal(getAutomaticAction(controller.getObservation()), "handReview");

    runAutomaticAction(controller, "handReview");
    runAutomaticAction(controller, "handReview");

    assert.equal(controller.getObservation().phase, GAME_PHASES.BIDDING);
    assert.equal(getAutomaticAction(controller.getObservation()), "bid");
});

test("Automation rejects an unavailable action", () => {
    const controller = createController();
    const before = controller.getObservation();

    assert.throws(() => runAutomaticAction(controller, "play"));
    assert.deepEqual(controller.getObservation(), before);
});

test("Automation waits for the human challenge decision", () => {
    const controller = createChallengeController();

    assert.equal(controller.getObservation().challengePlayerId, 0);
    assert.equal(getAutomaticAction(controller.getObservation()), null);

    controller.challenge(false);

    assert.equal(getAutomaticAction(controller.getObservation()), "challenge");

    runAutomaticAction(controller, "challenge");

    assert.equal(controller.getObservation().challengePlayerId, null);
    assert.equal(getAutomaticAction(controller.getObservation()), null);
});

test("Automation waits for human resignation review", () => {
    const controller = createPlayingController();

    assert.equal(controller.getObservation().resignationPlayerId, 0);
    assert.equal(getAutomaticAction(controller.getObservation()), null);

    controller.reviewResignation(false);

    assert.equal(getAutomaticAction(controller.getObservation()), null);
});

test("Automation continues a completed trick", () => {
    const controller = createPlayingController();

    controller.reviewResignation(false);
    controller.play(controller.getObservation().actions.legalMoves[0]);

    assert.equal(getAutomaticAction(controller.getObservation()), "play");

    runAutomaticAction(controller, "play");
    runAutomaticAction(controller, "play");

    const observation = controller.getObservation();

    assert.ok(observation.lastTrick);
    assert.equal(getAutomaticAction(observation), "continueTrick");
    assert.equal(getAutomaticDelay("continueTrick", observation), 1600);

    runAutomaticAction(controller, "continueTrick");

    assert.equal(controller.getObservation().lastTrick, null);
});

test("Automation handles computer exchange and contract", () => {
    let first = true;

    const random = () => {
        if (first)
        {
            first = false;
            return 0;
        }

        return 0.99;
    };

    const controller = createExchangeController(2, trickStrategy, {}, random);

    assert.equal(getAutomaticAction(controller.getObservation()), "exchange");

    runAutomaticAction(controller, "exchange");
    runAutomaticAction(controller, "exchange");

    assert.equal(getAutomaticAction(controller.getObservation()), "contract");

    runAutomaticAction(controller, "contract");

    assert.equal(getAutomaticAction(controller.getObservation()), "resignation");

    runAutomaticAction(controller, "resignation");

    assert.equal(controller.getObservation().resignationPlayerId, null);
    assert.equal(getAutomaticAction(controller.getObservation()), "play");
});

// ##############
// Automated browser round.
// Автоматизированная браузерная раздача.
// ##############

for (const playerCount of [2, 3, 4]) {
    test(`Automation completes a round with ${playerCount} players`, () => {
        const controller = createGameController(
            { playerCount, opponents: ["aries", "taurus", "gemini"].slice(0, playerCount - 1), rules: { allowRedeal: false, allowBidBluff: false } },
            { game: () => 0.99, bots: () => 0.5 },
            trickStrategy
        );

        controller.start();

        let automaticSteps = 0;
        let humanSteps = 0;

        for (let step = 0; step < 200; step++) {
            const observation = controller.getObservation();
            const action = getAutomaticAction(observation);

            if (action !== null)
            {
                runAutomaticAction(controller, action);
                automaticSteps++;
                continue;
            }

            if (observation.phase === GAME_PHASES.SCORING)
                break;

            humanSteps++;

            switch (observation.phase) {
                case GAME_PHASES.CUTTING:
                    controller.cut(1);
                    break;

                case GAME_PHASES.DEALING:
                    controller.reviewHand(false);
                    break;

                case GAME_PHASES.BIDDING:
                    controller.pass();
                    break;

                case GAME_PHASES.EXCHANGING:
                    if (observation.actions.talonChoices.length > 0)
                        controller.take(observation.actions.talonChoices[0]);
                    else
                        controller.exchange(observation.actions.exchangeRecipients.map((recipientId, index) => ({ recipientId, card: observation.hand[index] })));
                    break;

                case GAME_PHASES.CONTRACT:
                    controller.order(observation.actions.minContract);
                    break;

                case GAME_PHASES.PLAYING:
                    if (observation.resignationPlayerId === observation.playerId)
                        controller.reviewResignation(false);
                    else
                        controller.play(observation.actions.legalMoves[0]);
                    break;

                default:
                    throw new Error("Unexpected human action.");
            }
        }

        const after = controller.getObservation();

                assert.equal(after.phase, GAME_PHASES.SCORING);
        assert.equal(after.lastTrick, null);
        assert.equal(getAutomaticAction(after), null);

        assert.ok(after.roundResult);
        assert.equal(after.roundResult.roundNumber, 1);

        for (const score of after.roundResult.players) {
            const player = after.players.find(player => player.playerId === score.playerId);

            assert.ok(player);
            assert.equal(player.totalPoints, score.totalPoints);
            assert.equal(player.bolts, score.bolts);
            assert.equal(player.barrelAttemptsUsed, score.barrelAttemptsUsed);
        }

        assert.ok(after.players.every(player => player.handSize === 0));

        assert.ok(automaticSteps > 0);
        assert.ok(humanSteps > 0);

        const tricksWon = after.players.reduce((sum, player) => sum + player.tricksWon, 0);

        assert.equal(tricksWon, playerCount === 2 ? 11 : 8);
    });
}

// ##############
// Browser scoring tests.
// Проверка записи результатов браузерной партии.
// ##############

function createResignedController(playerCount = 3) {
    const controller = createPlayingController(playerCount);

    controller.reviewResignation(true);

    return controller;
}

test("Round result is empty before scoring", () => {
    const controller = createController();

    assert.equal(controller.getObservation().roundResult, null);
});

test("Browser cannot score an unfinished round", () => {
    const controller = createPlayingController();
    const before = controller.getObservation();

    assert.throws(() => controller.score());
    assert.deepEqual(controller.getObservation(), before);
});

test("Browser scoring records resignation points", () => {
    const controller = createResignedController();
    const before = controller.getObservation();

    assert.equal(before.phase, GAME_PHASES.SCORING);
    assert.equal(before.roundResult, null);

    const { batch, observation: after } = controller.score();

    assert.equal(after.roundResult.resigned, true);
    assert.equal(after.roundResult.contractDone, false);
    assert.equal(after.roundResult.winnerId, null);

    assert.equal(after.players[0].totalPoints, -100);
    assert.equal(after.players[1].totalPoints, 50);
    assert.equal(after.players[2].totalPoints, 50);

    assert.ok(after.players.every(player => player.bolts === 0));
    assert.deepEqual(batch.events, [{ kind: "roundScored", winnerId: null, contractDone: false, resigned: true, scores: [
        { playerId: 0, previousPoints: 0, totalPoints: -100 }, { playerId: 1, previousPoints: 0, totalPoints: 50 }, { playerId: 2, previousPoints: 0, totalPoints: 50 }
    ] }]);
});

test("Displayed scores follow authoritative base and bolt resets without changing final totals", () => {
    const baseReset = { previousPoints: 455, baseDelta: 100, pointsAfterBase: 0, boltDelta: 0, barrelDelta: 0, totalPoints: 0 };
    const boltReset = { previousPoints: -355, baseDelta: -100, pointsAfterBase: -455, boltDelta: -100, barrelDelta: 0, totalPoints: 0 };
    for (const [result, expected] of [[baseReset, [455, 555, 0]], [boltReset, [-355, -555, 0]]])
    {
        const stages = getRoundScoreStages(result);
        assert.deepEqual(stages, expected);
        assert.deepEqual([-1, 0, .5, 1, 2].map(progress => interpolateScore(stages, progress)), [expected[0], expected[0], expected[1], 0, 0]);
        assert.equal(result.totalPoints, 0);
    }
    assert.deepEqual(getRoundScoreStages({ ...baseReset, baseDelta: 110, pointsAfterBase: 565, totalPoints: 565 }), [455, 565]);
    assert.equal(interpolateScore([0, -25], .01), 0);
    assert.equal(interpolateScore([-30, -10], .45), -21);
    assert.equal(getPenaltyReset(-455, 0, 100), 555);
    assert.equal(getPenaltyReset(655, 0, 100), -555);
    assert.equal(getPenaltyReset(100, 0, 100), 0);
    assert.equal(getPenaltyReset(-455, -555, 100), 0);
    assert.deepEqual(getPenaltyScoreStages(-455, 0, 100), [-455, -555, 0]);
    assert.deepEqual(getPenaltyScoreStages(-455, 0), [-455, 0]);
    assert.deepEqual(getPenaltyScoreStages(0, 0, 100), [0]);
});

test("Round point changes group combined awards and skip zero gains and deal resets", () => {
    const observation = createController().getObservation();
    const snapshot = (roundPoints, dealAttempt = observation.dealAttempt) => ({ ...observation, dealAttempt, players: observation.players.map((player, index) => ({ ...player, roundPoints: roundPoints[index], totalPoints: 300 })) });
    const before = snapshot([130, 40, 0]);
    const after = snapshot([170, 75, 0]);
    assert.deepEqual(getRoundPointChanges(before, after), [{ playerId: 0, previous: 130, roundPoints: 170 }, { playerId: 1, previous: 40, roundPoints: 75 }]);
    assert.deepEqual(getRoundPointChanges(before, snapshot([130, 40, 0])), []);
    assert.deepEqual(getRoundPointChanges(after, snapshot([0, 0, 0], after.dealAttempt + 1)), []);
    assert.deepEqual(getContractFill(interpolateScore([40, 75], 1), 140), { fraction: 75 / 140, reached: false });
    assert.deepEqual(getContractFill(interpolateScore([100, 140], 1), 140), { fraction: 1, reached: true });
    assert.deepEqual(getContractFill(interpolateScore([130, 170], .2), 140), { fraction: 138 / 140, reached: false });
    assert.deepEqual(getContractFill(interpolateScore([130, 170], .25), 140), { fraction: 1, reached: true });
    assert.deepEqual(getContractFill(170, 140), { fraction: 1, reached: true });
});

test("Barrel highlights distinguish confirmed stays, departures, simultaneous entries and victory", () => {
    const entry = { playerId: 0, wasOnBarrel: false, previousPoints: 850, baseDelta: 60, pointsAfterBase: 910, boltDelta: 0, barrelDelta: -30, totalPoints: 880 };
    assert.equal(getBarrelStatus(entry, null), "enteredBarrel");
    assert.deepEqual(getRoundScoreStages(entry), [850, 880]);
    assert.equal(getBarrelStatus({ ...entry, totalPoints: 760, barrelDelta: -150 }, null), "simultaneousEntry");
    const owner = { ...entry, wasOnBarrel: true, previousPoints: 880, baseDelta: 0, pointsAfterBase: 880 };
    assert.equal(getBarrelStatus({ ...owner, barrelDelta: 0 }, null), "staysOnBarrel");
    assert.equal(getBarrelStatus({ ...owner, barrelDelta: -120, totalPoints: 760 }, null), "fellOffBarrel");
    assert.equal(getBarrelStatus({ ...owner, barrelDelta: 120, totalPoints: 1000 }, 0), "gameWinner");
    assert.equal(getBarrelStatus(entry, 1), null);
});

test("Score counters compare public snapshots, including a third bolt and a preserved attempt", () => {
    const counters = (bolts, barrelAttemptsUsed) => ({ bolts, barrelAttemptsUsed });
    assert.deepEqual(getScoreCounterChanges(counters(0, 0), counters(1, 0)), { boltsChanged: true, barrelAttemptUsed: false });
    assert.deepEqual(getScoreCounterChanges(counters(2, 0), counters(0, 0)), { boltsChanged: true, barrelAttemptUsed: false });
    assert.deepEqual(getScoreCounterChanges(counters(2, 1), counters(2, 2)), { boltsChanged: false, barrelAttemptUsed: true });
    assert.deepEqual(getScoreCounterChanges(counters(2, 2), counters(2, 2)), { boltsChanged: false, barrelAttemptUsed: false });
    assert.deepEqual(getScoreCounterChanges(counters(2, 2), counters(2, 0)), { boltsChanged: false, barrelAttemptUsed: false });
});

test("Browser cannot score the same round twice", () => {
    const controller = createResignedController();

    controller.score();

    const before = controller.getObservation();

    assert.throws(() => controller.score());
    assert.deepEqual(controller.getObservation(), before);
});

test("Round result is an independent observation", () => {
    const controller = createResignedController();

    controller.score();

    const observation = controller.getObservation();
    const expected = structuredClone(observation.roundResult);

    observation.roundResult.players[0].totalPoints = 9999;
    observation.roundResult.players.pop();

    assert.deepEqual(controller.getObservation().roundResult, expected);
});

test("Automation scores a completed round once", () => {
    const controller = createResignedController();

    assert.equal(getAutomaticAction(controller.getObservation()), "score");

    runAutomaticAction(controller, "score");

    assert.ok(controller.getObservation().roundResult);
    assert.equal(getAutomaticAction(controller.getObservation()), null);
    assert.throws(() => runAutomaticAction(controller, "score"));
});

test("Browser cannot start the next round before scoring", () => {
    const controller = createResignedController();
    const before = controller.getObservation();

    assert.throws(() => controller.start());
    assert.deepEqual(controller.getObservation(), before);
});

test("Next round preserves the accumulated score", () => {
    const controller = createResignedController();

    controller.score();

    const before = controller.getObservation();

    const { batch } = controller.start();

    const after = controller.getObservation();

    assert.equal(after.phase, GAME_PHASES.CUTTING);
    assert.equal(after.roundNumber, before.roundNumber + 1);
    assert.equal(before.notices.filter(item => item.kind === "resignation").length, 1);
    assert.deepEqual(after.notices, [...before.notices, { kind: "attempt", playerId: after.dealerId, roundNumber: after.roundNumber, dealAttempt: after.dealAttempt, value: 0 }]);
    assert.equal(after.dealerId, (before.dealerId + 1) % before.players.length);
    assert.deepEqual(batch.events, [
        { kind: "dealAttemptStarted", previousDealAttempt: before.dealAttempt, dealAttempt: after.dealAttempt },
        { kind: "deckShuffled", dealerId: after.dealerId, count: 24 }
    ]);

    assert.equal(after.roundResult, null);
    assert.equal(after.contract, null);
    assert.equal(after.bidding, null);
    assert.equal(after.lastTrick, null);
    assert.equal(after.deckCount, 24);

    assert.deepEqual(after.players.map(player => player.totalPoints), before.players.map(player => player.totalPoints));

    assert.ok(after.players.every(player => player.handSize === 0 && player.roundPoints === 0 && player.tricksWon === 0));
});

test("Scoring waits until the last trick is acknowledged", () => {
    const controller = createPlayingController(2);

    controller.reviewResignation(false);

    for (let step = 0; step < 100; step++) {
        const observation = controller.getObservation();

        if (observation.phase === GAME_PHASES.SCORING)
            break;

        if (observation.lastTrick !== null)
            controller.continueTrick();
        else if (observation.currentPlayerId === observation.playerId)
            controller.play(observation.actions.legalMoves[0]);
        else
            controller.playBot();
    }

    const before = controller.getObservation();

    assert.equal(before.phase, GAME_PHASES.SCORING);
    assert.ok(before.lastTrick);
    assert.equal(before.roundResult, null);

    assert.equal(getAutomaticAction(before), "continueTrick");
    assert.throws(() => controller.score());
    assert.deepEqual(controller.getObservation(), before);

    runAutomaticAction(controller, "continueTrick");

    assert.equal(getAutomaticAction(controller.getObservation()), "score");

    runAutomaticAction(controller, "score");

    assert.ok(controller.getObservation().roundResult);
    assert.equal(getAutomaticAction(controller.getObservation()), null);
});

// ##############
// Browser game history tests.
// Проверка истории браузерной партии.
// ##############

test("New game has empty round history", () => {
    const controller = createController();

    assert.deepEqual(controller.getObservation().roundHistory, []);
});

test("Scoring records a completed round", () => {
    const controller = createResignedController();

    controller.score();

    const observation = controller.getObservation();

    assert.equal(observation.roundHistory.length, 1);

    const round = observation.roundHistory[0];

    assert.deepEqual(round.result, observation.roundResult);
    assert.equal(round.contractPlayerId, observation.contract.playerId);
    assert.equal(round.contractAmount, observation.contract.amount);

    assert.equal(round.result.resigned, true);
    assert.equal(round.players.length, 3);
    assert.ok(round.players.every(player => player.tricksWon === 0));
});

test("Repeated scoring does not duplicate round history", () => {
    const controller = createResignedController();

    controller.score();

    assert.throws(() => controller.score());
    assert.equal(controller.getObservation().roundHistory.length, 1);
});

test("Round history survives the next round", () => {
    const controller = createResignedController();

    controller.score();

    const before = controller.getObservation();

    controller.start();

    const after = controller.getObservation();

    assert.equal(after.roundResult, null);
    assert.deepEqual(after.roundHistory, before.roundHistory);
    assert.equal(after.roundNumber, 2);
});

test("Round history is an independent observation", () => {
    const controller = createResignedController();

    controller.score();

    const observation = controller.getObservation();
    const expected = structuredClone(observation.roundHistory);

    observation.roundHistory[0].result.players[0].totalPoints = 9999;
    observation.roundHistory[0].players[0].tricksWon = 999;
    observation.roundHistory.pop();

    assert.deepEqual(controller.getObservation().roundHistory, expected);
});

test("New game does not inherit previous round history", () => {
    const first = createResignedController();

    first.score();

    const second = createController();

    assert.equal(first.getObservation().roundHistory.length, 1);
    assert.equal(second.getObservation().roundHistory.length, 0);
    assert.ok(second.getObservation().players.every(player => player.totalPoints === 0));
});

test("Browser history accumulates completed rounds", () => {
    const controller = createResignedController();

    controller.score();

    const first = controller.getObservation();

    controller.start();

    for (let step = 0; step < 200; step++) {
        const observation = controller.getObservation();

        if (observation.roundResult !== null)
            break;

        const action = getAutomaticAction(observation);

        if (action !== null)
        {
            runAutomaticAction(controller, action);
            continue;
        }

        switch (observation.phase) {
            case GAME_PHASES.CUTTING:
                controller.cut(1);
                break;

            case GAME_PHASES.DEALING:
                controller.reviewHand(false);
                break;

            case GAME_PHASES.BIDDING:
                controller.pass();
                break;

            case GAME_PHASES.EXCHANGING:
                if (observation.actions.talonChoices.length > 0)
                    controller.take(observation.actions.talonChoices[0]);
                else
                    controller.exchange(observation.actions.exchangeRecipients.map((recipientId, index) => ({ recipientId, card: observation.hand[index] })));
                break;

            case GAME_PHASES.CONTRACT:
                controller.order(observation.actions.minContract);
                break;

            case GAME_PHASES.PLAYING:
                if (observation.resignationPlayerId === observation.playerId)
                    controller.reviewResignation(false);
                else
                    controller.play(observation.actions.legalMoves[0]);
                break;

            default:
                throw new Error("Unexpected game phase.");
        }
    }

    const after = controller.getObservation();

    assert.ok(after.roundResult);
    assert.equal(after.roundHistory.length, 2);
    assert.deepEqual(after.roundHistory[0], first.roundHistory[0]);
    assert.equal(after.roundHistory[1].result.roundNumber, 2);

    const players = getTablePlayers(after, controller.getBotId);
    const statistics = getGameStatistics(players, after.roundHistory, after.winnerId);

    assert.equal(statistics.reduce((sum, player) => sum + player.contracts, 0), 2);
    assert.equal(statistics.reduce((sum, player) => sum + player.contractsResigned, 0), 1);
    assert.equal(statistics.reduce((sum, player) => sum + player.tricksWon, 0), 8);

    for (const player of statistics) {
        assert.equal(player.contracts, player.contractsDone + player.contractsFailed + player.contractsResigned);
    }
});

// ##############
// Game statistics tests.
// Проверка итоговой статистики.
// ##############

test("Game statistics are empty before the first round", () => {
    const controller = createController();
    const observation = controller.getObservation();

    const players = getTablePlayers(observation, controller.getBotId);
    const statistics = getGameStatistics(players, observation.roundHistory, observation.winnerId);

    assert.equal(statistics.length, players.length);

    for (const stats of statistics) {
        assert.equal(stats.roundsPlayed, 0);
        assert.equal(stats.roundPoints, 0);
        assert.equal(stats.tricksWon, 0);
        assert.equal(stats.contracts, 0);
    }
});

test("Game statistics count resignation separately", () => {
    const controller = createResignedController();

    controller.score();

    const observation = controller.getObservation();
    const players = getTablePlayers(observation, controller.getBotId);
    const statistics = getGameStatistics(players, observation.roundHistory, observation.winnerId);

    const human = statistics.find(stats => stats.player.isHuman);

    assert.ok(human);
    assert.equal(human.contracts, 1);
    assert.equal(human.contractsDone, 0);
    assert.equal(human.contractsFailed, 0);
    assert.equal(human.contractsResigned, 1);
    assert.equal(human.roundsPlayed, 0);
    assert.equal(human.tricksWon, 0);
    assert.equal(human.player.totalPoints, -100);
});

test("Game statistics prioritize the engine winner", () => {
    const controller = createController();
    const observation = controller.getObservation();

    const players = getTablePlayers(observation, controller.getBotId).map(player => ({
        ...player,
        totalPoints: player.playerId === 0 ? 1000 : 1050
    }));

    const statistics = getGameStatistics(players, [], 0);

    assert.equal(statistics[0].player.playerId, 0);
});

// ##############
// Game speed tests.
// Проверка скорости игры.
// ##############

test("Normal game speed preserves default delays", () => {
    const controller = createController();
    const observation = controller.getObservation();

    assert.equal(getAutomaticDelay("play", observation), 850);
    assert.equal(getAutomaticDelay("play", observation, "normal"), 850);
    assert.equal(getAutomaticDelay("continueTrick", observation, "normal"), 1600);
});

test("Slow game speed doubles automatic delays", () => {
    const controller = createController();
    const observation = controller.getObservation();

    assert.equal(getAutomaticDelay("play", observation, "slow"), 1700);
    assert.equal(getAutomaticDelay("continueTrick", observation, "slow"), 3200);
});

test("Fast game speed halves automatic delays", () => {
    const controller = createController();
    const observation = controller.getObservation();

    assert.equal(getAutomaticDelay("play", observation, "fast"), 425);
    assert.equal(getAutomaticDelay("continueTrick", observation, "fast"), 800);
});

test("Card effects and automatic waits share the game speed scale", () => {
    for (const [speed, unit, playDelay, reviewDelay] of [["slow", 600, 1700, 5000], ["normal", 300, 850, 2500], ["fast", 150, 425, 1250]])
    {
        assert.equal(scaleDuration(850, speed), playDelay);
        assert.equal(getAnimationDuration(1, speed), unit);
        assert.equal(getAnimationDuration(getTrickAnimationUnits(false), speed), 4 * unit);
        assert.equal(getAnimationDuration(getTrickAnimationUnits(true), speed), 7 * unit);
        assert.equal(getAnimationDuration(CARD_PLAY_UNITS + MARRIAGE_ANIMATION_UNITS, speed), 3 * unit);
        assert.equal(getAnimationDuration(TRUMP_ANIMATION_UNITS, speed), unit);

        const observation = { ...createController().getObservation(), lastTrick: { remainingTalon: [{ suit: SUITS.SPADES, rank: RANKS.ACE }] } };
        assert.equal(getAutomaticDelay("continueTrick", observation, speed), reviewDelay);
        assert.equal(getAutomaticDelay("play", { ...observation, lastMarriage: { kind: "ace" } }, speed), scaleDuration(1600, speed));
    }
});

test("Deal timing counts overlapping flights from one start", () => {
    assert.deepEqual(["slow", "normal", "fast"].map(speed => getDealDuration(24, speed)), [4050, 2025, 1013]);
    assert.deepEqual([0, 1, 2, 3].map(index => getAnimationDuration(index * DEAL_INTERVAL_UNITS, "fast")), [0, 38, 75, 113]);
});

test("Game speed affects important event delays", () => {
    const controller = createController();
    const observation = { ...controller.getObservation(), lastPlayPenalized: true };

    assert.equal(getAutomaticDelay("cut", observation, "slow"), 3200);
    assert.equal(getAutomaticDelay("cut", observation, "normal"), 1600);
    assert.equal(getAutomaticDelay("cut", observation, "fast"), 800);
});

test("Game speed calculation does not modify game state", () => {
    const controller = createController();
    const before = controller.getObservation();

    getAutomaticDelay("play", before, "slow");
    getAutomaticDelay("play", before, "normal");
    getAutomaticDelay("play", before, "fast");

    assert.deepEqual(controller.getObservation(), before);
});

test("Motion-free automation keeps the action pace and public reading intervals", () => {
    const observation = createController().getObservation();
    const delay = (action, changes = {}, speed = "normal") => getAutomaticDelay(action, { ...observation, ...changes }, speed, false);

    assert.equal(delay("cut"), 900);
    assert.equal(delay("deal"), 700);
    assert.equal(delay("handReview"), 450);
    assert.equal(delay("exchange", { selectedTalonIndex: 1, visibleTalon: [{ suit: SUITS.SPADES, rank: RANKS.ACE }] }), 1000);
    assert.equal(delay("contract"), 900);
    assert.equal(delay("play", {}, "fast"), 425);
    assert.equal(delay("play", { lastMarriage: { kind: "ace" } }), 1600);
    assert.equal(delay("cut", { lastChallenge: { confirmed: true } }), 1600);
    assert.equal(delay("cut", { lastPlayPenalized: true }, "slow"), 3200);
    assert.equal(delay("continueTrick", { lastTrick: { remainingTalon: [] } }), 1600);
    assert.equal(delay("continueTrick", { lastTrick: { remainingTalon: [{ suit: SUITS.SPADES, rank: RANKS.ACE }] } }), 1600);
    assert.equal(delay("deal", { lastCut: { outcome: 0 } }, "fast"), 1400);
    assert.equal(delay("cut", { lastCut: { outcome: 1 } }, "fast"), 1400);
    assert.equal(delay("cut", { lastCut: { outcome: 2 } }, "fast"), 2400);
});

test("Bot thinking overlaps transfers without skipping hand review or delaying a completed transfer twice", () => {
    const observation = createController().getObservation();
    for (const speed of ["slow", "normal", "fast"]) {
        const elapsed = getAnimationDuration(1, speed);
        assert.equal(getAutomaticDelay("contract", observation, speed, true, elapsed), scaleDuration(900, speed) - elapsed);
        assert.equal(getAutomaticDelay("exchange", observation, speed, true, elapsed), scaleDuration(1000, speed) - elapsed);
        assert.equal(getAutomaticDelay("exchange", observation, speed, true, scaleDuration(1050, speed)), 0);
        assert.equal(getAutomaticDelay("handReview", observation, speed, true, elapsed), scaleDuration(450, speed));
        assert.equal(getAutomaticDelay("exchange", observation, speed, false, elapsed), scaleDuration(1000, speed));
    }
});

test("Talon transfer staggers on the common speed scale without extending the automatic exchange delay", () => {
    assert.equal(getTalonTransferDuration(2, "normal"), 375);
    assert.equal(getTalonTransferDuration(3, "normal"), 450);
    assert.equal(getTalonTransferDuration(3, "slow"), 900);
    assert.equal(getTalonTransferDuration(3, "fast"), 225);

    const observation = createController().getObservation();
    assert.equal(getAutomaticDelay("exchange", observation, "normal", true), 1000);
    assert.equal(getAutomaticDelay("exchange", observation, "normal", false), 1000);
});

test("Browser setup defaults to four and describes the hands and talons that are actually dealt", () => {
    assert.equal(DEFAULT_PLAYER_COUNT, 4);

    for (const playerCount of [2, 3, 4]) {
        const controller = createExchangeController(playerCount);
        const observation = controller.getObservation();
        const summary = TABLE_DISTRIBUTION[playerCount];

        assert.equal(observation.players.filter(player => player.handSize === summary.hand).length, summary.active);
        assert.equal(observation.players.some(player => player.handSize === 0), summary.dealer);
        assert.deepEqual(observation.talonCounts.filter(Boolean), Array(summary.talons).fill(summary.talonSize));
    }
});

test("Hand interactions use the observed legal moves, and DangerZone still requires confirmation", () => {
    const observation = createController().getObservation();
    const card = { suit: SUITS.HEARTS, rank: RANKS.ACE };
    const playing = {
        ...observation,
        phase: GAME_PHASES.PLAYING,
        currentPlayerId: observation.playerId,
        hand: [card],
        actions: { ...observation.actions, legalMoves: [card], marriageMoves: [card] }
    };

    const available = getHandInteraction(playing);
    assert.equal(available.canPlay, true);
    assert.deepEqual([...available.legalCardIds], [getCardId(card)]);
    assert.deepEqual([...available.marriageCardIds], [getCardId(card)]);
    assert.equal(getHandInteraction({ ...playing, currentPlayerId: 1 }).canPlay, false);
    assert.equal(getHandInteraction({ ...playing, phase: GAME_PHASES.BIDDING }).canPlay, false);
    assert.equal(getHandInteraction({ ...playing, resignationPlayerId: observation.playerId }).canPlay, false);
    assert.equal(getHandInteraction({ ...playing, lastTrick: { cards: [{ playerId: observation.playerId, card }], remainingTalon: [], winnerId: observation.playerId, points: 11 } }).canPlay, false);

    const danger = getHandInteraction({ ...playing, rules: { ...playing.rules, enableDangerZone: true } });
    assert.equal(danger.dangerZone, true);
    assert.equal(danger.legalCardIds, null);
    assert.deepEqual(playing.hand, [card]);
});

test("Marriage highlights follow the active game's penalty modes", () => {
    const observation = createController().getObservation();
    for (const enablePenalties of [true, false]) {
        for (const enableDangerZone of [true, false]) {
            for (const allowBidBluff of [true, false]) {
                const rules = { ...observation.rules, enablePenalties, enableDangerZone, allowBidBluff };
                const hand = getHandInteraction({ ...observation, rules });
                assert.equal(hand.allowMarriageHighlights, !enablePenalties || (!enableDangerZone && !allowBidBluff));
            }
        }
    }
});

test("History keeps confirmed bids in order without changing older unread observations", () => {
    const controller = createBiddingController();
    const before = controller.getObservation();
    const cursor = controller.getEventCursor();
    const update = runAutomaticAction(controller, "bid");
    assert.equal(update.batch.sequence, cursor + 1);
    assert.deepEqual(update.batch.events, [{ kind: "bidRaised", playerId: 1, amount: 105 }]);
    assert.equal(before.notices.at(-1).kind, "opening");
    assert.deepEqual(update.observation.notices.map(item => item.kind), ["attempt", "cut", "dealt", "opening", "bid"]);
    assert.equal(update.batch.notices, undefined);
    assert.throws(() => controller.raise(110));
    assert.equal(controller.getEventCursor(), cursor + 1);
    assert.deepEqual(controller.getObservation(), update.observation);
    update.observation.notices[0].value = 999;
    assert.equal(controller.getObservation().notices[0].value, 0);
});

test("Public history omits private card data and does not turn milestones into alerts", () => {
    const card = { rank: 3, suit: 1 };
    const events = [
        { kind: "talonTaken", playerId: 2, talonIndex: 1, count: 2 },
        { kind: "cardsExchanged", playerId: 2, recipients: [{ playerId: 0, count: 1, card }] },
        { kind: "contractDeclared", playerId: 2, amount: 140 },
        { kind: "cardPlayed", playerId: 2, card },
        { kind: "marriageDeclared", playerId: 2, marriage: { kind: "suit", suit: 0, points: 100 } },
        { kind: "trumpChanged", playerId: 2, suit: 0 },
        { kind: "trickCompleted", winnerId: 0, points: 0, cards: [card] },
        { kind: "remainingTalonRevealed", winnerId: 0, points: 16, cards: [card] }
    ];
    const records = getHistoryNotices({ roundNumber: 2, dealAttempt: 3, events, notices: [{ kind: "bolt", roundNumber: 2, dealAttempt: 3, playerId: 2, value: 1, hand: [card] }] });
    assert.deepEqual(records, [
        ["talon", 2, 2], ["exchange", 2, 1], ["contract", 2, 140], ["marriage", 2, 100],
        ["trump", 2, 0], ["trick", 0, 0], ["remainingTalon", 0, 16], ["bolt", 2, 1]
    ].map(([kind, playerId, value]) => ({ kind, playerId, value, roundNumber: 2, dealAttempt: 3 })));
    assert.deepEqual(records.filter(isAlert), [records.at(-1)]);
    assert.equal(isPersonalNotice(records.at(-1), 2), true);
    assert.equal(isPersonalNotice(records.at(-1), 0), false);
});
