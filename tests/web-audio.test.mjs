import test from "node:test";
import assert from "node:assert/strict";

import { DEFAULT_PREFERENCES } from "../src/web/preferences/defaults.ts";
import { EVENT_SOUNDS, getGameSounds, getSoundGain, SOUND_GROUPS } from "../src/web/audio/game-sounds.ts";
import { createGameEventDelivery } from "../src/web/game/events.ts";
import { DEAL_INTERVAL_UNITS, DECK_CUT_UNITS, getAnimationDuration, getDeckReviewDuration } from "../src/web/timing.ts";

test("The card mix is softer at both new and saved levels without changing interface gains", () => {
    const saved = { ...DEFAULT_PREFERENCES.audio, interfaceVolume: 33, cardVolume: 33, eventVolume: 33 };
    for (const name of ["shuffle", "cut", "deal", "play"]) {
        assert.equal(getSoundGain(name, DEFAULT_PREFERENCES.audio), .3);
        assert.equal(getSoundGain(name, saved), .2475);
    }
    assert.equal(getSoundGain("hover-card", saved), .099);
    assert.equal(getSoundGain("marriage", saved), .198);
});

test("Marriage and result recordings play without extra amplification at full and default levels", () => {
    const full = { ...DEFAULT_PREFERENCES.audio, volume: 100, eventVolume: 100 };
    for (const name of EVENT_SOUNDS) {
        assert.equal(getSoundGain(name, full), 1);
        assert.equal(getSoundGain(name, DEFAULT_PREFERENCES.audio), .24);
    }
});

test("Each preview and game cue follows the master and just its own category", () => {
    const full = { ...DEFAULT_PREFERENCES.audio, volume: 100, interfaceVolume: 100, cardVolume: 100, eventVolume: 100 };
    const names = new Set();
    for (const { toggle, level, sounds } of SOUND_GROUPS) {
        for (const name of sounds) {
            names.add(name);
            const gain = getSoundGain(name, full);
            assert(gain > 0);
            assert.equal(getSoundGain(name, { ...full, volume: 0 }), 0);
            assert.equal(getSoundGain(name, { ...full, [toggle]: false }), 0);
            assert.equal(getSoundGain(name, { ...full, [level]: 0 }), 0);
            assert.equal(getSoundGain(name, { ...full, [level]: 50 }), gain / 2);
            assert.equal(getSoundGain(name, { ...full, volume: 30, [level]: 50 }), gain * 15 / 100);
        }
    }
    assert.equal(names.size, 13);
    assert(!names.has("click"));
    assert(getSoundGain("hover-base", full) < getSoundGain("hover", full));
    assert(getSoundGain("hover-card", full) < getSoundGain("hover", full));
    for (const name of ["hover-base", "hover-card", "hover"]) {
        assert(names.has(name));
        assert.equal(getSoundGain(name, { ...full, interfaceSounds: false }), 0);
        assert.equal(getSoundGain(name, { ...full, cardSounds: false }), getSoundGain(name, full));
    }
    assert.equal(getSoundGain("play", { ...full, eventVolume: 0, interfaceSounds: false }), getSoundGain("play", full));
    assert.equal(getSoundGain("marriage", { ...full, cardVolume: 0 }), getSoundGain("marriage", full));
});

const table = { playerId: 1, players: [{ playerId: 1, isActive: true }], contract: { playerId: 1 } };
const batch = { sessionId: "local", sequence: 1, roundNumber: 1, dealAttempt: 1, events: [{ kind: "deckShuffled" }] };

function sounds(events, before = table) {
    return getGameSounds({ ...batch, events }, before, "normal", true).map(sound => sound.name);
}

test("Only fresh public actions make sounds, including a separate marriage accent", () => {
    const receive = createGameEventDelivery("local", 0);
    const heard = [];
    const play = next => heard.push(...sounds(next.events));
    receive(batch, play);
    receive(batch, play);
    receive({ ...batch, sessionId: "old", sequence: 2 }, play);
    assert.deepEqual(heard, ["shuffle"]);
    const card = { kind: "cardPlayed" };
    assert.deepEqual(sounds([card, { kind: "trickCompleted" }]), ["play"]);
    for (const playerId of [0, 1])
        assert.deepEqual(sounds([card, { kind: "marriageDeclared", playerId }, { kind: "trumpChanged" }]), ["play", playerId === 1 ? "marriage-own" : "marriage"]);
    assert.deepEqual(sounds([{ kind: "dangerZonePenalty" }, { kind: "dealAttemptStarted" }]), []);
});

test("A confirmed cut plays once and a repeated shuffle follows it even without animation", () => {
    assert.deepEqual(sounds([{ kind: "deckCut", outcome: 0 }]), ["cut"]);
    for (const outcome of [1, 2]) {
        const cut = { ...batch, events: [{ kind: "deckCut", outcome }, { kind: "dealAttemptStarted" }, ...batch.events] };
        const cues = getGameSounds(cut, table, "fast", true);
        assert.deepEqual(cues.map(cue => cue.name), ["cut", "shuffle"]);
        assert.equal(cues[0].delay, 0);
        assert.equal(cues[1].delay, getAnimationDuration(DECK_CUT_UNITS, "fast") + getDeckReviewDuration(outcome === 2, "fast"));
        const reduced = getGameSounds(cut, table, "fast", false);
        assert.deepEqual(reduced.map(cue => cue.name), ["cut", "shuffle"]);
        assert.equal(reduced[0].delay, 0);
        assert(reduced[1].delay > 0 && reduced[1].delay < cues[1].delay);
    }
    assert.equal(getGameSounds(batch, table, "fast", false)[0].delay, 0);
});

test("A deal follows the flight cadence and stays short with animations disabled", () => {
    const dealt = { ...batch, events: [{ kind: "cardsDealt", cardCount: 24 }] };
    for (const [speed, stride] of [["slow", 1], ["normal", 2], ["fast", 4]]) {
        const cues = getGameSounds(dealt, table, speed, true);
        const flights = Array.from({ length: 24 }, (_, index) => index).filter(index => index % stride === 0);
        assert.deepEqual(cues.map(cue => cue.delay), flights.map(index => getAnimationDuration(index * DEAL_INTERVAL_UNITS, speed)));
        assert(cues.every(cue => cue.name === "deal"));
        assert(new Set(cues.map(cue => cue.rate)).size > 1);
        assert.deepEqual(getGameSounds(dealt, table, speed, false).map(cue => cue.name), ["deal"]);
    }
});

test("The contract decides the round cue, the final winner takes priority even for a sitting dealer", () => {
    const defense = { ...table, contract: { playerId: 0 } };
    const dealer = { ...defense, players: [{ playerId: 1, isActive: false }] };
    const round = { kind: "roundScored", winnerId: null, contractDone: true, resigned: false };
    assert.deepEqual(sounds([round]), ["round-win"]);
    assert.deepEqual(sounds([round], defense), ["round-loss"]);
    assert.deepEqual(sounds([round], dealer), []);
    for (const resigned of [true, false]) {
        const failed = { ...round, contractDone: false, resigned };
        assert.deepEqual(sounds([failed]), ["round-loss"]);
        assert.deepEqual(sounds([failed], defense), ["round-win"]);
    }
    assert.deepEqual(sounds([{ ...round, winnerId: 0 }]), ["game-loss"]);
    assert.deepEqual(sounds([{ ...round, winnerId: 1 }], dealer), ["game-win"]);
});
