import assert from "node:assert/strict";
import test from "node:test";

import {
    SUITS,
    RANKS,
    GAME_PHASES,
    createGame,
    createGameRules,
    startRound,
    startBidding
} from "thousand-game";

import {
    BOT_IDS,
    getBotProfile,
    createPlayerObservation,
    countMissingStrongerCards,
    evaluateCardStrength,
    evaluateHand,
    getBiddingPlan,
    assessBidChallenge,
    chooseBiddingDecision,
    chooseChallengeDecision,
    chooseRandomDecision,
    chooseBotDecision,
    applyBotDecision
} from "../src/bots/index.ts";

import { dealWithTalon } from "./fixtures.mjs";

// ##############
// Test helpers.
// Вспомогательные функции.
// ##############

function card(suit, rank) {
    return { suit, rank };
}

const strongHand = [
    card(SUITS.HEARTS, RANKS.ACE),
    card(SUITS.HEARTS, RANKS.TEN),
    card(SUITS.HEARTS, RANKS.KING),
    card(SUITS.HEARTS, RANKS.QUEEN),
    card(SUITS.DIAMONDS, RANKS.ACE),
    card(SUITS.DIAMONDS, RANKS.TEN),
    card(SUITS.CLUBS, RANKS.ACE)
];

const weakHand = [
    card(SUITS.HEARTS, RANKS.JACK),
    card(SUITS.HEARTS, RANKS.NINE),
    card(SUITS.DIAMONDS, RANKS.JACK),
    card(SUITS.DIAMONDS, RANKS.NINE),
    card(SUITS.CLUBS, RANKS.JACK),
    card(SUITS.CLUBS, RANKS.NINE),
    card(SUITS.SPADES, RANKS.NINE)
];

const fourAces = Object.values(SUITS).map(
    suit => card(suit, RANKS.ACE)
);

function createBiddingGame(overrides = {}) {
    const game = createGame(
        3,
        createGameRules(overrides),
        () => 0
    );

    startRound(game);
    dealWithTalon(game);
    startBidding(game);

    return game;
}

function biddingObservation(hand, overrides = {}) {
    const game = createBiddingGame(overrides);

    const observation = createPlayerObservation(
        game,
        game.currentPlayerId
    );

    // (!) Controlled observation for strategy unit tests.
    // > These synthetic hands are not submitted to the engine.
    return {
        ...observation,
        hand: hand
    };
}

// ##############
// Card strength tests.
// Тесты силы карт.
// ##############

test("an ace has no missing stronger cards", () => {
    const ace = card(SUITS.HEARTS, RANKS.ACE);

    assert.equal(
        countMissingStrongerCards(ace, [ace]),
        0
    );
});

test("a ten becomes a control card when its ace is owned", () => {
    const ten = card(SUITS.HEARTS, RANKS.TEN);
    const ace = card(SUITS.HEARTS, RANKS.ACE);

    assert.equal(
        countMissingStrongerCards(ten, [ten]),
        1
    );

    assert.equal(
        countMissingStrongerCards(ten, [ten, ace]),
        0
    );

    assert.equal(
        evaluateCardStrength(ten, [ten, ace], 3),
        1
    );
});

test("low cards are evaluated below high control cards", () => {
    const nine = card(SUITS.HEARTS, RANKS.NINE);
    const ace = card(SUITS.HEARTS, RANKS.ACE);

    assert.ok(
        evaluateCardStrength(nine, [nine], 3) <
        evaluateCardStrength(ace, [ace], 3)
    );
});

test("non-control cards receive different weights by table size", () => {
    const ten = card(SUITS.HEARTS, RANKS.TEN);

    assert.ok(
        evaluateCardStrength(ten, [ten], 2) >
        evaluateCardStrength(ten, [ten], 3)
    );
});

// ##############
// Hand evaluation tests.
// Тесты оценки руки.
// ##############

test("strong hands are evaluated above weak hands", () => {
    const strong = evaluateHand(strongHand, 3);
    const weak = evaluateHand(weakHand, 3);

    assert.ok(
        strong.estimatedPoints > weak.estimatedPoints
    );

    assert.ok(
        strong.controlCards > weak.controlCards
    );

    assert.equal(strong.cardPoints, 60);
    assert.equal(strong.aceCount, 3);
    assert.equal(strong.tenCount, 2);
    assert.equal(strong.controlCards, 7);
});

test("hand evaluation detects standard marriages", () => {
    const evaluation = evaluateHand(strongHand, 3);

    assert.deepEqual(
        evaluation.marriages,
        [SUITS.HEARTS]
    );

    assert.equal(evaluation.marriagePoints, 100);
    assert.equal(evaluation.justifiedLimit, 220);
});

test("hand evaluation respects the Ace marriage rule", () => {
    const enabled = evaluateHand(
        fourAces,
        3,
        createGameRules({ allowAceMarriage: true })
    );

    const disabled = evaluateHand(
        fourAces,
        3,
        createGameRules({ allowAceMarriage: false })
    );

    assert.equal(enabled.hasAceMarriage, true);
    assert.equal(enabled.marriagePoints, 200);
    assert.equal(enabled.justifiedLimit, 320);

    assert.equal(disabled.hasAceMarriage, false);
    assert.equal(disabled.marriagePoints, 0);
    assert.equal(disabled.justifiedLimit, 120);
});

test("requiring a prior trick reduces the Ace marriage estimate", () => {
    const required = evaluateHand(
        fourAces,
        3,
        createGameRules({
            allowAceMarriage: true,
            requireTrickBeforeMarriage: true
        })
    );

    const notRequired = evaluateHand(
        fourAces,
        3,
        createGameRules({
            allowAceMarriage: true,
            requireTrickBeforeMarriage: false
        })
    );

    assert.ok(
        required.estimatedMarriagePoints <
        notRequired.estimatedMarriagePoints
    );
});

test("empty hand receives a zero estimated result", () => {
    const evaluation = evaluateHand([], 3);

    assert.equal(evaluation.cardPoints, 0);
    assert.equal(evaluation.estimatedTricks, 0);
    assert.equal(evaluation.estimatedPoints, 0);
});

test("hand evaluation does not modify the hand", () => {
    const hand = structuredClone(strongHand);
    const before = structuredClone(hand);

    evaluateHand(hand, 3);

    assert.deepEqual(hand, before);
});

test("estimated points remain within theoretical limits", () => {
    for (const hand of [strongHand, weakHand, fourAces])
    {
        const evaluation = evaluateHand(hand, 3);

        assert.ok(evaluation.estimatedCardPoints >= 0);
        assert.ok(evaluation.estimatedCardPoints <= 120);

        assert.ok(
            evaluation.estimatedMarriagePoints <=
            evaluation.marriagePoints
        );

        assert.ok(
            evaluation.estimatedPoints <=
            evaluation.justifiedLimit
        );
    }
});

// ##############
// Strategic bidding tests.
// Тесты интеллектуальной торговли.
// ##############

test("risk increases the target bid", () => {
    const observation = biddingObservation(strongHand);

    const careful = getBiddingPlan(
        observation,
        getBotProfile("virgo")
    );

    const risky = getBiddingPlan(
        observation,
        getBotProfile("leo")
    );

    assert.equal(
        risky.targetBid - careful.targetBid,
        20
    );
});

test("a strong hand raises an available justified bid", () => {
    const observation = biddingObservation(strongHand);

    const decision = chooseBiddingDecision(
        observation,
        getBotProfile("virgo"),
        () => 0.99
    );

    assert.deepEqual(decision, {
        kind: "raiseBid",
        amount: 105
    });
});

test("a weak hand passes despite an available raise", () => {
    const observation = biddingObservation(weakHand);

    const decision = chooseBiddingDecision(
        observation,
        getBotProfile("virgo"),
        () => 0
    );

    assert.deepEqual(decision, {
        kind: "passBid"
    });
});

test("strategic bidding respects an unavailable raise", () => {
    const original = biddingObservation(strongHand);

    const observation = {
        ...original,
        actions: {
            ...original.actions,
            nextBid: null
        }
    };

    const decision = chooseBiddingDecision(
        observation,
        getBotProfile("ophiuchus"),
        () => 0
    );

    assert.deepEqual(decision, {
        kind: "passBid"
    });
});

// ##############
// Bluff strategy tests.
// Тесты стратегии блефа.
// ##############

test("bluffing is unavailable when disabled by rules", () => {
    const observation = biddingObservation(
        strongHand,
        { allowBidBluff: false }
    );

    const plan = getBiddingPlan(
        observation,
        getBotProfile("ophiuchus")
    );

    assert.equal(plan.bluffLimit, null);
});

test("bluffing requires enabled penalties", () => {
    const observation = biddingObservation(
        strongHand,
        {
            allowBidBluff: true,
            enablePenalties: false
        }
    );

    const plan = getBiddingPlan(
        observation,
        getBotProfile("ophiuchus")
    );

    assert.equal(plan.bluffLimit, null);
});

test("bluff level zero prevents unjustified raises", () => {
    const hand = [
        ...fourAces,
        card(SUITS.HEARTS, RANKS.TEN),
        card(SUITS.DIAMONDS, RANKS.TEN),
        card(SUITS.CLUBS, RANKS.TEN)
    ];

    const original = biddingObservation(hand, {
        allowAceMarriage: false,
        allowBidBluff: true,
        enablePenalties: true
    });

    const observation = {
        ...original,

        bidding: {
            ...original.bidding,
            currentBid: 120
        },

        actions: {
            ...original.actions,
            nextBid: 125
        }
    };

    const honest = chooseBiddingDecision(
        observation,
        getBotProfile("aquarius"),
        () => 0
    );

    const bluffer = chooseBiddingDecision(
        observation,
        getBotProfile("ophiuchus"),
        () => 0
    );

    assert.deepEqual(honest, {
        kind: "passBid"
    });

    assert.deepEqual(bluffer, {
        kind: "raiseBid",
        amount: 125
    });
});

test("strategic bluff limit never exceeds 320", () => {
    const observation = biddingObservation(
        strongHand,
        {
            allowBidBluff: true,
            enablePenalties: true
        }
    );

    const plan = getBiddingPlan(
        observation,
        getBotProfile("ophiuchus")
    );

    assert.ok(
        plan.bluffLimit === null ||
        plan.bluffLimit <= 320
    );
});

// ##############
// Challenge strategy tests.
// Тесты интеллектуального оспаривания.
// ##############

test("a mathematically impossible bid is challenged", () => {
    const hand = [
        card(SUITS.HEARTS, RANKS.KING),
        card(SUITS.DIAMONDS, RANKS.KING),
        card(SUITS.CLUBS, RANKS.KING),
        card(SUITS.HEARTS, RANKS.ACE),
        card(SUITS.HEARTS, RANKS.NINE),
        card(SUITS.DIAMONDS, RANKS.NINE),
        card(SUITS.CLUBS, RANKS.NINE)
    ];

    const original = biddingObservation(hand, {
        allowBidBluff: true,
        enablePenalties: true
    });

    const observation = {
        ...original,

        bidding: {
            ...original.bidding,
            currentBid: 165,
            challengeOpen: true
        },

        actions: {
            ...original.actions,
            canChallenge: true
        }
    };

    const assessment = assessBidChallenge(observation);

    assert.equal(
        assessment.opponentBidUpperBound,
        160
    );

    assert.equal(assessment.impossible, true);

    assert.deepEqual(
        chooseChallengeDecision(
            observation,
            () => 0.99
        ),
        { kind: "challengeBid" }
    );
});

test("a bid requiring no marriages is never challenged", () => {
    const original = biddingObservation(weakHand, {
        allowBidBluff: true,
        enablePenalties: true
    });

    const observation = {
        ...original,

        bidding: {
            ...original.bidding,
            currentBid: 120,
            challengeOpen: true
        },

        actions: {
            ...original.actions,
            canChallenge: true
        }
    };

    assert.deepEqual(
        chooseChallengeDecision(observation, () => 0),
        { kind: "skip" }
    );
});

test("challenge strategy respects a closed challenge window", () => {
    const observation = biddingObservation(strongHand);

    assert.deepEqual(
        chooseChallengeDecision(observation, () => 0),
        { kind: "skip" }
    );
});

test("opponent marriage estimate respects hand capacity", () => {
    const observation = biddingObservation(weakHand);

    const assessment = assessBidChallenge(observation);

    // (!) Seven cards cannot contain four standard marriages
    // > or an Ace marriage and two standard marriages.
    // Best possible: four Aces + a heart marriage = 300.
    assert.equal(
        assessment.opponentBidUpperBound,
        420
    );
});

// ##############
// Strategy selection tests.
// Тесты выбора стратегии.
// ##############

test("easy bots preserve the original random strategy", () => {
    const observation = biddingObservation(strongHand);
    const profile = getBotProfile("cancer");

    const expected = chooseRandomDecision(
        observation,
        profile,
        "turn",
        () => 0.99
    );

    const actual = chooseBotDecision(
        observation,
        profile,
        "turn",
        () => 0.99
    );

    assert.deepEqual(actual, expected);
});

test("normal and hard bots use hand evaluation", () => {
    const observation = biddingObservation(strongHand);

    for (const id of ["libra", "virgo"])
    {
        const decision = chooseBotDecision(
            observation,
            getBotProfile(id),
            "turn",
            () => 0.99
        );

        assert.deepEqual(decision, {
            kind: "raiseBid",
            amount: 105
        });
    }
});

test("unimplemented phases fall back to random strategy", () => {
    const game = createGame(3, undefined, () => 0);

    startRound(game);

    const observation = createPlayerObservation(
        game,
        game.currentPlayerId
    );

    const profile = getBotProfile("ophiuchus");

    assert.deepEqual(
        chooseBotDecision(
            observation,
            profile,
            "turn",
            () => 0.5
        ),
        chooseRandomDecision(
            observation,
            profile,
            "turn",
            () => 0.5
        )
    );
});

// ##############
// Bidding integration tests.
// Интеграционные тесты торговли.
// ##############

test("every bot profile completes legal bidding through the engine", () => {
    for (const botId of BOT_IDS)
    {
        const game = createBiddingGame({
            allowBidBluff: false
        });

        const profile = getBotProfile(botId);

        let steps = 0;

        while (game.phase === GAME_PHASES.BIDDING)
        {
            assert.ok(++steps < 300);

            const playerId = game.currentPlayerId;

            const observation = createPlayerObservation(
                game,
                playerId
            );

            const decision = chooseBotDecision(
                observation,
                profile,
                "turn",
                () => 0.5
            );

            assert.ok(
                decision.kind === "raiseBid" ||
                decision.kind === "passBid"
            );

            applyBotDecision(
                game,
                playerId,
                decision
            );
        }

        assert.equal(
            game.phase,
            GAME_PHASES.EXCHANGING
        );
    }
});

test("strategic decisions do not modify the game", () => {
    const game = createBiddingGame();

    const before = structuredClone(game);

    const observation = createPlayerObservation(
        game,
        game.currentPlayerId
    );

    chooseBotDecision(
        observation,
        getBotProfile("ophiuchus"),
        "turn",
        () => 0
    );

    assert.deepEqual(game, before);
});