import assert from "node:assert/strict";
import test from "node:test";

import {
    GAME_PHASES, SUITS, RANKS, getCardId, getActivePlayers,
    getMinContract, getPlayerLegalMoves, playCard, scoreRound
} from "thousand-game";

import {
    BOT_DIFFICULTIES, getBotProfile, createPlayerObservation,
    createCardMemory, rememberExchange, rememberCompletedTrick,
    withCardMemory, evaluateTrickMove, chooseBotDecision,
    chooseRandomDecision, chooseExchangeDecision, applyBotDecision
} from "../src/bots/index.ts";

import { takeWinningTalon, finishExchange } from "./fixtures.mjs";

// ##############
// Test helpers.
// Вспомогательные функции.
// ##############

const heart = rank => ({ suit: SUITS.HEARTS, rank });
const club = rank => ({ suit: SUITS.CLUBS, rank });
const spade = rank => ({ suit: SUITS.SPADES, rank });
const diamond = rank => ({ suit: SUITS.DIAMONDS, rank });
const play = (playerId, card) => ({ playerId, card });

// (!) Same personality, different difficulty isolates the effect of memory.
const normal = getBotProfile("libra");
const hard = { ...normal, difficulty: BOT_DIFFICULTIES.HARD };
const easy = { ...normal, difficulty: BOT_DIFFICULTIES.EASY };

function playingGame(count = 3) {
    const game = takeWinningTalon(count, { allowRedeal: false });
    const owner = finishExchange(game);
    applyBotDecision(game, owner.id, {
        kind: "declareContract", amount: getMinContract(game, owner.id)
    });
    return game;
}

// (!) Synthetic observations test the strategy without mutating engine state.
function scenario(hand, current = [], count = 3, trump = null) {
    const game = playingGame(count);
    const original = createPlayerObservation(game, game.currentPlayerId);
    const self = original.playerId;
    const opponents = original.players.filter(player => player.isActive && player.playerId !== self).map(player => player.playerId);
    const observation = {
        ...original,
        hand,
        currentTrick: current.map((card, i) => play(opponents[i], card)),
        trump: trump === null ? { suit: null, playerId: null } : { suit: trump, playerId: self },
        players: original.players.map(player => player.playerId === self
            ? { ...player, handSize: hand.length, tricksWon: 1 }
            : player),
        actions: { ...original.actions, legalMoves: hand, marriageMoves: [] }
    };
    return { observation, self, opponents, memory: createCardMemory(self, original.roundNumber) };
}

// ##############
// Memory and privacy.
// Память и приватность.
// ##############

test("new memory is empty, including a redeal at the same round number", () => {
    const initial = createCardMemory(0, 3);
    const next = rememberCompletedTrick(initial, [play(0, heart(RANKS.ACE)), play(1, heart(RANKS.KING))], null, true);
    assert.equal(next.playedCards.length, 2);
    assert.deepEqual(createCardMemory(0, 3), initial);
    assert.deepEqual(initial.playedCards, []);
});

test("completed tricks are recorded once and copied", () => {
    const cards = [play(0, heart(RANKS.ACE)), play(1, heart(RANKS.KING))];
    const original = createCardMemory(0, 1);
    const memory = rememberCompletedTrick(original, cards, null, true);
    assert.deepEqual(memory.playedCards, cards);
    assert.notEqual(memory.playedCards[0].card, cards[0].card);
    assert.throws(() => rememberCompletedTrick(memory, cards, null, true), /already recorded/);
    assert.deepEqual(original.playedCards, []);
});

test("failure to follow suit proves absence of the leading suit", () => {
    const memory = rememberCompletedTrick(createCardMemory(0, 1), [
        play(0, heart(RANKS.ACE)), play(1, club(RANKS.NINE)), play(2, heart(RANKS.KING))
    ], null, true);
    assert.deepEqual(memory.voidSuits, [{ playerId: 1, suit: SUITS.HEARTS }]);
});

test("off-suit non-trump discard proves absence of trump only when mandatory", () => {
    const cards = [play(0, heart(RANKS.ACE)), play(1, club(RANKS.NINE))];
    const mandatory = rememberCompletedTrick(createCardMemory(0, 1), cards, SUITS.SPADES, true);
    const optional = rememberCompletedTrick(createCardMemory(0, 1), cards, SUITS.SPADES, false);
    assert.deepEqual(mandatory.voidSuits, [
        { playerId: 1, suit: SUITS.HEARTS }, { playerId: 1, suit: SUITS.SPADES }
    ]);
    assert.deepEqual(optional.voidSuits, [{ playerId: 1, suit: SUITS.HEARTS }]);
});

test("playing trump does not prove that the player is void in trump", () => {
    const memory = rememberCompletedTrick(createCardMemory(0, 1), [
        play(0, heart(RANKS.ACE)), play(1, spade(RANKS.NINE))
    ], SUITS.SPADES, true);
    assert.deepEqual(memory.voidSuits, [{ playerId: 1, suit: SUITS.HEARTS }]);
});

test("void suits are not duplicated across tricks", () => {
    const memory = rememberCompletedTrick(createCardMemory(0, 1), [
        play(0, heart(RANKS.ACE)), play(1, club(RANKS.NINE))
    ], null, true);
    const next = rememberCompletedTrick(memory, [play(0, heart(RANKS.TEN)), play(1, club(RANKS.JACK))], null, true);
    assert.deepEqual(next.voidSuits, memory.voidSuits);
    assert.equal(next.playedCards.length, 4);
});

test("only the sender records exact exchange ownership", () => {
    const transfers = [
        { recipientId: 1, card: heart(RANKS.ACE) },
        { recipientId: 2, card: club(RANKS.KING) }
    ];
    const sender = rememberExchange(createCardMemory(0, 1), 0, transfers);
    const recipient = rememberExchange(createCardMemory(1, 1), 0, transfers);
    const other = rememberExchange(createCardMemory(2, 1), 0, transfers);
    assert.deepEqual(sender.knownOwners, transfers);
    assert.notEqual(sender.knownOwners[0].card, transfers[0].card);
    assert.deepEqual(recipient.knownOwners, []);
    assert.deepEqual(other.knownOwners, []);
});

test("Bot memory and public cut cards exclude unrelated nested data", () => {
    const game = takeWinningTalon(2);
    const privateData = { hand: game.players[1].hand };
    const revealed = game.cutting.revealedCard;
    game.cutting.revealedCard = { ...revealed, privateData };
    const observation = createPlayerObservation(game, 0);
    assert.deepEqual(observation.cutting.revealedCard, revealed);

    const transfer = { recipientId: 1, card: { ...heart(RANKS.ACE), privateData } };
    const memory = rememberExchange(createCardMemory(0, 1), 0, [transfer]);
    const trick = [play(0, { ...club(RANKS.KING), privateData }), play(1, club(RANKS.ACE))];
    const saved = rememberCompletedTrick(memory, trick, null, true);
    assert.deepEqual(saved.knownOwners, [{ recipientId: 1, card: heart(RANKS.ACE) }]);
    assert.deepEqual(saved.playedCards[0].card, club(RANKS.KING));
});

test("a played transferred card is removed from known owners", () => {
    const transfers = [
        { recipientId: 1, card: heart(RANKS.ACE) },
        { recipientId: 2, card: club(RANKS.KING) }
    ];
    const memory = rememberExchange(createCardMemory(0, 1), 0, transfers);
    const next = rememberCompletedTrick(memory, [
        play(1, heart(RANKS.ACE)), play(2, heart(RANKS.KING)), play(0, heart(RANKS.NINE))
    ], null, true);
    assert.deepEqual(next.knownOwners, [transfers[1]]);
    assert.equal(memory.knownOwners.length, 2);
});

test("memory attachment rejects a different player or round", () => {
    const { observation, self, opponents } = scenario([heart(RANKS.TEN)]);
    assert.throws(() => withCardMemory(observation, createCardMemory(opponents[0], observation.roundNumber)), /does not match/);
    assert.throws(() => withCardMemory(observation, createCardMemory(self, observation.roundNumber + 1)), /does not match/);
});

test("memory attached to observation is an independent snapshot", () => {
    const { observation, self, opponents, memory } = scenario([heart(RANKS.TEN)]);
    const saved = rememberCompletedTrick(memory, [play(self, club(RANKS.ACE)), play(opponents[0], club(RANKS.KING)), play(opponents[1], club(RANKS.QUEEN))], null, true);
    const before = structuredClone(saved);
    const attached = withCardMemory(observation, saved);
    attached.memory.playedCards[0].card.rank = 999;
    attached.memory.playedCards.length = 0;
    assert.deepEqual(saved, before);
    assert.equal("memory" in observation, false);
});

// ##############
// Memory-aware trick strategy.
// Стратегия розыгрыша с памятью.
// ##############

test("Hard excludes a spent ace while Normal ignores memory", () => {
    const ten = heart(RANKS.TEN);
    const { observation, self, opponents, memory } = scenario([ten, club(RANKS.ACE)], [heart(RANKS.JACK)]);
    const saved = rememberCompletedTrick(memory, [
        play(self, heart(RANKS.ACE)), play(opponents[0], heart(RANKS.QUEEN)), play(opponents[1], heart(RANKS.KING))
    ], null, true);
    const attached = withCardMemory(observation, saved);
    const baseline = evaluateTrickMove(attached, normal, ten);
    const strategic = evaluateTrickMove(attached, hard, ten);
    assert.equal(baseline.threatCount, 1);
    assert.equal(baseline.security, 0.8);
    assert.equal(strategic.threatCount, 0);
    assert.equal(strategic.security, 1);
    assert.ok(strategic.preservationCost > baseline.preservationCost);
    assert.deepEqual(evaluateTrickMove(observation, normal, ten), baseline);
});

test("Hard can select a different card when a stronger card has been played", () => {
    const ten = heart(RANKS.TEN);
    const ace = club(RANKS.ACE);
    const { observation, self, opponents, memory } = scenario([ten, ace]);
    const saved = rememberCompletedTrick(memory, [
        play(self, heart(RANKS.ACE)), play(opponents[0], heart(RANKS.KING)), play(opponents[1], heart(RANKS.QUEEN))
    ], null, true);
    const attached = withCardMemory(observation, saved);
    assert.deepEqual(chooseBotDecision(attached, normal, "turn", () => 0).card, ace);
    assert.deepEqual(chooseBotDecision(attached, hard, "turn", () => 0).card, ten);
});

test("Hard eliminates threats when the only remaining player is void in that suit", () => {
    const ten = heart(RANKS.TEN);
    const { observation, self, opponents, memory } = scenario([ten, club(RANKS.ACE)], [heart(RANKS.JACK)]);
    const saved = rememberCompletedTrick(memory, [
        play(opponents[0], heart(RANKS.NINE)), play(opponents[1], club(RANKS.NINE)), play(self, heart(RANKS.KING))
    ], null, true);
    assert.equal(evaluateTrickMove(withCardMemory(observation, saved), hard, ten).threatCount, 0);
    assert.equal(evaluateTrickMove(observation, hard, ten).threatCount, 1);
});

test("Hard excludes a known threat held by an opponent who already played", () => {
    const ten = heart(RANKS.TEN);
    const { observation, self, opponents, memory } = scenario([ten, club(RANKS.ACE)], [heart(RANKS.JACK)]);
    const saved = rememberExchange(memory, self, [
        { recipientId: opponents[0], card: heart(RANKS.ACE) },
        { recipientId: opponents[1], card: diamond(RANKS.NINE) }
    ]);
    const attached = withCardMemory(observation, saved);
    assert.equal(evaluateTrickMove(attached, hard, ten).threatCount, 0);
    assert.equal(evaluateTrickMove(attached, normal, ten).threatCount, 1);
});

test("Hard keeps a known threat held by a remaining opponent", () => {
    const ten = heart(RANKS.TEN);
    const { observation, self, opponents, memory } = scenario([ten, club(RANKS.ACE)], [heart(RANKS.JACK)]);
    const saved = rememberExchange(memory, self, [
        { recipientId: opponents[0], card: diamond(RANKS.NINE) },
        { recipientId: opponents[1], card: heart(RANKS.ACE) }
    ]);
    assert.equal(evaluateTrickMove(withCardMemory(observation, saved), hard, ten).threatCount, 1);
});

test("known leading-suit card prevents a hypothetical trump response", () => {
    const ten = heart(RANKS.TEN);
    const { observation, self, opponents, memory } = scenario([ten, club(RANKS.ACE)], [], 2, SUITS.SPADES);
    const saved = rememberExchange(memory, self, [{ recipientId: opponents[0], card: heart(RANKS.NINE) }]);
    assert.equal(evaluateTrickMove(observation, normal, ten).threatCount, 7);
    assert.equal(evaluateTrickMove(withCardMemory(observation, saved), hard, ten).threatCount, 1);
});

test("Hard falls back to baseline without memory; Easy remains random", () => {
    const { observation, memory } = scenario([heart(RANKS.TEN), club(RANKS.ACE)]);
    assert.deepEqual(chooseBotDecision(observation, hard, "turn", () => 0.5), chooseBotDecision(observation, normal, "turn", () => 0.5));
    const attached = withCardMemory(observation, memory);
    assert.deepEqual(chooseBotDecision(attached, easy, "turn", () => 0.5), chooseRandomDecision(observation, easy, "turn", () => 0.5));
});

// ##############
// Full round integration.
// Интеграция полной раздачи.
// ##############

for (const count of [2, 3, 4])
{
    test(`memory-aware bots complete a ${count}-player round`, () => {
        const game = takeWinningTalon(count, { allowRedeal: false, enableDangerZone: true, enablePenalties: true });
        const memories = new Map(game.players.map(player => [player.id, createCardMemory(player.id, game.roundNumber)]));
        const senderId = game.currentPlayerId;
        const exchange = chooseExchangeDecision(createPlayerObservation(game, senderId), hard, () => 0.5);
        assert.equal(exchange.kind, "exchangeCards");
        applyBotDecision(game, senderId, exchange);
        for (const [id, memory] of memories)
            memories.set(id, rememberExchange(memory, senderId, exchange.transfers));
        applyBotDecision(game, senderId, { kind: "declareContract", amount: getMinContract(game, senderId) });

        let steps = 0;
        let tricks = 0;
        while (game.phase === GAME_PHASES.PLAYING)
        {
            assert.ok(++steps <= 24);
            const playerId = game.currentPlayerId;
            const observation = withCardMemory(createPlayerObservation(game, playerId), memories.get(playerId));
            const before = structuredClone(game);
            // (!) One seat plays through the ordinary engine path, just like a human.
            const result = playerId === senderId
                ? playCard(game, playerId, getPlayerLegalMoves(game, playerId)[0])
                : (() => {
                    const decision = chooseBotDecision(observation, hard, "turn", () => 0.5);
                    assert.equal(decision.kind, "playCard");
                    assert.deepEqual(game, before);
                    const execution = applyBotDecision(game, playerId, decision);
                    assert.equal(execution.kind, "play");
                    return execution.result;
                })();
            assert.equal(result.outcome, 0);
            if (result.completedTrick !== null)
            {
                tricks++;
                for (const [id, memory] of memories)
                    memories.set(id, rememberCompletedTrick(memory, result.completedTrick.cards, game.trump.suit, game.rules.mustTrump));
            }
        }
        assert.equal(game.phase, GAME_PHASES.SCORING);
        assert.equal(tricks, count === 2 ? 11 : 8);
        for (const memory of memories.values())
        {
            const played = memory.playedCards.map(entry => getCardId(entry.card));
            assert.equal(played.length, tricks * getActivePlayers(game).length);
            assert.equal(new Set(played).size, played.length);
            assert.deepEqual(memory.knownOwners, []);
        }
        assert.equal(scoreRound(game).roundNumber, 1);
    });
}
