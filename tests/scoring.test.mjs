import assert from 'node:assert/strict';
import test from 'node:test';
import {
    GAME_PHASES,
    declareContract, resignContract,
    getResignationBaseScores, calculateRoundScores, scoreRound
} from 'thousand-game';
import { expectUnchanged, finishExchange, takeWinningTalon } from './fixtures.mjs';

// Enter play through the same auction and exchange as a real deal.
// Supply the final trick totals to isolate a particular scoring boundary.
function completedDeal(amount, roundPoints, tricksWon, rules = {}) {
    const game = takeWinningTalon(3, rules);
    const owner = finishExchange(game);
    declareContract(game, owner.id, amount);
    const seats = [owner, ...game.players.filter(player => player.id !== owner.id)];
    for (const [index, player] of seats.entries()) {
        player.hand = [];
        player.roundPoints = roundPoints[index];
        player.tricksWon = tricksWon[index];
    }
    game.phase = GAME_PHASES.SCORING;
    game.currentPlayerId = null;
    return { game, seats };
}

test('contract 110 uses unrounded trick points on both sides of the boundary', () => {
    for (const points of [109, 110]) {
        const { game, seats: [owner] } = completedDeal(110, [points, 120 - points, 0], [6, 1, 1]);
        const before = structuredClone(game);
        const preview = calculateRoundScores(game);
        assert.deepEqual(game, before);
        assert.equal(preview.contractDone, points === 110);
        const result = scoreRound(game);
        assert.equal(result.contractDone, preview.contractDone);
        assert.equal(owner.totalPoints, points === 110 ? 110 : -110);
    }
});

test("The returned score is independent of the recorded round", () => {
    const { game } = completedDeal(110, [110, 10, 0], [6, 1, 1]);
    const result = scoreRound(game);
    const before = structuredClone(game);
    result.roundNumber++;
    result.players[0].totalPoints = 999;
    result.players.length = 0;
    assert.deepEqual(game, before);
});

test("An ordinary bolt is reported separately from its counter and penalty", () => {
    const { game, seats: [owner] } = completedDeal(100, [0, 65, 55], [0, 4, 4], { enableBolts: true });
    const result = scoreRound(game).players.find(player => player.playerId === owner.id);
    assert.equal(result.boltAdded, true);
    assert.equal(result.bolts, 1);
    assert.equal(result.boltDelta, 0);
});

test('third bolt reaches exactly -555 after the failed contract', () => {
    for (const enableScoreReset of [false, true]) {
        for (const enableBolts of [false, true]) {
            const { game, seats: [owner] } = completedDeal(100, [0, 65, 55], [0, 4, 4], { enableScoreReset, enableBolts });
            owner.totalPoints = -355;
            owner.bolts = 2;
            const result = scoreRound(game).players.find(player => player.playerId === owner.id);
            assert.equal(result.pointsAfterBase, -455);
            assert.equal(result.boltAdded, enableBolts);
            assert.equal(result.bolts, enableBolts ? 0 : 2);
            assert.equal(result.boltDelta, enableBolts ? -100 : 0);
            assert.equal(owner.bolts, enableBolts ? 0 : 2);
            assert.equal(owner.totalPoints, enableBolts ? (enableScoreReset ? 0 : -555) : -455);
        }
    }
});

test('a zero-point trick protects accrued bolts; the barrel freezes them even with zero tricks', () => {
    const { game, seats: [owner, onBarrel, zeroTrickWinner] } = completedDeal(100, [120, 0, 0], [7, 0, 1]);
    onBarrel.totalPoints = 880;
    onBarrel.bolts = 2;
    zeroTrickWinner.bolts = 2;
    const result = scoreRound(game);
    assert.ok(result.players.every(player => !player.boltAdded));
    assert.equal(owner.totalPoints, 100);
    assert.equal(onBarrel.bolts, 2);
    assert.equal(onBarrel.barrelAttemptsUsed, 1);
    assert.equal(zeroTrickWinner.bolts, 2);
    assert.equal(zeroTrickWinner.totalPoints, 0);
});

test('third missed barrel attempt and simultaneous entries resolve once in any seat order', () => {
    for (const secondCandidate of [false, true]) {
        for (const reverse of [false, true]) {
            const { game, seats } = completedDeal(120, [75, 25, 20], [5, 2, 1]);
            const [owner, first, second] = seats;
            owner.totalPoints = 880;
            owner.barrelAttemptsUsed = 2;
            first.totalPoints = 855;
            second.totalPoints = secondCandidate ? 860 : 800;
            if (reverse) game.players = [...game.players].reverse();
            const result = scoreRound(game);
            assert.equal(result.winnerId, null);
            assert.deepEqual(seats.map(player => player.totalPoints), secondCandidate ? [760, 760, 760] : [760, 880, 820]);
            assert.deepEqual(seats.map(player => player.barrelAttemptsUsed), [0, 0, 0]);
        }
    }
});

test('a winning contract on the barrel takes priority over a new candidate', () => {
    const { game, seats: [owner, first] } = completedDeal(120, [120, 20, 20], [5, 2, 1]);
    owner.totalPoints = 880;
    owner.barrelAttemptsUsed = 2;
    first.totalPoints = 865;
    const result = scoreRound(game);
    assert.equal(result.winnerId, owner.id);
    assert.equal(game.phase, GAME_PHASES.FINISHED);
    assert.equal(owner.totalPoints, 1000);
    assert.equal(first.totalPoints, 885);
    expectUnchanged(game, () => scoreRound(game), /current phase/);
});

test('resignation and sitting out preserve attempts and bolts on the barrel', () => {
    for (const count of [3, 4]) {
        const game = takeWinningTalon(count, { enablePenalties: false });
        const owner = finishExchange(game);
        const spectator = count === 4 ? game.players[game.dealerId] : game.players.find(player => player !== owner);
        spectator.totalPoints = 880;
        spectator.barrelAttemptsUsed = 2;
        spectator.bolts = 2;
        declareContract(game, owner.id, 100);
        const before = structuredClone(game);
        const preview = getResignationBaseScores(game, owner.id);
        assert.deepEqual(game, before);
        assert.equal(getResignationBaseScores(game, spectator.id), null);
        assert.deepEqual(preview.find(score => score.playerId === spectator.id), {
            playerId: spectator.id, isActive: count !== 4, wasOnBarrel: true, baseDelta: 0
        });

        resignContract(game, owner.id);
        const result = scoreRound(game);
        assert.ok(result.players.every(player => !player.boltAdded));
        assert.deepEqual(preview, result.players.map(({ playerId, isActive, wasOnBarrel, baseDelta }) => ({ playerId, isActive, wasOnBarrel, baseDelta })));
        assert.equal(spectator.totalPoints, 880);
        assert.equal(spectator.barrelAttemptsUsed, 2);
        assert.equal(spectator.bolts, 2);
        assert.equal(owner.totalPoints, -100);
    }
});
