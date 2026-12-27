import test from "node:test";
import assert from "node:assert/strict";
import { GAME_PHASES, SUITS } from "thousand-game";
import { createArchiveEntry, getLocalProfile, groupHistory, getHistoryRounds, readGameArchive, storeGameArchive } from "../src/web/game/archive.ts";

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
    rounds: []
};

test("Archive stores and restores public game results", () => {
    const data = new Map();
    withStorage({ getItem: key => data.get(key) ?? null, setItem: (key, value) => data.set(key, value) }, () => {
        assert.deepEqual(readGameArchive(), []);
        assert.equal(storeGameArchive([entry]), true);
        assert.deepEqual(readGameArchive(), [entry]);
    });
});

test("Archive restores legacy scores without loading or rewriting detailed logs", () => {
    const { humanPlayerId, ...legacy } = entry;
    for (const version of [1, 2, 3, 4]) {
        const game = version === 1 ? legacy : { ...legacy, notices: [[1, 1, 0, "banana", 2], ["unknown"]] };
        if (version >= 3)
            game.humanPlayerId = 1;
        const expected = { ...entry, humanPlayerId: version >= 3 ? 1 : humanPlayerId };
        const raw = JSON.stringify({ version, games: [game] });
        let data = raw;
        withStorage({ getItem: () => data, setItem: (_, value) => { data = value; } }, () => {
            assert.deepEqual(readGameArchive(), [expected]);
            assert.equal(data, raw);
            const next = { ...entry, id: "next", finishedAt: entry.finishedAt + 1 };
            storeGameArchive([{ ...next, notices: [{ kind: "victory" }], hand: ["private"] }]);
            assert.deepEqual(JSON.parse(data), { version: 5, games: [next, expected] });
            assert.deepEqual(readGameArchive(), [next, expected]);
        });
    }
});

test("Local profile counts each finished game once, preserves negative scores and distinguishes missing details", () => {
    const observation = {
        phase: GAME_PHASES.FINISHED, playerId: 1, winnerId: 0, currentTrick: [], contract: null, bidding: null,
        players: [{ playerId: 0, totalPoints: 1000 }, { playerId: 1, totalPoints: -1140 }],
        roundHistory: [
            { contractPlayerId: 1, contractAmount: 160, result: { roundNumber: 1, contractDone: true, players: [{ playerId: 0, previousPoints: 900, totalPoints: 950 }, { playerId: 1, isActive: true, previousPoints: -1200, totalPoints: -1040 }] },
                players: [{ playerId: 0, roundPoints: 50, tricksWon: 4 }, { playerId: 1, roundPoints: 170, tricksWon: 7 }],
                ownMarriages: [{ kind: SUITS.HEARTS, declared: true }, { kind: "ace", declared: false }] },
            { contractPlayerId: 1, contractAmount: 100, result: { roundNumber: 2, resigned: true, players: [{ playerId: 0, previousPoints: 950, totalPoints: 1000 }, { playerId: 1, isActive: true, previousPoints: -1040, totalPoints: -1140 }] },
                players: [{ playerId: 0, roundPoints: 0, tricksWon: 0 }, { playerId: 1, roundPoints: 0, tricksWon: 0 }], ownMarriages: [] }
        ]
    };
    assert.throws(() => createArchiveEntry("live", { ...observation, phase: GAME_PHASES.PLAYING }, () => undefined));
    const game = createArchiveEntry("finished", observation, () => undefined);
    assert.equal(game.details.tricksWon, 7);
    assert.equal(game.details.tricksPlayed, 11);
    assert.equal(game.details.roundPoints, 170);
    assert.deepEqual(game.details.marriages.map(({ received, declared }) => [received, declared]), [[1, 1], [0, 0], [0, 0], [0, 0], [1, 0]]);
    let data = JSON.stringify({ version: 4, games: [{ ...entry, details: game.details }] });
    withStorage({ getItem: () => data, setItem: (_, value) => { data = value; } }, () => {
        assert.deepEqual(readGameArchive(), [entry]);
        storeGameArchive([game, game]);
        const games = readGameArchive();
        const profile = getLocalProfile(games);
        assert.equal(profile.games, 2);
        assert.equal(profile.wins, 1);
        assert.equal(profile.score, -140);
        assert.equal(profile.talonsTaken, 2);
        assert.equal(profile.contractsDone, 1);
        assert.equal(profile.bestContract, 160);
        assert.equal(profile.detailedGames, 1);
        assert.deepEqual(profile.marriages, game.details.marriages);
        profile.marriages[0].received++;
        assert.equal(getLocalProfile(games).marriages[0].received, 1);
    });
});

test("Invalid local statistics never erase scores or persist unexpected fields", () => {
    const details = { tricksWon: 2, tricksPlayed: 8, roundPoints: 20, marriages: [0, 1, 2, 3, "ace"].map(kind => ({ kind, received: 0, declared: 0 })) };
    for (const invalid of [null, { ...details, tricksWon: 9 }, { ...details, tricksWon: -1 }, { ...details, roundPoints: 2.5 }, { ...details, marriages: [] }, { ...details, marriages: details.marriages.map(m => ({ ...m, declared: 1 })) }]) {
        const data = JSON.stringify({ version: 5, games: [{ ...entry, details: invalid }] });
        withStorage({ getItem: () => data }, () => assert.deepEqual(readGameArchive(), [entry]));
    }
    let data = null;
    withStorage({ getItem: () => data, setItem: (_, value) => { data = value; } }, () => {
        storeGameArchive([{ ...entry, details: { ...details, hand: [], marriages: details.marriages.map(m => ({ ...m, token: "secret" })) } }]);
        assert.deepEqual(JSON.parse(data).games, [{ ...entry, details }]);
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
        assert.equal(storeGameArchive([entry]), false);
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
    const invalidValues = [{ number: 0 }, { number: -1 }, { amount: 0 }, { amount: -100 }].map((fields, index) => ({ ...expected, id: "invalid-" + index, rounds: [{ ...round, ...fields }] }));
    let data = JSON.stringify({ version: 1, games: [withExtra, badPlayers, badRound, ...invalidValues] });
    withStorage({ getItem: () => data, setItem: (_, value) => { data = value; } }, () => {
        assert.deepEqual(readGameArchive(), [expected]);
        const badName = { ...entry, id: "bad-name", players: entry.players.map(player => ({ ...player, name: { ...player.name, ru: { hand: [] } } })) };
        storeGameArchive([withExtra, badPlayers, badRound, badName, ...invalidValues]);
        assert.deepEqual(JSON.parse(data).games, [expected]);
    });
});

test("Archive handles unavailable browser storage", () => {
    withStorage({ getItem: () => { throw new Error("Unavailable"); }, setItem: () => { throw new Error("Unavailable"); } }, () => {
        assert.deepEqual(readGameArchive(), []);
        assert.equal(storeGameArchive([entry]), false);
    });
    withStorage({ getItem: () => null, setItem: () => { throw new Error("Quota exceeded"); } }, () => assert.equal(storeGameArchive([entry]), false));
});

test("Round history uses the engine result instead of recalculating points", () => {
    const rounds = getHistoryRounds([{ contractPlayerId: 1, contractAmount: 120, result: { roundNumber: 3, resigned: false, contractDone: false, players: [{ playerId: 0, previousPoints: 100, totalPoints: 145 }, { playerId: 1, previousPoints: 200, totalPoints: 80 }] } }]);
    assert.deepEqual(rounds, [{ number: 3, contractorId: 1, amount: 120, outcome: "failed", scores: [{ playerId: 0, total: 145, delta: 45 }, { playerId: 1, total: 80, delta: -120 }] }]);
});

test("Archive validates the local seat independently of the winner", () => {
    let data = null;
    withStorage({ getItem: () => data, setItem: (_, value) => { data = value; } }, () => {
        const current = { ...entry, humanPlayerId: 1 };
        storeGameArchive([current, { ...entry, id: "wrong-seat", humanPlayerId: 5 }]);
        assert.deepEqual(readGameArchive(), [current]);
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
