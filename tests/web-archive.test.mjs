import test from "node:test";
import assert from "node:assert/strict";
import { getHistoryRounds, readGameArchive, storeGameArchive } from "../src/web/game/archive.ts";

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
        storeGameArchive([entry]);
        assert.deepEqual(readGameArchive(), [entry]);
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
