import assert from 'node:assert/strict';
import {
    GAME_PHASES,
    getCardId,
    createGameRules,
    createGame, startRound, cutDeck, dealRound,
    startBidding, passBid, raiseBid,
    takeTalon, exchangeCards,
    getActivePlayers
} from 'thousand-game';
import { createDeck } from '../src/engine/deck.ts';

// Arrange the actual deck before cutting. dealRound() still distributes all 24 cards.
export function dealWithTalon(game, tail = []) {
    const ids = new Set(tail.map(getCardId));
    const deck = [...createDeck().filter(card => !ids.has(getCardId(card))), ...tail];
    // Use a successful cut that restores the arranged order.
    if (!tail.length) deck.push(deck.shift());
    game.deck = [deck.at(-1), ...deck.slice(0, -1)];
    assert.equal(cutDeck(game, 1).outcome, 0);
    // This fixture tests a specific deal. Supply its order after the hidden placement shuffle.
    game.deck = deck;
    dealRound(game);
}

export function takeWinningTalon(count, overrides = {}, tail = [], index = 0, raised = false) {
    const game = createGame(count, createGameRules(overrides), () => 0);
    startRound(game);
    dealWithTalon(game, tail);
    startBidding(game);
    if (raised) raiseBid(game, game.currentPlayerId, 105);
    while (game.phase === GAME_PHASES.BIDDING) passBid(game, game.currentPlayerId);
    takeTalon(game, game.currentPlayerId, index);
    return game;
}

export function finishExchange(game) {
    const winner = game.players.find(player => player.id === game.currentPlayerId);
    const opponents = getActivePlayers(game).filter(player => player !== winner);
    exchangeCards(game, winner.id, opponents.map((player, i) => ({
        recipientId: player.id, card: winner.hand[i]
    })));
    return winner;
}

export function expectUnchanged(game, action, error) {
    const before = structuredClone(game);
    assert.throws(action, error);
    assert.deepEqual(game, before);
}
