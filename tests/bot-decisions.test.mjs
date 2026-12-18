import assert from "node:assert/strict";
import test from "node:test";

import {
    GAME_PHASES,
    SUITS,
    RANKS,
    createGame,
    createGameRules,
    startRound,
    dealRound,
    startBidding,
    passBid,
    raiseBid,
    getActivePlayers,
    getMinContract,
    getMaxBid,
    getPlayerLegalMoves,
    getCardId,
    declareContract,
    playCard,
    scoreRound
} from "thousand-game";

import {
    createBotSession,
    getBotProfile,
    createPlayerObservation,
    chooseRandomDecision,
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

/**
 * Deterministic random source for reproducible tests.
 */
function seededRandom(seed) {
    let state = seed >>> 0;

    return () => {
        state = (
            Math.imul(state, 1664525) + 1013904223
        ) >>> 0;

        return state / 4294967296;
    };
}

function decide(
    game,
    playerId,
    botId = "libra",
    stage = "turn",
    random = () => 0
) {
    return chooseRandomDecision(
        createPlayerObservation(game, playerId),
        getBotProfile(botId),
        stage,
        random
    );
}

// ##############
// Random decision tests.
// Тесты случайных решений.
// ##############

test("random bot selects a valid cut count", () => {
    const game = createGame(3, undefined, () => 0);

    startRound(game);

    const playerId = game.currentPlayerId;

    const first = decide(
        game, playerId, "libra", "turn", () => 0
    );

    const last = decide(
        game, playerId, "libra", "turn", () => 0.999999
    );

    assert.deepEqual(first, {
        kind: "cut",
        count: 1
    });

    assert.deepEqual(last, {
        kind: "cut",
        count: 23
    });
});

test("random strategy rejects invalid random samples", () => {
    const game = createGame(3, undefined, () => 0);

    startRound(game);

    for (const sample of [-1, 1, NaN, Infinity])
    {
        assert.throws(() => {
            decide(
                game,
                game.currentPlayerId,
                "libra",
                "turn",
                () => sample
            );
        });
    }
});

test("random bot does not act outside its turn", () => {
    const game = createGame(3, undefined, () => 0);

    startRound(game);

    const opponent = game.players.find(
        player => player.id !== game.currentPlayerId
    );

    assert.throws(() => {
        decide(game, opponent.id);
    }, /not the bot's turn/);
});

test("choosing a decision does not modify the game", () => {
    const game = createGame(3, undefined, () => 0);

    startRound(game);

    const before = structuredClone(game);

    decide(game, game.currentPlayerId);

    assert.deepEqual(game, before);
});

// ##############
// Bidding personality tests.
// Тесты характера при торговле.
// ##############

test("risk affects the probability of raising a justified bid", () => {
    const game = createGame(3, undefined, () => 0);

    startRound(game);
    dealWithTalon(game);
    startBidding(game);

    const playerId = game.currentPlayerId;

    const careful = decide(
        game, playerId, "virgo", "turn", () => 0.40
    );

    const risky = decide(
        game, playerId, "leo", "turn", () => 0.40
    );

    assert.deepEqual(careful, {
        kind: "passBid"
    });

    assert.deepEqual(risky, {
        kind: "raiseBid",
        amount: 105
    });
});

test("a bot with bluff level zero never selects a bluff", () => {
    const game = createGame(
        3,
        createGameRules({
            allowBidBluff: true,
            enablePenalties: true
        }),
        () => 0
    );

    startRound(game);
    dealWithTalon(game);
    startBidding(game);

    const original = createPlayerObservation(
        game,
        game.currentPlayerId
    );

    // (!) Isolate a controlled strategy scenario.
    const observation = {
        ...original,

        hand: [
            {
                suit: SUITS.HEARTS,
                rank: RANKS.ACE
            }
        ],

        actions: {
            ...original.actions,
            nextBid: 125
        }
    };

    assert.equal(
        getMaxBid(observation.hand, observation.rules),
        120
    );

    const careful = chooseRandomDecision(
        observation,
        getBotProfile("virgo"),
        "turn",
        () => 0
    );

    const bluffer = chooseRandomDecision(
        observation,
        getBotProfile("ophiuchus"),
        "turn",
        () => 0
    );

    assert.deepEqual(careful, {
        kind: "passBid"
    });

    assert.deepEqual(bluffer, {
        kind: "raiseBid",
        amount: 125
    });
});

test("the strategy respects an unavailable raise", () => {
    const game = createGame(3, undefined, () => 0);

    startRound(game);
    dealWithTalon(game);
    startBidding(game);

    const original = createPlayerObservation(
        game,
        game.currentPlayerId
    );

    const observation = {
        ...original,
        actions: {
            ...original.actions,
            nextBid: null
        }
    };

    const decision = chooseRandomDecision(
        observation,
        getBotProfile("ophiuchus"),
        "turn",
        () => 0
    );

    assert.deepEqual(decision, {
        kind: "passBid"
    });
});

test("passed bots can challenge bids outside their turn", () => {
    const game = createGame(
        3,
        createGameRules({
            allowBidBluff: true,
            enablePenalties: true
        }),
        () => 0
    );

    startRound(game);
    dealWithTalon(game, [{ suit: SUITS.SPADES, rank: RANKS.TEN }]);
    startBidding(game);

    const passedId = game.currentPlayerId;

    passBid(game, passedId);
    for (let amount = 105; amount <= 125; amount += 5)
        raiseBid(game, game.currentPlayerId, amount);

    const decision = decide(
        game, passedId, "scorpio", "challenge"
    );

    assert.deepEqual(decision, {
        kind: "challengeBid"
    });

    const result = applyBotDecision(
        game,
        passedId,
        decision
    );

    assert.equal(result.kind, "challenge");
    assert.equal(result.confirmed, false);
    assert.equal(game.bidding.challengeOpen, false);
});

// ##############
// Talon and exchange tests.
// Тесты прикупа и обмена.
// ##############

test("random bot transfers unique cards to opponents", () => {
    const game = takeWinningTalon(4);

    const playerId = game.currentPlayerId;

    // Force exchange instead of a possible talon redeal.
    const decision = decide(
        game, playerId, "libra", "turn", () => 0.99
    );

    assert.equal(decision.kind, "exchangeCards");

    assert.equal(decision.transfers.length, 2);

    const recipients = decision.transfers.map(
        transfer => transfer.recipientId
    );

    const cardIds = decision.transfers.map(
        transfer => getCardId(transfer.card)
    );

    assert.equal(new Set(recipients).size, 2);
    assert.equal(new Set(cardIds).size, 2);

    assert.ok(!recipients.includes(playerId));
    assert.ok(!recipients.includes(game.dealerId));

    applyBotDecision(game, playerId, decision);

    assert.equal(game.phase, GAME_PHASES.CONTRACT);

    for (const player of getActivePlayers(game))
        assert.equal(player.hand.length, 8);
});

// ##############
// Contract and resignation tests.
// Тесты заказа и росписи.
// ##############

test("a low-risk bot selects the minimum contract", () => {
    const game = takeWinningTalon(3);
    const owner = finishExchange(game);

    const decision = decide(
        game, owner.id, "virgo", "turn", () => 0.99
    );

    assert.deepEqual(decision, {
        kind: "declareContract",
        amount: getMinContract(game, owner.id)
    });
});

test("random bot can resign an available contract", () => {
    const game = takeWinningTalon(3);
    const owner = finishExchange(game);

    declareContract(game, owner.id, 100);

    const decision = decide(
        game, owner.id, "cancer", "resignation", () => 0
    );

    assert.deepEqual(decision, {
        kind: "resignContract"
    });

    applyBotDecision(game, owner.id, decision);

    assert.equal(game.phase, GAME_PHASES.SCORING);
    assert.equal(game.contract.resigned, true);
});

test("skipping an optional decision preserves the game state", () => {
    const game = takeWinningTalon(3);
    const owner = finishExchange(game);

    declareContract(game, owner.id, 100);

    const before = structuredClone(game);

    const decision = decide(
        game, owner.id, "leo", "resignation", () => 0.99
    );

    assert.deepEqual(decision, {
        kind: "skip"
    });

    const result = applyBotDecision(
        game,
        owner.id,
        decision
    );

    assert.deepEqual(result, {
        kind: "skipped"
    });

    assert.deepEqual(game, before);
});

// ##############
// Card play tests.
// Тесты розыгрыша.
// ##############

test("random bot selects a legal card", () => {
    const game = takeWinningTalon(3);
    const owner = finishExchange(game);

    declareContract(game, owner.id, 100);

    const decision = decide(game, owner.id);

    assert.equal(decision.kind, "playCard");

    const legalMoves = getPlayerLegalMoves(
        game,
        owner.id
    );

    assert.ok(
        legalMoves.some(
            card => getCardId(card) === getCardId(decision.card)
        )
    );

    const result = applyBotDecision(
        game,
        owner.id,
        decision
    );

    assert.equal(result.kind, "play");
    assert.equal(result.result.outcome, 0);
    assert.equal(owner.hand.length, 7);
});

test("executor rejects a cut from the wrong player", () => {
    const game = createGame(3, undefined, () => 0);

    startRound(game);

    const before = structuredClone(game);

    assert.throws(() => {
        applyBotDecision(game, game.dealerId, {
            kind: "cut",
            count: 1
        });
    }, /cannot cut/);

    assert.deepEqual(game, before);
});

test("illegal bot moves do not trigger DangerZone penalties", () => {
    const game = takeWinningTalon(2, {
        enableDangerZone: true,
        enablePenalties: true
    });

    const owner = finishExchange(game);

    const opponent = getActivePlayers(game).find(
        player => player.id !== owner.id
    );

    declareContract(game, owner.id, 100);

    // (!) Controlled card-play fixture.
    owner.hand = [
        {
            suit: SUITS.HEARTS,
            rank: RANKS.KING
        }
    ];

    opponent.hand = [
        {
            suit: SUITS.HEARTS,
            rank: RANKS.ACE
        },
        {
            suit: SUITS.CLUBS,
            rank: RANKS.NINE
        }
    ];

    playCard(game, owner.id, owner.hand[0]);

    const before = structuredClone(game);

    assert.throws(() => {
        applyBotDecision(game, opponent.id, {
            kind: "playCard",
            card: opponent.hand[1],
            declareMarriage: false
        });
    }, /illegal card/);

    assert.deepEqual(game, before);
});

// ##############
// Full round integration tests.
// Интеграционные тесты полной раздачи.
// ##############

for (const count of [2, 3, 4])
{
    test(`random bots complete a round for ${count} players`, () => {
        // (!) Separate sources for dealing and bot decisions.
        const gameRandom = seededRandom(42);
        const botRandom = seededRandom(123);

        const game = createGame(
            count,
            createGameRules({
                allowRedeal: false,
                allowBidBluff: false
            }),
            gameRandom
        );

        startRound(game);

        let steps = 0;

        while (game.phase !== GAME_PHASES.SCORING)
        {
            assert.ok(++steps < 300, "Round did not finish.");

            switch (game.phase)
            {
                case GAME_PHASES.DEALING:
                {
                    dealRound(game);

                    for (const player of getActivePlayers(game))
                    {
                        const decision = decide(
                            game,
                            player.id,
                            "libra",
                            "handReview",
                            botRandom
                        );

                        assert.equal(decision.kind, "skip");
                    }

                    startBidding(game);
                    break;
                }

                case GAME_PHASES.CUTTING:
                case GAME_PHASES.BIDDING:
                case GAME_PHASES.EXCHANGING:
                case GAME_PHASES.CONTRACT:
                case GAME_PHASES.PLAYING:
                {
                    const playerId = game.currentPlayerId;

                    assert.notEqual(playerId, null);

                    const decision = decide(
                        game,
                        playerId,
                        "libra",
                        "turn",
                        botRandom
                    );

                    assert.notEqual(decision.kind, "skip");

                    applyBotDecision(
                        game,
                        playerId,
                        decision
                    );

                    break;
                }

                default:
                    assert.fail("Unexpected game phase.");
            }
        }

        const completedTricks = game.players.reduce(
            (sum, player) => sum + player.tricksWon,
            0
        );

        assert.equal(
            completedTricks,
            count === 2 ? 11 : 8
        );

        for (const player of game.players)
            assert.equal(player.hand.length, 0);

        const result = scoreRound(game);

        assert.equal(result.roundNumber, 1);
        assert.equal(result.players.length, count);

        assert.deepEqual(game.roundResult, result);
    });
}
test("mandatory turns reject skip and talon selection requires an explicit index", () => {
    const game = createGame(2, undefined, () => 0);
    startRound(game);
    let before = structuredClone(game);
    assert.throws(() => applyBotDecision(game, game.currentPlayerId, { kind: "skip" }));
    assert.deepEqual(game, before);

    dealWithTalon(game);
    startBidding(game);
    passBid(game, game.currentPlayerId);
    before = structuredClone(game);
    assert.throws(() => applyBotDecision(game, game.currentPlayerId, { kind: "takeTalon" }));
    assert.deepEqual(game, before);
});

test("session checks injected decisions and consumes optional invitations once", () => {
    const game = createGame(2, undefined, () => 0);
    startRound(game);
    const id = game.currentPlayerId;
    const session = createBotSession(game, [{ playerId: id, botId: "leo" }], () => 0, () => ({ kind: "skip" }));
    let before = structuredClone(game);
    assert.throws(() => session.decide(id, "turn"));
    assert.deepEqual(game, before);
    dealWithTalon(game);
    before = structuredClone(game);
    assert.deepEqual(session.decide(id, "handReview"), { kind: "skip" });
    assert.throws(() => session.decide(id, "handReview"));
    assert.deepEqual(game, before);
});
