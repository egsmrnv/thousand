import assert from "node:assert/strict";
import test from "node:test";

import {
    GAME_PHASES, SUITS, RANKS, BARREL_SCORE,
    getCardId, getPlayerLegalMoves, canPlayCard, canDeclareMarriageOnPlay,
    declareContract, scoreRound
} from "thousand-game";

import {
    getBotProfile, createPlayerObservation, evaluateTrickMove,
    getTrickMoveEvaluations, chooseTrickDecision, chooseRandomDecision,
    chooseBotDecision, applyBotDecision
} from "../src/bots/index.ts";

import { takeWinningTalon, finishExchange } from "./fixtures.mjs";

// ##############
// Test helpers.
// Вспомогательные функции.
// ##############

const careful = getBotProfile("virgo");
const balanced = getBotProfile("libra");
const risky = getBotProfile("ophiuchus");
const card = (suit, rank) => ({ suit, rank });
const heart = rank => card(SUITS.HEARTS, rank);
const club = rank => card(SUITS.CLUBS, rank);
const spade = rank => card(SUITS.SPADES, rank);

function playingGame(count = 3, rules = {}) {
    const game = takeWinningTalon(count, rules);
    const owner = finishExchange(game);
    declareContract(game, owner.id, 100);
    return game;
}

// (!) Synthetic observations isolate the heuristic, not engine legality.
function observation(hand, played = [], options = {}) {
    const game = playingGame(options.count ?? 3, options.rules);
    const original = createPlayerObservation(game, game.currentPlayerId);
    const opponents = original.players.filter(player => player.isActive && player.playerId !== original.playerId);

    return {
        ...original,
        hand,
        trump: options.trump ?? original.trump,
        currentTrick: played.map((card, i) => ({ playerId: opponents[i].playerId, card })),
        players: original.players.map(player => player.playerId === original.playerId
            ? { ...player, handSize: hand.length, tricksWon: 1, ...options.player }
            : player),
        actions: {
            ...original.actions,
            legalMoves: options.legalMoves ?? hand,
            marriageMoves: options.marriageMoves ?? []
        }
    };
}

// ##############
// Trick security and card preservation.
// Надёжность взятки и сохранение карт.
// ##############

test("last player takes a guaranteed trick with the weaker sufficient card", () => {
    const ace = heart(RANKS.ACE);
    const ten = heart(RANKS.TEN);
    const obs = observation([ace, ten], [heart(RANKS.JACK), heart(RANKS.KING)]);

    assert.equal(evaluateTrickMove(obs, careful, ten).security, 1);
    assert.deepEqual(chooseTrickDecision(obs, careful), {
        kind: "playCard", card: ten, declareMarriage: false
    });
});

test("a losing card has zero trick security", () => {
    const nine = heart(RANKS.NINE);
    const obs = observation([nine, heart(RANKS.JACK)], [heart(RANKS.ACE)]);
    assert.equal(evaluateTrickMove(obs, balanced, nine).security, 0);
});

test("an unavoidable loss prefers discarding a cheaper card", () => {
    const nine = heart(RANKS.NINE);
    const jack = heart(RANKS.JACK);
    const obs = observation([jack, nine], [heart(RANKS.ACE), heart(RANKS.TEN)]);
    assert.deepEqual(chooseTrickDecision(obs, careful).card, nine);
});

test("known stronger cards are excluded from potential threats", () => {
    const king = heart(RANKS.KING);
    const obs = observation([king, heart(RANKS.ACE), heart(RANKS.TEN)], [heart(RANKS.JACK)]);
    const result = evaluateTrickMove(obs, careful, king);
    assert.equal(result.remainingPlayers, 1);
    assert.equal(result.threatCount, 0);
    assert.equal(result.security, 1);
});

test("risk reduces the discount for a contested trick", () => {
    const king = heart(RANKS.KING);
    const obs = observation([king, club(RANKS.NINE)], [heart(RANKS.JACK)]);
    const low = evaluateTrickMove(obs, careful, king);
    const high = evaluateTrickMove(obs, risky, king);
    assert.equal(low.threatCount, 2);
    assert.equal(high.threatCount, 2);
    assert.ok(high.security > low.security);
    assert.ok(high.security < 1);
});

test("a trump can beat a non-trump ace", () => {
    const nine = spade(RANKS.NINE);
    const obs = observation([nine, club(RANKS.NINE)], [heart(RANKS.ACE), heart(RANKS.TEN)], {
        trump: { suit: SUITS.SPADES, playerId: 0 }
    });
    assert.equal(evaluateTrickMove(obs, careful, nine).security, 1);
});

test("strategy does not consider cards outside legal moves", () => {
    const allowed = heart(RANKS.NINE);
    const obs = observation([allowed, club(RANKS.ACE)], [heart(RANKS.ACE)], { legalMoves: [allowed] });
    assert.deepEqual(chooseTrickDecision(obs, risky).card, allowed);
    assert.throws(() => evaluateTrickMove(obs, risky, club(RANKS.ACE)), /Illegal trick candidate/);
});

// ##############
// Marriage evaluation.
// Оценка марьяжей.
// ##############

test("a standard marriage is scored immediately and changes the effective trump", () => {
    const king = heart(RANKS.KING);
    const queen = heart(RANKS.QUEEN);
    const obs = observation([king, queen, club(RANKS.ACE)], [], {
        marriageMoves: [king, queen], trump: { suit: SUITS.SPADES, playerId: 0 }
    });
    const result = evaluateTrickMove(obs, balanced, king, true);
    assert.equal(result.marriageBonus, 100);
    assert.equal(result.marriageLoss, 0);
    assert.equal(result.effectiveTrump, SUITS.HEARTS);
    assert.equal(chooseTrickDecision(obs, balanced).declareMarriage, true);
});

test("a non-declared marriage incurs a preservation cost", () => {
    const king = heart(RANKS.KING);
    const queen = heart(RANKS.QUEEN);
    const ace = club(RANKS.ACE);
    const obs = observation([king, queen, ace], [], { player: { tricksWon: 0 } });
    assert.equal(evaluateTrickMove(obs, careful, king).marriageLoss, 60);
    assert.deepEqual(chooseTrickDecision(obs, careful).card, ace);
    assert.throws(() => evaluateTrickMove(obs, careful, king, true), /Illegal marriage candidate/);
});

test("Ace marriage does not change the effective trump", () => {
    const aces = Object.values(SUITS).map(suit => card(suit, RANKS.ACE));
    const obs = observation([...aces, club(RANKS.NINE)], [], {
        rules: { allowAceMarriage: true }, marriageMoves: aces,
        trump: { suit: SUITS.SPADES, playerId: 0 }
    });
    const result = evaluateTrickMove(obs, risky, aces[0], true);
    assert.equal(result.marriageBonus, 200);
    assert.equal(result.marriageLoss, 0);
    assert.equal(result.effectiveTrump, SUITS.SPADES);
    assert.equal(chooseTrickDecision(obs, risky).declareMarriage, true);
});

// ##############
// Contract, bolt and talon priorities.
// Приоритет заказа, болтов и прикупа.
// ##############

test("contract priority is removed after reaching the contract", () => {
    const ace = heart(RANKS.ACE);
    const hand = [ace, club(RANKS.NINE)];
    const before = observation(hand, [], { player: { roundPoints: 99 } });
    const after = observation(hand, [], { player: { roundPoints: 100 } });
    assert.equal(evaluateTrickMove(before, balanced, ace).contractPriority, 1.25);
    assert.equal(evaluateTrickMove(after, balanced, ace).contractPriority, 1);
});

test("avoiding a third bolt raises the value of the first trick", () => {
    const ace = heart(RANKS.ACE);
    const hand = [ace, club(RANKS.NINE)];
    const base = observation(hand, [], { rules: { enableBolts: true }, player: { tricksWon: 0, bolts: 0 } });
    const third = observation(hand, [], { rules: { enableBolts: true }, player: { tricksWon: 0, bolts: 2 } });
    assert.equal(evaluateTrickMove(third, careful, ace).leadValue - evaluateTrickMove(base, careful, ace).leadValue, 8);
});

test("a barrel player receives no bolt incentive", () => {
    const ace = heart(RANKS.ACE);
    const obs = observation([ace, club(RANKS.NINE)], [], {
        rules: { enableBolts: true }, player: { totalPoints: BARREL_SCORE, tricksWon: 0, bolts: 2 }
    });
    assert.equal(evaluateTrickMove(obs, balanced, ace).leadValue, 4);
});

test("last trick in a two-player game receives an estimated talon value", () => {
    const ace = heart(RANKS.ACE);
    const final = observation([ace], [heart(RANKS.TEN)], { count: 2 });
    const earlier = observation([ace, club(RANKS.NINE)], [heart(RANKS.TEN)], { count: 2 });
    assert.equal(evaluateTrickMove(final, balanced, ace).talonValue, 10);
    assert.equal(evaluateTrickMove(earlier, balanced, ace).talonValue, 0);
    assert.equal(evaluateTrickMove(final, balanced, ace).preservationCost, 0);
});

// ##############
// Strategy routing and integration.
// Выбор стратегии и интеграционные проверки.
// ##############

test("trick evaluations are deterministic and do not mutate observation", () => {
    const game = playingGame();
    const obs = createPlayerObservation(game, game.currentPlayerId);
    const before = structuredClone(obs);
    assert.deepEqual(getTrickMoveEvaluations(obs, balanced), getTrickMoveEvaluations(obs, balanced));
    assert.deepEqual(obs, before);
});

test("easy profiles retain random play and higher levels use trick evaluation", () => {
    const game = playingGame();
    const obs = createPlayerObservation(game, game.currentPlayerId);
    const easy = getBotProfile("cancer");
    assert.deepEqual(chooseBotDecision(obs, easy, "turn", () => 0.5), chooseRandomDecision(obs, easy, "turn", () => 0.5));
    for (const profile of [balanced, risky])
        assert.deepEqual(chooseBotDecision(obs, profile, "turn", () => 0.5), chooseTrickDecision(obs, profile));
});

for (const count of [2, 3, 4])
{
    test(`heuristic bots complete legal tricks at a ${count}-player table`, () => {
        const game = playingGame(count, { enableDangerZone: true, enablePenalties: true });
        let moves = 0;

        while (game.phase === GAME_PHASES.PLAYING)
        {
            assert.ok(++moves <= 24, "Round did not finish.");
            const playerId = game.currentPlayerId;
            const before = structuredClone(game);
            const obs = createPlayerObservation(game, playerId);
            const decision = chooseBotDecision(obs, risky, "turn", () => 0.5);

            assert.deepEqual(game, before);
            assert.equal(decision.kind, "playCard");
            assert.ok(getPlayerLegalMoves(game, playerId).some(card => getCardId(card) === getCardId(decision.card)));
            assert.equal(canPlayCard(game, playerId, decision.card), true);
            if (decision.declareMarriage)
                assert.equal(canDeclareMarriageOnPlay(game, playerId, decision.card), true);

            const result = applyBotDecision(game, playerId, decision);
            assert.equal(result.kind, "play");
            assert.equal(result.result.outcome, 0);
        }

        assert.equal(game.phase, GAME_PHASES.SCORING);
        assert.equal(moves, count === 2 ? 22 : 24);
        assert.equal(game.players.reduce((sum, player) => sum + player.tricksWon, 0), count === 2 ? 11 : 8);
        assert.equal(scoreRound(game).roundNumber, 1);
    });
}