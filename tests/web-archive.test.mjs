import test from "node:test";
import assert from "node:assert/strict";
import { isCancellationAlert } from "../src/web/game/events.ts";
import { groupHistory, getHistoryRounds, readGameArchive, storeGameArchive } from "../src/web/game/archive.ts";

function withStorage(storage, run) {
    const descriptor = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
    Object.defineProperty(globalThis, "localStorage", { configurable: true, value: storage });
    try { run(); }
    finally {
        if (descriptor === undefined)
            delete globalThis.localStorage;
        else
            Object.defineProperty(globalThis, "localStorage", descriptor);
    }
}

const entry = {
    id: "test-game",
    finishedAt: 1760000000000,
    winnerId: 0,
    humanPlayerId: 0,
    players: [
        { playerId: 0, name: { ru: "Вы", en: "You" }, symbol: "●", points: 1000 },
        { playerId: 1, name: { ru: "Овен", en: "Aries" }, symbol: "♈", points: 350 }
    ],
    notices: [],
    rounds: []
};

test("Archive stores and restores public game results", () => {
    const data = new Map();
    withStorage({ getItem: key => data.get(key) ?? null, setItem: (key, value) => data.set(key, value) }, () => {
        assert.deepEqual(readGameArchive(), []);
        storeGameArchive([entry]);
        assert.deepEqual(readGameArchive(), [entry]);
    });
});

test("Archive migrates old games and validates compact notice records", () => {
    const { notices, ...legacy } = entry;
    let data = JSON.stringify({ version: 1, games: [legacy] });
    withStorage({ getItem: () => data, setItem: (_, value) => { data = value; } }, () => {
        assert.deepEqual(readGameArchive(), [entry]);
        const notice = { kind: "banana", playerId: 0, value: 2, roundNumber: 1, dealAttempt: 3 };
        const game = { ...entry, id: "current", notices: [notice] };
        storeGameArchive([{ ...game, notices: [{ ...notice, hand: ["private"] }] }]);
        const saved = JSON.parse(data);
        assert.equal(saved.version, 3);
        assert.deepEqual(saved.games[1].notices, [[1, 3, 0, "banana", 2]]);
        assert.deepEqual(readGameArchive(), [entry, game]);
        for (const invalid of [[1, 3, 9, "bolt", 1], [1, 3, 0, "unknown", 1], [1, 3, 0, "banana", -1], [1, 3, 0, "bolt", 4], [1, 3, 0, "bolt", 1, {}]]) {
            saved.games[1].notices = [invalid];
            data = JSON.stringify(saved);
            assert.deepEqual(readGameArchive(), [entry]);
        }
    });
});

test("Archive ignores invalid or incompatible stored records", () => {
    withStorage({ getItem: () => JSON.stringify({ version: 1, games: [{ ...entry, winnerId: 999 }, entry] }) }, () => {
        assert.deepEqual(readGameArchive(), [entry]);
    });
    withStorage({ getItem: () => JSON.stringify({ version: 99, games: [entry] }) }, () => assert.deepEqual(readGameArchive(), []));
    withStorage({ getItem: () => "{" }, () => assert.deepEqual(readGameArchive(), []));
});

test("Archive leaves records written by a newer version intact", () => {
    const saved = JSON.stringify({ version: 99, games: [entry] });
    let data = saved;
    withStorage({ getItem: () => data, setItem: (_, value) => { data = value; } }, () => {
        assert.deepEqual(readGameArchive(), []);
        storeGameArchive([entry]);
        assert.equal(data, saved);
    });
});

test("A stale archive snapshot preserves results already saved by another tab", () => {
    let data = null;
    const second = { ...entry, id: "second-game", finishedAt: entry.finishedAt + 1 };
    withStorage({ getItem: () => data, setItem: (_, value) => { data = value; } }, () => {
        const staleArchive = readGameArchive();
        storeGameArchive([entry]);
        storeGameArchive([second, ...staleArchive]);
        assert.deepEqual(readGameArchive(), [second, entry]);
        storeGameArchive([entry]);
        assert.deepEqual(readGameArchive(), [second, entry]);
    });
});

test("Archive projects public fields and ignores inconsistent player and round references", () => {
    const round = { number: 1, contractorId: 0, amount: 100, outcome: "fulfilled", scores: [{ playerId: 0, total: 100, delta: 100 }, { playerId: 1, total: 35, delta: 35 }] };
    const expected = { ...entry, rounds: [round] };
    const withExtra = { ...expected, extra: "discard", players: entry.players.map(player => ({ ...player, extra: "discard" })), rounds: [{ ...round, scores: round.scores.map(score => ({ ...score, extra: "discard" })) }] };
    const badPlayers = { ...expected, id: "bad-players", players: [entry.players[0], entry.players[0]] };
    const badRound = { ...expected, id: "bad-round", rounds: [{ ...round, contractorId: 2 }] };
    let data = JSON.stringify({ version: 1, games: [withExtra, badPlayers, badRound] });
    withStorage({ getItem: () => data, setItem: (_, value) => { data = value; } }, () => {
        assert.deepEqual(readGameArchive(), [expected]);
        const badName = { ...entry, id: "bad-name", players: entry.players.map(player => ({ ...player, name: { ...player.name, ru: { hand: [] } } })) };
        storeGameArchive([withExtra, badPlayers, badRound, badName]);
        assert.deepEqual(JSON.parse(data).games, [expected]);
    });
});

test("Archive handles unavailable browser storage", () => {
    withStorage({ getItem: () => { throw new Error("Unavailable"); }, setItem: () => { throw new Error("Unavailable"); } }, () => {
        assert.deepEqual(readGameArchive(), []);
        assert.doesNotThrow(() => storeGameArchive([entry]));
    });
});

test("Round history uses the engine result instead of recalculating points", () => {
    const rounds = getHistoryRounds([{ contractPlayerId: 1, contractAmount: 120, result: { roundNumber: 3, resigned: false, contractDone: false, players: [{ playerId: 0, previousPoints: 100, totalPoints: 145 }, { playerId: 1, previousPoints: 200, totalPoints: 80 }] } }]);
    assert.deepEqual(rounds, [{ number: 3, contractorId: 1, amount: 120, outcome: "failed", scores: [{ playerId: 0, total: 145, delta: 45 }, { playerId: 1, total: 80, delta: -120 }] }]);
});

test("Archive v2 keeps old alerts and v3 stores the local seat separately from the winner", () => {
    const { humanPlayerId, ...legacy } = entry;
    let data = JSON.stringify({ version: 2, games: [{ ...legacy, notices: [[1, 1, 0, "banana", 2], [2, 3, 0, "bolt", 1]] }] });
    withStorage({ getItem: () => data, setItem: (_, value) => { data = value; } }, () => {
        const [old] = readGameArchive();
        assert.equal(old.humanPlayerId, 0);
        assert.equal(old.notices[0].kind, "banana");
        assert.equal(old.notices[1].kind, "bolt");
        const groups = groupHistory(old.rounds, old.notices);
        assert.equal(groups[0].attempts[0].some(isCancellationAlert), true);
        assert.equal(groups[1].attempts[0].some(isCancellationAlert), false);
        const current = { ...entry, id: "v3", humanPlayerId: 1, notices: [
            { roundNumber: 1, dealAttempt: 1, playerId: 1, kind: "pass", value: 0 },
            { roundNumber: 1, dealAttempt: 2, playerId: 0, kind: "trick", value: 0 }
        ] };
        storeGameArchive([current, { ...current, id: "wrong-seat", humanPlayerId: 5 }, { ...current, id: "reversed", notices: [...current.notices].reverse() }]);
        assert.deepEqual(readGameArchive(), [old, current]);
    });
});

test("History groups cancelled attempts and a live round without creating scores", () => {
    const events = [
        { kind: "bluff", roundNumber: 1, dealAttempt: 1, playerId: 0, value: 100 },
        { kind: "bolt", roundNumber: 1, dealAttempt: 2, playerId: 1, value: 1 },
        { kind: "opening", roundNumber: 2, dealAttempt: 3, playerId: 1, value: 100 }
    ];
    const round = { number: 1, contractorId: 0, amount: 120, outcome: "fulfilled", scores: [] };
    const groups = groupHistory([round], events);
    assert.deepEqual(groups, [
        { number: 1, result: round, attempts: [[events[0]], [events[1]]] },
        { number: 2, attempts: [[events[2]]] }
    ]);
    assert.deepEqual(groupHistory([round], []), [{ number: 1, result: round, attempts: [] }]);
});
