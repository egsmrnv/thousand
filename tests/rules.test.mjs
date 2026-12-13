import assert from 'node:assert/strict';
import test from 'node:test';
import { GAME_PHASES, MIN_HAND_POINTS, RANKS, SUITS } from '../src/engine/constants.ts';
import { createDeck, validateDeck } from '../src/engine/deck.ts';
import { getCardsPoints, getCardsPointsWithMarriages } from '../src/engine/cards.ts';
import { createGameRules } from '../src/engine/settings.ts';
import { createGame, canRequestRedeal, getHandRedealReasons } from '../src/engine/engine.ts';
import { canRaiseBid, getMaxBid } from '../src/engine/bidding.ts';
import { getLegalMoves, canDeclareMarriage } from '../src/engine/tricks.ts';
import { roundPoints } from '../src/engine/scoring.ts';
import { applyScoreReset } from '../src/engine/state.ts';

const { NINE, JACK, QUEEN, KING, TEN, ACE } = RANKS;
const { HEARTS, CLUBS, SPADES, DIAMONDS } = SUITS;
const card = (suit, rank) => ({ suit, rank });

// Make a distinct card of the next suit for each occurrence of a rank.
function hand(ranks) {
    const counts = new Map();
    return ranks.map(rank => {
        const suit = counts.get(rank) ?? 0;
        assert.ok(suit < 4);
        counts.set(rank, suit + 1);
        return card(suit, rank);
    });
}

for (const [count, points, ranks, allowed] of [
    [3, 13, [NINE, NINE, NINE, KING, KING, QUEEN, JACK], true],
    [3, 14, [NINE, NINE, NINE, KING, KING, QUEEN, QUEEN], false],
    [2, 27, [NINE, NINE, NINE, JACK, JACK, QUEEN, QUEEN, QUEEN, KING, TEN], true],
    [2, 28, [NINE, NINE, NINE, JACK, JACK, QUEEN, QUEEN, KING, KING, TEN], false],
    [2, 31, [NINE, NINE, NINE, NINE, JACK, JACK, QUEEN, KING, TEN, TEN], true],
    [3, 29, [JACK, JACK, JACK, JACK, TEN, ACE, NINE], true]
]) {
    test(`redeal: ${points} points in a ${ranks.length}-card hand`, () => {
        const game = createGame(count);
        game.phase = GAME_PHASES.DEALING;
        game.players[0].hand = hand(ranks);
        assert.equal(getCardsPoints(game.players[0].hand), points);
        assert.equal(canRequestRedeal(game, 0), allowed);
    });
}

test('hand redeal reasons include both rank and low-point conditions', () => {
    const cards = hand([NINE, NINE, NINE, NINE, JACK, JACK, QUEEN]);
    assert.deepEqual(getHandRedealReasons(cards, 3), {
        points: getCardsPoints(cards),
        minPoints: MIN_HAND_POINTS,
        lowPoints: true,
        fourNines: true,
        fourJacks: false
    });
});

test('all cards are distinct; a duplicate invalidates the deck', () => {
    const deck = createDeck();
    assert.ok(validateDeck(deck));
    assert.equal(getCardsPoints(deck), 120);
    deck[1] = deck[0];
    assert.equal(validateDeck(deck), false);
});

test('ordinary and ace marriages affect the justified bid independently', () => {
    const cards = hand([ACE, ACE, ACE, ACE, KING, QUEEN]);
    assert.equal(getMaxBid(cards), 420);
    assert.equal(getMaxBid(cards, createGameRules({ allowAceMarriage: false })), 220);
    assert.equal(getCardsPointsWithMarriages(cards), 351);
});

test('320/325 bluff boundary, justified raise, step and both enabling flags', () => {
    for (const allowBidBluff of [false, true]) for (const enablePenalties of [false, true]) {
        const game = createGame(3, createGameRules({ allowBidBluff, enablePenalties }));
        game.phase = GAME_PHASES.BIDDING;
        game.currentPlayerId = 1;
        game.bidding = { currentBid: 315, highestBidderId: 0, passedPlayerIds: [], hasRaised: true, challengeOpen: false };
        assert.equal(canRaiseBid(game, 1, 320), allowBidBluff && enablePenalties);
        game.bidding.currentBid = 320;
        assert.equal(canRaiseBid(game, 1, 325), false);
        game.players[1].hand = hand([ACE, ACE, ACE, ACE, KING, QUEEN, NINE]);
        assert.equal(canRaiseBid(game, 1, 325), true);
        assert.equal(canRaiseBid(game, 1, 330), false);
    }
});

test('follow suit before beating; trump and overtake switches', () => {
    const cards = [card(HEARTS, NINE), card(SPADES, ACE), card(CLUBS, JACK)];
    const lead = card(HEARTS, TEN);
    assert.deepEqual(getLegalMoves(cards, HEARTS, lead, SPADES, false), [cards[0]]);
    for (const mustTrump of [false, true]) for (const mustBeat of [false, true]) {
        const moves = getLegalMoves(cards.slice(1), HEARTS, lead, SPADES, false,
            createGameRules({ mustTrump, mustBeat }));
        assert.deepEqual(moves, mustTrump || mustBeat ? [cards[1]] : cards.slice(1));
    }
});

test('a marriage requires a lead, a complete pair and optionally a prior trick', () => {
    const pair = [card(DIAMONDS, KING), card(DIAMONDS, QUEEN)];
    assert.equal(canDeclareMarriage(pair, pair[0], true, true), true);
    assert.equal(canDeclareMarriage(pair, pair[0], false, true), false);
    assert.equal(canDeclareMarriage(pair, pair[0], true, false), false);
    assert.equal(canDeclareMarriage(pair, pair[0], true, false, createGameRules({ requireTrickBeforeMarriage: false })), true);
});

test('rounding ties down, positive zero and exact score resets', () => {
    for (const [raw, rounded] of [[0, 0], [2, 0], [3, 5], [62.5, 60], [62.6, 65], [107, 105]])
        assert.equal(roundPoints(raw), rounded);
    for (const score of [-555, 555]) {
        assert.equal(applyScoreReset(score, true), 0);
        assert.equal(applyScoreReset(score, false), score);
        assert.equal(applyScoreReset(score + 5, true), score + 5);
    }
});
