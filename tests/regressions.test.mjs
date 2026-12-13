import assert from 'node:assert/strict';
import test from 'node:test';
import {
    createGame, startRound, cutDeck,
    canExchangeCards, exchangeCards,
    challengeBid,
    declareContract, resignContract,
    canPlayCard, playCard,
    scoreRound,
    GAME_PHASES, RANKS, SUITS,
    createGameRules
} from 'thousand-game';
import { restartUnplayedRound } from '../src/engine/state.ts';
import { expectUnchanged, finishExchange, takeWinningTalon } from './fixtures.mjs';

test('createGame rejects unsupported table sizes at the entry point', () => {
    for (const count of [1, 5, 2.5, '3', null]) assert.throws(() => createGame(count));
});

test('a restart cannot create round zero', () => {
    const game = createGame(3);
    expectUnchanged(game, () => restartUnplayedRound(game), /restart/i);
});

test('rules accept only their own known boolean fields', () => {
    const overrides = Object.assign(Object.create({ enablePenalties: false }), { allowRedeal: false, extra: "metadata", mustTrump: undefined });
    const { rules } = createGame(3, overrides);
    assert.equal(rules.enablePenalties, true);
    assert.equal(rules.allowRedeal, false);
    assert.equal(rules.mustTrump, true);
    assert.equal("extra" in rules, false);
    assert.throws(() => createGame(3, { enablePenalties: "false" }), /Invalid game rule/);
});

test('malformed card transfers return false and the command preserves both hands', () => {
    const game = takeWinningTalon(2);
    const id = game.currentPlayerId;
    for (const transfers of [null, {}, [null], Array(1), [{ recipientId: 1 - id }]]) {
        assert.equal(canExchangeCards(game, id, transfers), false);
        expectUnchanged(game, () => exchangeCards(game, id, transfers), /Invalid card exchange/);
    }
});

test('a damaged contract cannot award points for resignation', () => {
    const game = takeWinningTalon(3);
    const player = finishExchange(game);
    declareContract(game, player.id, 100);
    resignContract(game, player.id);
    for (const amount of [-100, 95, 101, NaN, Infinity]) {
        game.contract = { ...game.contract, amount };
        expectUnchanged(game, () => scoreRound(game), /contract/i);
    }
});

test('failed bluff cancellation preserves the bid window and the bidder’s points', () => {
    const game = createGame(3, createGameRules({ allowBidBluff: true }));
    game.roundNumber = 1;
    game.phase = GAME_PHASES.BIDDING;
    game.dealerId = -1;
    game.bidding = { currentBid: 125, highestBidderId: 0, passedPlayerIds: [], hasRaised: true, challengeOpen: true };
    expectUnchanged(game, () => challengeBid(game, 1), /Dealer not found/);
});

test('failed DangerZone cancellation preserves the barrel, hand and current trick', () => {
    const game = createGame(3, createGameRules({ enableDangerZone: true }));
    game.roundNumber = 1;
    game.phase = GAME_PHASES.PLAYING;
    game.dealerId = -1;
    game.currentPlayerId = 1;
    game.contract = { playerId: 0, amount: 100, resigned: false };
    game.currentTrick = [{ playerId: 0, card: { suit: SUITS.HEARTS, rank: RANKS.ACE } }];
    const player = game.players[1];
    player.totalPoints = 880;
    player.barrelAttemptsUsed = 2;
    player.hand = [{ suit: SUITS.HEARTS, rank: RANKS.NINE }, { suit: SUITS.CLUBS, rank: RANKS.TEN }];
    expectUnchanged(game, () => playCard(game, 1, player.hand[1]), /Dealer not found/);
});

test('an invalid marriage on a forbidden card is rejected before DangerZone', () => {
    const game = takeWinningTalon(3, { enableDangerZone: true });
    const winner = finishExchange(game);
    declareContract(game, winner.id, 100);
    playCard(game, winner.id, winner.hand[0]);

    const player = game.players[game.currentPlayerId];
    const illegal = player.hand.find(card => !canPlayCard(game, player.id, card));
    assert.ok(illegal);
    expectUnchanged(game, () => playCard(game, player.id, illegal, true), /Cannot declare a marriage/);
});

test('invalid random samples cannot corrupt the deck or charge a cut penalty', () => {
    for (const invalid of [-0.01, 1, NaN]) {
        assert.throws(() => createGame(4, undefined, () => invalid), RangeError);
        let sample = 0;
        const game = createGame(4, undefined, () => sample);
        startRound(game);
        game.cutting.jackCount = 2;
        const cut = game.deck.findIndex(card => card.rank === RANKS.JACK) + 1;
        sample = invalid;
        expectUnchanged(game, () => cutDeck(game, cut), RangeError);
    }
});
