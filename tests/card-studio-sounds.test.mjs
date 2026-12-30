import test from "node:test";
import assert from "node:assert/strict";
import { SOUND_GROUPS } from "../src/web/audio/game-sounds.ts";
import { getDealDuration } from "../src/web/timing.ts";
import { demos, getDemo } from "../tools/card-studio/sound-demos.ts";

test("Studio demonstrations cover the entire game mix and keep silent transfers silent", () => {
    const names = new Set(demos.flatMap(id => getDemo(id, "normal", true).cues.map(cue => cue.name)));
    assert.deepEqual(names, new Set(SOUND_GROUPS.flatMap(group => group.sounds)));
    for (const id of ["handRedeal", "talonRedeal"])
        assert.deepEqual(getDemo(id, "normal", true).cues.map(cue => cue.name), ["shuffle"]);
    for (const id of ["talon", "exchange"])
        assert.deepEqual(getDemo(id, "normal", true).cues, []);
    for (const id of ["trick", "remaining"])
        assert.deepEqual(getDemo(id, "normal", true).cues.map(cue => cue.name), ["play"]);
});

test("Studio uses the game's deal cadence, including two talons and reduced motion", () => {
    for (const id of ["deal", "dealTwo"]) {
        for (const [speed, count] of [["slow", 24], ["normal", 12], ["fast", 6]]) {
            const { cues, events, duration } = getDemo(id, speed, true);
            assert.equal(cues.length, count);
            assert.equal(duration, getDealDuration(24, speed));
            const deal = events[0];
            assert.equal(deal.recipients.reduce((sum, hand) => sum + hand.count, 0) + deal.talonCounts[0] + deal.talonCounts[1], 24);
            assert.deepEqual(deal.talonCounts, id === "deal" ? [3, 0] : [2, 2]);
            assert.equal(getDemo(id, speed, false).cues.length, 1);
        }
    }
});

test("Studio plays grouped cues in order and distinguishes the active side", () => {
    for (const [id, name] of [["own", "marriage-own"], ["ace", "marriage-own"], ["other", "marriage"]]) {
        const { cues } = getDemo(id, "normal", true);
        assert.deepEqual(cues.map(cue => cue.name), ["play", name]);
        assert.equal(cues[1].delay, 300);
    }
    for (const id of ["retry", "changeDealer"]) {
        const { cues } = getDemo(id, "fast", true);
        assert.deepEqual(cues.map(cue => cue.name), ["cut", "shuffle"]);
        assert(cues[1].delay > 0);
        assert.equal(getDemo(id, "fast", false).cues[1].delay, 390);
    }
    for (const id of ["round-win", "round-loss", "game-win", "game-loss"])
        assert.deepEqual(getDemo(id, "normal", true).cues.map(cue => cue.name), [id]);
});
