
import assert from "node:assert/strict";
import test from "node:test";

import {
    GAME_PHASES,
    SUITS,
    RANKS,
    BARREL_SCORE,
    getCardId,
    getActivePlayers,
    getPlayerLegalMoves,
    canExchangeCards,
    canDeclareContract,
    createGame,
    createGameRules,
    startRound,
    startBidding,
    passBid,
    declareContract,
    playCard,
    scoreRound
} from "thousand-game";

import {
    getBotProfile,
    createPlayerObservation,
    evaluateGiftCost,
    getExchangePlan,
    shouldRequestTalonRedeal,
    chooseExchangeDecision,
    getContractPlan,
    chooseContractDecision,
    assessResignation,
    chooseResignationDecision,
    chooseRandomDecision,
    chooseBotDecision,
    applyBotDecision
} from "../src/bots/index.ts";

import {
    dealWithTalon,
    takeWinningTalon,
    finishExchange
} from "./fixtures.mjs";

// ##############
// Test helpers.
// Вспомогательные функции.
// ##############

function card(suit, rank) {
    return { suit, rank };
}

function observe(game) {
    return createPlayerObservation(
        game,
        game.currentPlayerId
    );
}

const careful = getBotProfile("virgo");
const balanced = getBotProfile("libra");
const risky = getBotProfile("ophiuchus");

const strongHand = [
    card(SUITS.HEARTS, RANKS.ACE),
    card(SUITS.HEARTS, RANKS.TEN),
    card(SUITS.HEARTS, RANKS.KING),
    card(SUITS.HEARTS, RANKS.QUEEN),

    card(SUITS.DIAMONDS, RANKS.ACE),
    card(SUITS.DIAMONDS, RANKS.TEN),

    card(SUITS.CLUBS, RANKS.ACE),
    card(SUITS.CLUBS, RANKS.TEN)
];

const weakHand = Object.values(SUITS).flatMap(
    suit => [
        card(suit, RANKS.JACK),
        card(suit, RANKS.NINE)
    ]
);

function createExchangeGame(count = 3, overrides = {}) {
    return takeWinningTalon(count, {
        allowRedeal: false,
        ...overrides
    });
}

function createContractGame(count = 3, overrides = {}) {
    const game = createExchangeGame(count, overrides);

    finishExchange(game);

    return game;
}

function replaceScore(observation, totalPoints) {
    return {
        ...observation,

        players: observation.players.map(player =>
            player.playerId === observation.playerId
                ? { ...player, totalPoints }
                : player
        )
    };
}

function createContractObservation(totalPoints = 0) {
    const game = createContractGame();

    const observation = replaceScore(
        observe(game),
        totalPoints
    );

    // (!) Synthetic observation for model testing only.
    return {
        ...observation,
        hand: strongHand,

        actions: {
            ...observation.actions,
            minContract: totalPoints === BARREL_SCORE ? 120 : 100,
            maxContract: 220
        }
    };
}

function createResignationObservation() {
    const game = createContractGame();

    declareContract(
        game,
        game.currentPlayerId,
        100
    );

    // (!) Synthetic observation; not submitted to the engine.
    return {
        ...observe(game),
        hand: weakHand
    };
}

// ##############
// Gift evaluation tests.
// Тесты стоимости передачи.
// ##############

test("expensive cards have a higher gift cost", () => {
    const ace = card(SUITS.HEARTS, RANKS.ACE);
    const nine = card(SUITS.HEARTS, RANKS.NINE);

    assert.ok(
        evaluateGiftCost(ace, [ace, nine]) >
        evaluateGiftCost(nine, [ace, nine])
    );
});

test("a missing marriage partner increases gift cost", () => {
    const king = card(SUITS.HEARTS, RANKS.KING);
    const queen = card(SUITS.HEARTS, RANKS.QUEEN);

    const protectedCost = evaluateGiftCost(
        king,
        [king, queen]
    );

    const exposedCost = evaluateGiftCost(
        king,
        [king]
    );

    assert.equal(protectedCost, 2);
    assert.equal(exposedCost, 12);
});

// ##############
// Talon selection tests.
// Тесты выбора прикупа.
// ##############

test("two-player bot selects either closed talon", () => {
    const game = createGame(2, undefined, () => 0);

    startRound(game);
    dealWithTalon(game);
    startBidding(game);

    passBid(game, game.currentPlayerId);

    const observation = observe(game);

    assert.deepEqual(
        chooseExchangeDecision(
            observation, balanced, () => 0
        ),
        { kind: "takeTalon", index: 0 }
    );

    assert.deepEqual(
        chooseExchangeDecision(
            observation, balanced, () => 0.99
        ),
        { kind: "takeTalon", index: 1 }
    );
});

// ##############
// Exchange strategy tests.
// Тесты стратегии обмена.
// ##############

test("exchange strategy preserves a valuable marriage", () => {
    const game = createExchangeGame();

    const observation = {
        ...observe(game),

        hand: [
            ...strongHand,
            card(SUITS.SPADES, RANKS.JACK),
            card(SUITS.SPADES, RANKS.NINE)
        ]
    };

    const plan = getExchangePlan(observation);

    assert.equal(plan.remainingHand.length, 8);

    assert.ok(
        plan.evaluation.marriages.includes(SUITS.HEARTS)
    );

    assert.equal(plan.evaluation.marriagePoints, 100);

    assert.ok(
        plan.transfers.every(
            transfer => transfer.card.suit === SUITS.SPADES
        )
    );
});

test("exchange strategy preserves the Ace marriage when valuable", () => {
    const game = createExchangeGame(3, {
        allowAceMarriage: true
    });

    const observation = {
        ...observe(game),

        hand: [
            ...Object.values(SUITS).map(
                suit => card(suit, RANKS.ACE)
            ),

            card(SUITS.HEARTS, RANKS.TEN),
            card(SUITS.HEARTS, RANKS.KING),
            card(SUITS.HEARTS, RANKS.QUEEN),

            card(SUITS.DIAMONDS, RANKS.TEN),

            card(SUITS.SPADES, RANKS.JACK),
            card(SUITS.SPADES, RANKS.NINE)
        ]
    };

    const plan = getExchangePlan(observation);

    assert.equal(plan.evaluation.hasAceMarriage, true);

    assert.equal(
        plan.remainingHand.filter(
            card => card.rank === RANKS.ACE
        ).length,
        4
    );
});

test("exchange planning is deterministic and does not modify observation", () => {
    const game = createExchangeGame();

    const observation = observe(game);

    const before = structuredClone(observation);

    const first = getExchangePlan(observation);
    const second = getExchangePlan(observation);

    assert.deepEqual(first, second);
    assert.deepEqual(observation, before);
});

test("exchange plan does not expose mutable game references", () => {
    const game = createExchangeGame();

    const before = structuredClone(game);

    const plan = getExchangePlan(observe(game));

    plan.remainingHand[0].rank = 999;
    plan.transfers[0].card.rank = 999;

    assert.deepEqual(game, before);
});

for (const count of [2, 3, 4])
{
    test(`strategic exchange is legal at a ${count}-player table`, () => {
        const game = createExchangeGame(count);

        const playerId = game.currentPlayerId;
        const before = structuredClone(game);

        const decision = chooseExchangeDecision(
            observe(game),
            balanced,
            () => 0
        );

        assert.equal(decision.kind, "exchangeCards");

        assert.deepEqual(game, before);

        assert.equal(
            decision.transfers.length,
            count === 2 ? 1 : 2
        );

        const cardIds = decision.transfers.map(
            transfer => getCardId(transfer.card)
        );

        assert.equal(
            new Set(cardIds).size,
            cardIds.length
        );

        assert.equal(
            canExchangeCards(
                game,
                playerId,
                decision.transfers
            ),
            true
        );

        applyBotDecision(game, playerId, decision);

        assert.equal(game.phase, GAME_PHASES.CONTRACT);

        for (const player of getActivePlayers(game))
        {
            assert.equal(
                player.hand.length,
                count === 2 ? 11 : 8
            );
        }
    });
}

// ##############
// Talon redeal strategy tests.
// Тесты стратегии пересдачи по прикупу.
// ##############

test("unavailable talon redeal is never requested", () => {
    const game = createExchangeGame();

    const observation = observe(game);

    const plan = getExchangePlan(observation);

    assert.equal(
        shouldRequestTalonRedeal(
            observation, careful, plan
        ),
        false
    );
});

test("a weak available exchange plan may trigger a redeal", () => {
    const game = createExchangeGame();

    const original = observe(game);

    const observation = {
        ...original,

        actions: {
            ...original.actions,
            canRequestTalonRedeal: true
        }
    };

    const originalPlan = getExchangePlan(observation);

    const plan = {
        ...originalPlan,

        evaluation: {
            ...originalPlan.evaluation,
            estimatedPoints: 90
        }
    };

    assert.equal(
        shouldRequestTalonRedeal(
            observation, careful, plan
        ),
        true
    );

    assert.equal(
        shouldRequestTalonRedeal(
            observation, risky, plan
        ),
        false
    );
});

test("the last banana is preserved for a sufficiently playable hand", () => {
    const game = createExchangeGame();

    const original = observe(game);

    const observation = {
        ...original,

        rules: {
            ...original.rules,
            enableBananas: true
        },

        players: original.players.map(player =>
            player.playerId === original.playerId
                ? { ...player, bananasRemaining: 1 }
                : player
        ),

        actions: {
            ...original.actions,
            canRequestTalonRedeal: true
        }
    };

    const originalPlan = getExchangePlan(observation);

    const plan = {
        ...originalPlan,

        evaluation: {
            ...originalPlan.evaluation,
            estimatedPoints: 90
        }
    };

    assert.equal(
        shouldRequestTalonRedeal(
            observation, careful, plan
        ),
        false
    );
});

// ##############
// Contract planning tests.
// Тесты планирования заказа.
// ##############

test("risk increases the target contract", () => {
    const observation = createContractObservation();

    const low = getContractPlan(observation, careful);
    const high = getContractPlan(observation, risky);

    assert.equal(high.riskBonus - low.riskBonus, 20);

    assert.ok(
        high.targetContract >= low.targetContract
    );
});

test("a weak hand cannot reduce the mandatory contract", () => {
    const original = createContractObservation();

    const observation = {
        ...original,
        hand: weakHand
    };

    const decision = chooseContractDecision(
        observation,
        careful
    );

    assert.deepEqual(decision, {
        kind: "declareContract",
        amount: 100
    });
});

test("contract strategy does not exceed the engine maximum", () => {
    const original = createContractObservation();

    const observation = {
        ...original,

        actions: {
            ...original.actions,
            maxContract: 110
        }
    };

    const decision = chooseContractDecision(
        observation,
        risky
    );

    assert.equal(decision.amount, 110);
});

test("a forced contract remains valid after marriage loss", () => {
    const original = createContractObservation();

    const observation = {
        ...original,
        hand: weakHand,

        actions: {
            ...original.actions,
            minContract: 180,
            maxContract: 180
        }
    };

    assert.deepEqual(
        chooseContractDecision(observation, careful),
        {
            kind: "declareContract",
            amount: 180
        }
    );
});

test("a bot on the barrel selects the minimum contract", () => {
    const observation = createContractObservation(
        BARREL_SCORE
    );

    const decision = chooseContractDecision(
        observation,
        risky
    );

    assert.equal(decision.amount, 120);
});

test("the smallest contract reaching the barrel is preferred", () => {
    const observation = createContractObservation(770);

    const decision = chooseContractDecision(
        observation,
        risky
    );

    assert.equal(decision.amount, 110);
});

test("contract strategy avoids an unnecessary score reset", () => {
    const original = createContractObservation(450);

    const observation = {
        ...original,

        rules: {
            ...original.rules,
            enableScoreReset: true
        },

        actions: {
            ...original.actions,
            minContract: 100,
            maxContract: 105
        }
    };

    assert.equal(
        chooseContractDecision(
            observation, risky
        ).amount,
        100
    );
});

test("contract strategy respects disabled score reset", () => {
    const original = createContractObservation(450);

    const observation = {
        ...original,

        rules: {
            ...original.rules,
            enableScoreReset: false
        },

        actions: {
            ...original.actions,
            minContract: 100,
            maxContract: 105
        }
    };

    assert.equal(
        chooseContractDecision(
            observation, risky
        ).amount,
        105
    );
});

for (const count of [2, 3, 4])
{
    test(`strategic contract is legal at a ${count}-player table`, () => {
        const game = createContractGame(count);

        const playerId = game.currentPlayerId;
        const before = structuredClone(game);

        const decision = chooseContractDecision(
            observe(game),
            risky
        );

        assert.equal(
            canDeclareContract(
                game,
                playerId,
                decision.amount
            ),
            true
        );

        assert.deepEqual(game, before);

        applyBotDecision(game, playerId, decision);

        assert.equal(game.phase, GAME_PHASES.PLAYING);

        assert.equal(
            game.contract.amount,
            decision.amount
        );
    });
}

// ##############
// Resignation strategy tests.
// Тесты стратегии росписи.
// ##############

test("a sufficiently weak contract may be resigned", () => {
    const observation = createResignationObservation();

    const assessment = assessResignation(
        observation,
        careful
    );

    assert.equal(assessment.shouldResign, true);

    assert.deepEqual(
        chooseResignationDecision(observation, careful),
        { kind: "resignContract" }
    );
});

test("a strong hand does not trigger resignation", () => {
    const observation = {
        ...createResignationObservation(),
        hand: strongHand
    };

    assert.deepEqual(
        chooseResignationDecision(observation, careful),
        { kind: "skip" }
    );
});

test("resignation avoids pushing an opponent onto the barrel", () => {
    const original = createResignationObservation();

    const opponent = original.players.find(
        player => player.playerId !== original.playerId
    );

    const observation = {
        ...original,

        players: original.players.map(player =>
            player.playerId === opponent.playerId
                ? { ...player, totalPoints: 850 }
                : player
        )
    };

    const assessment = assessResignation(
        observation,
        careful
    );

    assert.equal(assessment.createsBarrelThreat, true);
    assert.equal(assessment.shouldResign, false);
});

test("resignation is avoided when guaranteed payouts are excessive", () => {
    const original = createResignationObservation();

    const observation = {
        ...original,

        contract: {
            ...original.contract,
            amount: 150
        }
    };

    const assessment = assessResignation(
        observation,
        careful
    );

    assert.equal(assessment.opponentPayout, 75);
    assert.equal(assessment.excessivePayout, true);
    assert.equal(assessment.shouldResign, false);
});

test("resignation payout rounds exact halfway values down", () => {
    const original = createResignationObservation();

    const observation = {
        ...original,

        contract: {
            ...original.contract,
            amount: 125
        }
    };

    const assessment = assessResignation(
        observation,
        careful
    );

    assert.equal(assessment.opponentPayout, 60);
});

test("risk of the third bolt lowers the resignation threshold", () => {
    const original = createResignationObservation();

    const observation = {
        ...original,

        rules: {
            ...original.rules,
            enableBolts: true
        },

        players: original.players.map(player =>
            player.playerId === original.playerId
                ? { ...player, bolts: 2 }
                : player
        )
    };

    const assessment = assessResignation(
        observation,
        careful
    );

    assert.equal(assessment.boltRisk, true);
    assert.equal(assessment.threshold, 10);
});

test("resignation is unavailable on the barrel", () => {
    const game = createContractGame();

    const player = game.players.find(
        player => player.id === game.currentPlayerId
    );

    // (!) Controlled engine fixture.
    player.totalPoints = BARREL_SCORE;

    declareContract(game, player.id, 120);

    const observation = observe(game);

    assert.equal(observation.actions.canResign, false);

    assert.deepEqual(
        chooseResignationDecision(observation, careful),
        { kind: "skip" }
    );
});

test("resignation is unavailable after the first card", () => {
    const game = createContractGame();

    const playerId = game.currentPlayerId;

    declareContract(game, playerId, 100);

    const card = getPlayerLegalMoves(
        game,
        playerId
    )[0];

    playCard(game, playerId, card);

    const observation = createPlayerObservation(
        game,
        playerId
    );

    assert.deepEqual(
        chooseResignationDecision(observation, careful),
        { kind: "skip" }
    );
});

// ##############
// Strategy routing tests.
// Тесты выбора стратегии.
// ##############

test("easy bots preserve random exchange behaviour", () => {
    const game = createExchangeGame();

    const observation = observe(game);

    const profile = getBotProfile("cancer");

    assert.deepEqual(
        chooseBotDecision(
            observation, profile, "turn", () => 0.5
        ),

        chooseRandomDecision(
            observation, profile, "turn", () => 0.5
        )
    );
});

test("normal and hard bots use strategic exchange", () => {
    const game = createExchangeGame();

    const observation = observe(game);

    for (const profile of [balanced, risky])
    {
        assert.deepEqual(
            chooseBotDecision(
                observation, profile, "turn", () => 0.5
            ),

            chooseExchangeDecision(
                observation, profile, () => 0.5
            )
        );
    }
});

test("normal and hard bots use strategic contracts", () => {
    const game = createContractGame();

    const observation = observe(game);

    for (const profile of [balanced, risky])
    {
        assert.deepEqual(
            chooseBotDecision(
                observation, profile, "turn", () => 0.5
            ),

            chooseContractDecision(
                observation, profile
            )
        );
    }
});

test("normal and hard bots use strategic resignation", () => {
    const observation = createResignationObservation();

    for (const profile of [balanced, risky])
    {
        assert.deepEqual(
            chooseBotDecision(
                observation, profile, "resignation", () => 0.5
            ),

            chooseResignationDecision(
                observation, profile
            )
        );
    }
});

// ##############
// Complete round integration tests.
// Интеграционные тесты полной раздачи.
// ##############

for (const count of [2, 3, 4])
{
    test(`strategic bots complete a ${count}-player round`, () => {
        const game = createGame(
            count,
            createGameRules({
                allowRedeal: false,
                allowBidBluff: false
            }),
            () => 0
        );

        startRound(game);
        dealWithTalon(game);
        startBidding(game);

        let steps = 0;

        while (game.phase !== GAME_PHASES.SCORING)
        {
            assert.ok(
                ++steps < 300,
                "Round did not finish."
            );

            const playerId = game.currentPlayerId;

            assert.notEqual(playerId, null);

            const observation = observe(game);

            const decision = chooseBotDecision(
                observation,
                balanced,
                "turn",
                () => 0.5
            );

            assert.notEqual(decision.kind, "skip");

            applyBotDecision(game, playerId, decision);
        }

        const result = scoreRound(game);

        assert.equal(result.roundNumber, 1);
        assert.equal(result.players.length, count);

        assert.equal(
            game.players.reduce(
                (sum, player) => sum + player.tricksWon,
                0
            ),
            count === 2 ? 11 : 8
        );
    });
}