import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { GAME_PHASES, BID_STEP, MARRIAGE_ACE_POINTS, RANKS, WIN_SCORE } from '../constants.ts';
import { getCardsPoints, getMarriagePoints } from '../cards.ts';
import { validateDeck, validateDeal } from '../deck.ts';
import { createGameRules } from '../settings.ts';
import { createGame, startRound, cutDeck, dealRound } from '../thousand_game_engine.ts';
import { getActivePlayers } from '../state.ts';
import { startBidding, raiseBid, canRaiseBid, passBid } from '../bidding.ts';
import { takeTalon, exchangeCards } from '../exchange.ts';
import { getMinContract, declareContract } from '../contract.ts';
import { getPlayerLegalMoves, canDeclareMarriageOnPlay, playCard } from '../tricks.ts';
import { scoreRound } from '../scoring.ts';

function seededRandom(seed) {
    let state = seed >>> 0;
    return () => {
        state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
        return state / 4294967296;
    };
}

function prepareDeal(game, random) {
    startRound(game);
    assert.equal(game.phase, GAME_PHASES.CUTTING);
    assert.ok(validateDeck(game.deck));
    assert.equal(getCardsPoints(game.deck), 120);
    for (let cuts = 0; game.phase === GAME_PHASES.CUTTING; cuts++) {
        assert.ok(cuts < 1000, 'No successful cut in 1000 attempts');
        cutDeck(game, 1 + Math.floor(random() * 23));
    }

    assert.equal(game.phase, GAME_PHASES.DEALING);
    dealRound(game);
    const players = getActivePlayers(game);
    const hands = players.map(player => player.hand);
    assert.ok(validateDeal(hands, game.talon, hands.length, game.secondTalon));
    if (game.players.length === 4)
        assert.equal(game.players.find(player => player.id === game.dealerId).hand.length, 0);
    startBidding(game);
    assert.equal(game.phase, GAME_PHASES.BIDDING);
    for (let bids = 0; game.phase === GAME_PHASES.BIDDING; bids++) {
        assert.ok(bids < 200, 'Auction did not finish');
        const bid = game.bidding.currentBid + BID_STEP;
        if (random() < 0.35 && canRaiseBid(game, game.currentPlayerId, bid))
            raiseBid(game, game.currentPlayerId, bid);
        else
            passBid(game, game.currentPlayerId);
    }

    assert.equal(game.phase, GAME_PHASES.EXCHANGING);
    const winnerId = game.currentPlayerId;
    const talonIndex = game.players.length === 2 && random() < 0.5 ? 1 : 0;
    takeTalon(game, winnerId, talonIndex);
    const winner = players.find(player => player.id === winnerId);
    const weakestFirst = [...winner.hand].sort((a, b) => b.rank - a.rank);
    const opponents = players.filter(player => player.id !== winnerId);
    exchangeCards(game, winnerId, opponents.map((player, index) => ({
        recipientId: player.id, card: weakestFirst[index]
    })));
    assert.equal(game.phase, GAME_PHASES.CONTRACT);
    assert.ok(players.every(player => player.hand.length === (players.length === 2 ? 11 : 8)));
    declareContract(game, winnerId, getMinContract(game, winnerId));
    assert.equal(game.phase, GAME_PHASES.PLAYING);
}

function playDeal(game, random) {
    const played = [];
    const remainingTalon = [...game.talon, ...game.secondTalon];
    const expectedTricks = game.players.length === 2 ? 11 : 8;
    let bonuses = 0;
    let tricks = 0;
    while (game.phase === GAME_PHASES.PLAYING) {
        assert.ok(played.length < 24, 'Too many cards played in a deal');
        const id = game.currentPlayerId;
        const moves = getPlayerLegalMoves(game, id);
        assert.ok(moves.length > 0);
        const marriage = moves.find(card => canDeclareMarriageOnPlay(game, id, card));
        const card = marriage ?? moves[Math.floor(random() * moves.length)];
        const result = playCard(game, id, card, marriage !== undefined);
        assert.equal(result.outcome, 0);
        played.push(card);
        if (marriage)
            bonuses += card.rank === RANKS.ACE ? MARRIAGE_ACE_POINTS : getMarriagePoints(card.suit);
        if (result.completedTrick) {
            tricks++;
            assert.deepEqual(result.completedTrick.remainingTalon, tricks === expectedTricks ? remainingTalon : []);
            const trickPoints = getCardsPoints(result.completedTrick.cards.map(play => play.card));
            const talonPoints = tricks === expectedTricks ? getCardsPoints(remainingTalon) : 0;
            assert.equal(result.completedTrick.points, trickPoints + talonPoints);
            played.push(...result.completedTrick.remainingTalon);
        }
    }

    assert.equal(game.phase, GAME_PHASES.SCORING);
    assert.equal(tricks, expectedTricks);
    assert.ok(validateDeck(played));
    assert.equal(game.players.reduce((sum, player) => sum + player.roundPoints, 0), 120 + bonuses);
    assert.throws(() => startRound(game));
    const result = scoreRound(game);
    const totals = game.players.map(player => player.totalPoints);
    assert.deepEqual(result.players.map(player => player.totalPoints), totals);
    assert.throws(() => scoreRound(game));
    assert.deepEqual(game.players.map(player => player.totalPoints), totals);
    return tricks;
}

export function simulateGame(players, seed) {
    const random = seededRandom(seed);
    const rules = createGameRules({ requireTrickBeforeMarriage: seed % 2 === 1 });
    const game = createGame(players, rules, random);
    let tricks = 0;
    try {
        while (game.phase !== GAME_PHASES.FINISHED) {
            assert.ok(game.roundNumber < 5000, 'Simulation round limit reached');
            prepareDeal(game, random);
            tricks += playDeal(game, random);
        }
        assert.equal(game.players.find(player => player.id === game.winnerId)?.totalPoints, WIN_SCORE);
    } catch (cause) {
        throw new Error(`Simulation failed: players=${players}, seed=${seed}, round=${game.roundNumber}`, { cause });
    }
    return { players, seed, rounds: game.roundNumber, tricks, winnerId: game.winnerId };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
    const firstSeed = Number(process.argv[2] ?? 1);
    const games = Number(process.argv[3] ?? 10);
    if (!Number.isSafeInteger(firstSeed) || firstSeed < 0 || firstSeed > 0xffffffff ||
        !Number.isSafeInteger(games) || games < 1 || firstSeed + games - 1 > 0xffffffff)
        throw new Error('Expected a uint32 starting seed and a positive game count within the seed range.');

    for (const players of [2, 3, 4]) {
        let rounds = 0;
        let tricks = 0;
        for (let i = 0; i < games; i++) {
            const result = simulateGame(players, firstSeed + i);
            rounds += result.rounds;
            tricks += result.tricks;
        }
        console.log(`${players} players | seeds ${firstSeed}–${firstSeed + games - 1} | ${games} games | ${rounds} deals | ${tricks} tricks`);
    }
}
