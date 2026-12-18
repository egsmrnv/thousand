import assert from 'node:assert/strict';
import test from 'node:test';
import {
    GAME_PHASES, RANKS, SUITS,
    getCardsPoints,
    createGameRules,
    createGame, startRound, cutDeck, requestRedeal, canRequestRedeal,
    startBidding, passBid, raiseBid, canChallengeBid, challengeBid, getMaxBid,
    canRequestTalonRedeal, requestTalonRedeal, getVisibleTalon, takeTalon, exchangeCards,
    getMinContract, canDeclareContract, canResignContract, declareContract, resignContract,
    getPlayerLegalMoves, playCard,
    calculateRoundScores, scoreRound
} from 'thousand-game';
import { createDeck } from '../src/engine/deck.ts';
import { dealWithTalon, expectUnchanged, finishExchange, takeWinningTalon } from './fixtures.mjs';

const card = (suit, rank) => ({ suit, rank });
const { HEARTS, DIAMONDS, CLUBS, SPADES } = SUITS;
const { ACE, TEN, KING, QUEEN, JACK, NINE } = RANKS;
const weak = [card(CLUBS, NINE), card(HEARTS, KING)];
const threshold = [card(SPADES, JACK), card(DIAMONDS, QUEEN)];

test("Visible talon and completed trick cards cannot mutate the original talon", () => {
    const game = takeWinningTalon(3);
    const owner = finishExchange(game);
    const before = structuredClone(game.exchange.selectedTalon);
    const visible = getVisibleTalon(game, owner.id);
    visible[0].rank = 999;
    assert.deepEqual(game.exchange.selectedTalon, before);

    declareContract(game, owner.id, 100);
    playCard(game, owner.id, before[0]);
    for (let i = 0; i < 2; i++) {
        const id = game.currentPlayerId;
        const result = playCard(game, id, getPlayerLegalMoves(game, id)[0]);
        if (i === 1)
            result.completedTrick.cards[0].card.rank = 999;
    }
    assert.deepEqual(game.exchange.selectedTalon, before);
});

for (const alwaysRevealTalon of [false, true]) {
    for (const raised of [false, true]) {
        test(`two talons: reveal=${alwaysRevealTalon}, raise=${raised}`, () => {
            for (const index of [0, 1]) {
                const game = takeWinningTalon(2, { alwaysRevealTalon }, [...weak, ...threshold], index, raised);
                const id = game.currentPlayerId;
                const selected = index === 0 ? weak : threshold;
                const other = index === 0 ? game.secondTalon : game.talon;
                assert.deepEqual(getVisibleTalon(game, id), selected);
                assert.deepEqual(getVisibleTalon(game, 1 - id), alwaysRevealTalon || raised ? selected : []);
                assert.deepEqual(getVisibleTalon(game, -1), []);
                assert.deepEqual(other, index === 0 ? threshold : weak);
                assert.equal(canRequestTalonRedeal(game, id), index === 0);
                assert.equal(canRequestTalonRedeal(game, 1 - id), false);
                finishExchange(game);
                assert.equal(game.phase, GAME_PHASES.CONTRACT);
                assert.deepEqual(game.players.map(p => p.hand.length), [11, 11]);
                assert.equal(canRequestTalonRedeal(game, id), false);
            }
        });
    }
}

test('hand and talon redeals spend the same three bananas only after success', () => {
    const game = createGame(3, createGameRules({ enableBananas: true }), () => 0);
    startRound(game);
    const id = 1;
    const deck = createDeck();
    const hand = [...deck.filter(c => c.rank === NINE), ...deck.filter(c => c.rank === JACK).slice(0, 3)];
    const others = deck.filter(c => !hand.includes(c));
    // Reserve a successful bottom card and distribute the four nines to seat 1.
    const bottom = others.shift();
    const arranged = hand.flatMap(c => [others.shift(), c, others.shift()]).concat(others, bottom);
    for (const balance of [2, 1]) {
        dealWithTalon(game, arranged);
        assert.ok(canRequestRedeal(game, id));
        requestRedeal(game, id);
        assert.equal(game.players[id].bananasRemaining, balance);
        assert.equal(game.roundNumber, 1);
    }
    dealWithTalon(game, [card(CLUBS, NINE), card(DIAMONDS, NINE), card(HEARTS, KING)]);
    startBidding(game);
    while (game.phase === GAME_PHASES.BIDDING) passBid(game, game.currentPlayerId);
    takeTalon(game, id);
    assert.ok(canRequestTalonRedeal(game, id));
    requestTalonRedeal(game, id);
    assert.equal(game.exchange, null);
    assert.equal(game.dealerId, 0);
    assert.equal(game.players[id].bananasRemaining, 0);
    assert.equal(game.players[0].bananasRemaining, 3);
    dealWithTalon(game, arranged);
    expectUnchanged(game, () => requestRedeal(game, id), /not allowed/);
});

test('third jack penalizes the dealer, third nine the cutter; either rotates the dealer', () => {
    for (const enablePenalties of [true, false]) {
        for (const finalRank of [JACK, NINE]) {
            const game = createGame(4, createGameRules({ enablePenalties }), () => 0);
            startRound(game);
            for (const [rank, outcome] of [[JACK, 1], [NINE, 1], [JACK, 1], [NINE, 1], [finalRank, 2]]) {
                game.deck = createDeck();
                const count = game.deck.findIndex(card => card.rank === rank) + 1;
                const result = cutDeck(game, count);
                assert.equal(result.outcome, outcome);
                assert.deepEqual(game.cutting.revealedCard, result.revealedCard);
                if (outcome === 2) {
                    assert.deepEqual(result.dealerChange, {
                        jackCount: finalRank === JACK ? 3 : 2,
                        nineCount: finalRank === NINE ? 3 : 2,
                        penalty: enablePenalties ? { playerId: finalRank === JACK ? 0 : 1, points: 100 } : null
                    });
                }
            }
            const penalizedId = finalRank === JACK ? 0 : 1;
            for (const player of game.players)
                assert.equal(player.totalPoints, enablePenalties && player.id === penalizedId ? -100 : 0);
            assert.equal(game.dealerId, 1);
            assert.equal(game.currentPlayerId, 2);
            assert.equal(game.cutting.jackCount, 0);
            assert.equal(game.cutting.nineCount, 0);
        }
    }
});

test("Cut results report the penalty itself before any score reset", () => {
    for (const [initial, points, total] of [[880, 120, 760], [-455, 100, 0]]) {
        const game = createGame(4, createGameRules({ enablePenalties: true, enableScoreReset: true }), () => 0);
        startRound(game);
        game.players[0].totalPoints = initial;
        for (let i = 0; i < 3; i++) {
            game.deck = createDeck();
            const result = cutDeck(game, game.deck.findIndex(card => card.rank === JACK) + 1);
            if (i === 2) assert.deepEqual(result.dealerChange.penalty, { playerId: 0, points });
        }
        assert.equal(game.players[0].totalPoints, total);
    }
});

test("The exposed queen does not justify a marriage with a king in hand during bidding", () => {
    for (const count of [2, 3, 4]) {
        const game = createGame(count, createGameRules(), () => 0);
        const queen = card(HEARTS, QUEEN);
        startRound(game);
        dealWithTalon(game, [queen]);
        startBidding(game);

        const holder = game.players.find(player => player.hand.some(item => item.suit === HEARTS && item.rank === KING));
        assert.ok(holder);
        assert.deepEqual(game.cutting.revealedCard, queen);
        assert.deepEqual(getVisibleTalon(game, holder.id), []);
        assert.equal(getMaxBid(holder.hand, game.rules), 120);
        assert.equal(getMaxBid([...holder.hand, queen], game.rules), 220);
    }
});

test("Only raises above the deck value open a challenge window", () => {
    for (const count of [2, 3, 4]) {
        const game = createGame(count, createGameRules({ allowBidBluff: true, enablePenalties: true }), () => 0);
        startRound(game);
        dealWithTalon(game);
        startBidding(game);
        for (let bid = 105; bid <= 125; bid += 5) {
            raiseBid(game, game.currentPlayerId, bid);
            assert.equal(game.bidding.challengeOpen, bid === 125);
            assert.equal(canChallengeBid(game, game.currentPlayerId), bid === 125);
            if (bid <= 120)
                expectUnchanged(game, () => challengeBid(game, game.currentPlayerId), /closed/);
        }
    }
});

test('confirmed bluff penalizes only the bidder on the barrel and resets the deal', () => {
    const game = createGame(3, createGameRules({ allowBidBluff: true, enableBananas: true }), () => 0);
    startRound(game);
    dealWithTalon(game);
    startBidding(game);
    for (let bid = 105; bid <= 125; bid += 5) raiseBid(game, game.currentPlayerId, bid);
    const bidder = game.players[game.bidding.highestBidderId];
    assert.equal(getMaxBid(bidder.hand, game.rules), 120);
    bidder.totalPoints = 880;
    bidder.barrelAttemptsUsed = 2;
    assert.equal(challengeBid(game, game.currentPlayerId), true);
    assert.equal(bidder.totalPoints, 760);
    assert.equal(bidder.barrelAttemptsUsed, 0);
    assert.equal(game.dealerId, 1);
    assert.equal(game.bidding, null);
    assert.equal(game.cutting.revealedCard, null);
    assert.equal(game.phase, GAME_PHASES.CUTTING);
    assert.ok(game.players.every(p => p.bananasRemaining === 3 && p.bolts === 0));
});

test('DangerZone cancels an illegal owned card only with both flags enabled', () => {
    for (const enableDangerZone of [false, true]) for (const enablePenalties of [false, true]) {
        const game = takeWinningTalon(3, { enableDangerZone, enablePenalties, enableBananas: true });
        const winner = finishExchange(game);
        declareContract(game, winner.id, 100);
        const firstCard = winner.hand[0];
        playCard(game, winner.id, firstCard);
        expectUnchanged(game, () => playCard(game, winner.id, firstCard), /current state/);
        const player = game.players[game.currentPlayerId];
        const legal = getPlayerLegalMoves(game, player.id);
        const illegal = player.hand.find(c => !legal.includes(c));
        assert.ok(illegal);
        if (enableDangerZone && enablePenalties) {
            assert.equal(playCard(game, player.id, illegal).outcome, 1);
            assert.equal(game.phase, GAME_PHASES.CUTTING);
            assert.equal(game.dealerId, 1);
            assert.equal(player.totalPoints, -100);
            assert.equal(player.bananasRemaining, 3);
            assert.equal(game.roundNumber, 1);
            assert.equal(game.contract, null);
            assert.deepEqual(game.currentTrick, []);
        } else {
            expectUnchanged(game, () => playCard(game, player.id, illegal), /Illegal card/);
        }
    }
});

test("DangerZone records the first broken obligation without showing the hand", () => {
    for (const reason of ["foreignTrump", "followSuit", "mustTrump", "mustBeat"]) {
        const game = takeWinningTalon(3, { enableDangerZone: true });
        const winner = finishExchange(game);
        declareContract(game, winner.id, 100);
        const lead = card(DIAMONDS, KING);
        if (reason === "foreignTrump")
            game.trump = { suit: DIAMONDS, playerId: 0 };
        else {
            if (reason === "mustTrump") {
                game.trump = { suit: CLUBS, playerId: 0 };
                const other = game.players[0].hand;
                const response = game.players[2].hand;
                [response[1], response[2], other[0], other[1]] = [other[0], other[1], response[1], response[2]];
            }
            playCard(game, winner.id, lead);
        }

        const playerId = game.currentPlayerId;
        const illegal = reason === "foreignTrump" ? lead : card(reason === "mustBeat" ? DIAMONDS : HEARTS, QUEEN);
        assert.deepEqual(playCard(game, playerId, illegal), { outcome: 1, penalty: { playerId, points: 100, reason } });
    }
});

test('original three tens score 30 for the inactive dealer and displace the barrel owner', () => {
    const game = takeWinningTalon(4, {}, [card(HEARTS, TEN), card(DIAMONDS, TEN), card(CLUBS, TEN)]);
    game.players[0].totalPoints = 850;
    game.players[3].totalPoints = 880;
    const winner = finishExchange(game);
    assert.equal(game.exchange.dealerTalonPoints, 30);
    declareContract(game, winner.id, 100);
    resignContract(game, winner.id);
    expectUnchanged(game, () => startRound(game), /not been scored/);
    const before = structuredClone(game);
    const preview = calculateRoundScores(game);
    assert.equal(preview.players[0].baseDelta, 30);
    assert.deepEqual(game, before);
    scoreRound(game);
    assert.deepEqual(game.players.map(p => p.totalPoints), [880, -100, 50, 760]);
    expectUnchanged(game, () => scoreRound(game), /already been scored/);
    startRound(game);
    assert.equal(game.dealerId, 1);
    assert.equal(game.roundNumber, 2);
    assert.equal(game.roundResult, null);
    assert.equal(game.exchange, null);
});

test('ordinary marriage changes trump immediately; four aces keep the previous owner and suit', () => {
    for (const isAceMarriage of [false, true]) {
        const game = takeWinningTalon(3);
        const owner = finishExchange(game);
        declareContract(game, owner.id, 100);
        const previousTrumpOwner = game.players.find(player => player !== owner);
        const previousTrump = { suit: CLUBS, playerId: previousTrumpOwner.id };
        game.trump = previousTrump;
        owner.tricksWon = 1;
        owner.hand = isAceMarriage
            ? [HEARTS, DIAMONDS, SPADES, CLUBS].map(suit => card(suit, ACE))
            : [card(HEARTS, QUEEN), card(HEARTS, KING)];
        const result = playCard(game, owner.id, owner.hand[0], true);
        assert.equal(result.outcome, 0);
        assert.equal(result.completedTrick, null);
        assert.equal(owner.roundPoints, isAceMarriage ? 200 : 100);
        assert.deepEqual(game.trump, isAceMarriage ? previousTrump : { suit: HEARTS, playerId: owner.id });
    }
});

test('an invalid second transfer cannot move the first card or give the dealer a hand', () => {
    const game = takeWinningTalon(4);
    const winner = game.players[game.currentPlayerId];
    const opponents = game.players.filter(player => player !== winner && player.id !== game.dealerId);
    const first = { recipientId: opponents[0].id, card: winner.hand[0] };
    for (const second of [
        { recipientId: opponents[0].id, card: winner.hand[1] },
        { recipientId: game.dealerId, card: winner.hand[1] },
        { recipientId: opponents[1].id, card: winner.hand[0] },
        { recipientId: opponents[1].id, card: opponents[1].hand[0] }
    ]) {
        expectUnchanged(game, () => exchangeCards(game, winner.id, [first, second]), /Invalid card exchange/);
    }
});

test('passed opponents may challenge a justified raise once', () => {
    const game = createGame(3, createGameRules({ allowBidBluff: true }), () => 0);
    startRound(game);
    dealWithTalon(game, [{ suit: SUITS.SPADES, rank: RANKS.TEN }]);
    startBidding(game);
    const challenger = game.currentPlayerId;
    passBid(game, challenger);
    const bidder = game.currentPlayerId;
    for (let amount = 105; amount <= 125; amount += 5)
        raiseBid(game, game.currentPlayerId, amount);
    expectUnchanged(game, () => challengeBid(game, bidder), /Cannot challenge/);
    assert.equal(challengeBid(game, challenger), false);
    assert.equal(game.bidding.challengeOpen, false);
    assert.equal(game.bidding.currentBid, 125);
    assert.ok(game.players.every(player => player.totalPoints === 0));
    expectUnchanged(game, () => challengeBid(game, challenger), /window is closed/);
});

test('the barrel contract respects both 120 and the auction; resigning 125 pays 60 off the barrel', () => {
    for (const [winningBid, onBarrel, minimum] of [[115, true, 120], [130, true, 130], [125, false, 125]]) {
        const game = createGame(2, createGameRules({ allowBidBluff: true }), () => 0);
        startRound(game);
        dealWithTalon(game);
        startBidding(game);
        for (let amount = 105; amount <= winningBid; amount += 5)
            raiseBid(game, game.currentPlayerId, amount);
        passBid(game, game.currentPlayerId);
        takeTalon(game, game.currentPlayerId);
        const winner = finishExchange(game);
        if (onBarrel) winner.totalPoints = 880;
        assert.equal(getMinContract(game, winner.id), minimum);
        assert.equal(canDeclareContract(game, winner.id, minimum - 5), false);
        declareContract(game, winner.id, minimum);
        assert.equal(game.bidding.currentBid, winningBid);
        assert.equal(canResignContract(game, winner.id), !onBarrel);
        if (onBarrel) {
            expectUnchanged(game, () => resignContract(game, winner.id), /Cannot resign/);
        } else {
            resignContract(game, winner.id);
            scoreRound(game);
            assert.equal(winner.totalPoints, -125);
            assert.equal(game.players.find(player => player !== winner).totalPoints, 60);
        }
    }
});

test('weak-talon redeals honour the switch and an unlimited player spends no bananas', () => {
    for (const allowRedeal of [false, true]) {
        const game = takeWinningTalon(2, { allowRedeal, enableBananas: false }, [...weak, ...threshold]);
        const id = game.currentPlayerId;
        assert.equal(canRequestTalonRedeal(game, id), allowRedeal);
        if (allowRedeal) {
            requestTalonRedeal(game, id);
            assert.equal(game.players[id].bananasRemaining, 0);
            assert.equal(game.phase, GAME_PHASES.CUTTING);
        } else {
            expectUnchanged(game, () => requestTalonRedeal(game, id), /not allowed/);
        }
    }
});

test('the unopened marriage in the second talon adds seven points only to the last trick winner', () => {
    const hidden = [card(HEARTS, KING), card(HEARTS, QUEEN)];
    const game = takeWinningTalon(2, {}, [...threshold, ...hidden]);
    const bidder = finishExchange(game);
    declareContract(game, bidder.id, 100);
    for (let trick = 1; trick <= 11; trick++) {
        assert.deepEqual(game.secondTalon, hidden);
        const previous = game.players.map(player => player.roundPoints);
        const lead = game.currentPlayerId;
        playCard(game, lead, getPlayerLegalMoves(game, lead)[0]);
        const next = game.currentPlayerId;
        const { completedTrick } = playCard(game, next, getPlayerLegalMoves(game, next)[0]);
        assert.deepEqual(completedTrick.remainingTalon, trick === 11 ? hidden : []);
        const cards = completedTrick.cards.map(play => play.card);
        const points = getCardsPoints(cards) + (trick === 11 ? 7 : 0);
        for (const player of game.players) {
            const earned = player.id === completedTrick.winnerId ? points : 0;
            assert.equal(player.roundPoints, previous[player.id] + earned);
        }
    }
    assert.equal(game.phase, GAME_PHASES.SCORING);
    assert.deepEqual(game.secondTalon, []);
});

test('four-player dealer scores the marriage in the original talon after resignation', () => {
    const game = takeWinningTalon(4, {}, [card(CLUBS, NINE), card(HEARTS, QUEEN), card(HEARTS, KING)]);
    assert.equal(game.exchange.dealerTalonPoints, 107);
    const bidder = finishExchange(game);
    declareContract(game, bidder.id, 100);
    resignContract(game, bidder.id);
    scoreRound(game);
    assert.equal(game.players[game.dealerId].totalPoints, 105);
});

test("Legacy redeal-limit configurations migrate to bananas without a second counter", () => {
    const legacyRules = JSON.parse('{"enableDrums":true}');
    const rules = createGameRules(legacyRules);
    assert.equal(rules.enableBananas, true);
    assert.equal(Object.hasOwn(rules, "enableDrums"), false);
    assert.equal(createGameRules({ ...legacyRules, enableBananas: false }).enableBananas, false);

    const game = createGame(3, legacyRules);
    assert.ok(game.players.every(player => player.bananasRemaining === 3));
    assert.equal(Object.hasOwn(game.rules, "enableDrums"), false);
    assert.ok(createGame(3, { enableBananas: false }).players.every(player => player.bananasRemaining === 0));
});
