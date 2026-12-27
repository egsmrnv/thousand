import assert from "node:assert/strict";
import test from "node:test";

import { DEFAULT_PREFERENCES } from "../src/web/preferences/defaults.ts";
import { readPreferences, storePreferences } from "../src/web/preferences/storage.ts";
import { getMotionPolicy } from "../src/web/motion.ts";

const key = "thousand.preferences";
const legacyKey = "thousand.table.design";

function makeStorage(entries = []) {
    const values = new Map(entries);
    return {
        getItem: name => values.get(name) ?? null,
        setItem: (name, value) => values.set(name, value)
    };
}

test("New preferences default to English and preserve a saved Russian language", () => {
    const storage = makeStorage();
    assert.equal(readPreferences(storage).general.language, "en");
    storePreferences({ ...DEFAULT_PREFERENCES, general: { language: "ru" } }, storage);
    assert.equal(readPreferences(storage).general.language, "ru");
});

test("Preferences migrate every saved design value and keep new defaults", () => {
    const legacy = { felt: "violet", theme: "dark", deck: "light", style: "filled", botSpeed: "fast", language: "en", showKeyHints: false };
    const storage = makeStorage([[legacyKey, JSON.stringify(legacy)], [key, "{"]]);
    const preferences = readPreferences(storage);

    assert.deepEqual(preferences, {
        audio: DEFAULT_PREFERENCES.audio,
        appearance: { felt: "violet", theme: "dark", deck: "light", style: "filled", showCardBackPattern: true },
        gameplay: { ...DEFAULT_PREFERENCES.gameplay, botSpeed: "fast" },
        general: { language: "en" },
        accessibility: { ...DEFAULT_PREFERENCES.accessibility, showKeyHints: false }
    });
    storePreferences(preferences, storage);
    assert.deepEqual(JSON.parse(storage.getItem(key)), { version: 2, preferences });
    assert.deepEqual(readPreferences(storage), preferences);
});

test("Preferences restore invalid fields and preserve independent valid values", () => {
    const preferences = {
        appearance: { felt: "invalid", theme: "dark", deck: 123, style: ["filled"], showCardBackPattern: "false" },
        gameplay: { botSpeed: "slow", defaultPlayerCount: "2", preferredRules: { enableBananas: true, enableDangerZone: "true", mustTrump: false, unrelated: false } },
        general: null,
        accessibility: { textSize: "115", cardLayout: "unknown", showCardDecorations: "false", highlightMarriages: "true", reducedMotion: true, enableLetterShortcuts: null, showKeyHints: false }
    };
    const storage = makeStorage([[key, JSON.stringify({ version: 1, preferences })]]);
    const restored = readPreferences(storage);

    assert.deepEqual(restored, {
        audio: DEFAULT_PREFERENCES.audio,
        appearance: { ...DEFAULT_PREFERENCES.appearance, theme: "dark" },
        gameplay: { ...DEFAULT_PREFERENCES.gameplay, botSpeed: "slow", preferredRules: { ...DEFAULT_PREFERENCES.gameplay.preferredRules, enableBananas: true, mustTrump: false } },
        general: DEFAULT_PREFERENCES.general,
        accessibility: { ...DEFAULT_PREFERENCES.accessibility, reducedMotion: "all", showKeyHints: false }
    });
});

test("Boolean motion migrates without discarding other preferences", () => {
    for (const [saved, mode] of [[false, "off"], [true, "all"]])
    {
        const accessibility = { ...DEFAULT_PREFERENCES.accessibility, reducedMotion: saved, textSize: 130 };
        const storage = makeStorage([[key, JSON.stringify({ version: 1, preferences: { ...DEFAULT_PREFERENCES, accessibility } })]]);
        const restored = readPreferences(storage);
        assert.deepEqual(restored.accessibility, { ...accessibility, reducedMotion: mode });
        storePreferences(restored, storage);
        assert.equal(JSON.parse(storage.getItem(key)).version, 2);
        assert.deepEqual(readPreferences(storage), restored);
    }
});

test("Motion choices round-trip and accessibility reset restores off", () => {
    const storage = makeStorage();
    for (const reducedMotion of ["off", "game", "all"])
    {
        const preferences = { ...DEFAULT_PREFERENCES, general: { language: "ru" }, accessibility: { ...DEFAULT_PREFERENCES.accessibility, reducedMotion } };
        storePreferences(preferences, storage);
        assert.deepEqual(readPreferences(storage), preferences);
        storePreferences({ ...preferences, accessibility: DEFAULT_PREFERENCES.accessibility }, storage);
        assert.equal(readPreferences(storage).accessibility.reducedMotion, "off");
        assert.equal(readPreferences(storage).general.language, "ru");
    }
    storePreferences(DEFAULT_PREFERENCES, storage);
    assert.deepEqual(readPreferences(storage), DEFAULT_PREFERENCES);
});

test("Missing or unusable motion in the current schema defaults to off", () => {
    for (const reducedMotion of [undefined, null, true, "unknown"])
    {
        const storage = makeStorage([[key, JSON.stringify({ version: 2, preferences: { accessibility: { reducedMotion, showKeyHints: false } } })]]);
        assert.deepEqual(readPreferences(storage).accessibility, { ...DEFAULT_PREFERENCES.accessibility, showKeyHints: false });
    }
});

test("System reduced motion overrides all saved motion policies", () => {
    for (const [mode, gameAnimations, interfaceMotion] of [["off", true, true], ["game", false, true], ["all", false, false]])
    {
        assert.deepEqual(getMotionPolicy(mode, false), { gameAnimations, interfaceMotion });
        assert.deepEqual(getMotionPolicy(mode, true), { gameAnimations: false, interfaceMotion: false });
    }
});

test("Text size defaults to 100 for older preferences and respects saved choices", () => {
    const storage = makeStorage([[key, JSON.stringify({ version: 1, preferences: { accessibility: { showKeyHints: false } } })]]);
    const preferences = readPreferences(storage);
    assert.equal(preferences.accessibility.textSize, 100);
    assert.equal(preferences.accessibility.showKeyHints, false);

    for (const textSize of [115, 130]) {
        storePreferences({ ...preferences, accessibility: { ...preferences.accessibility, textSize } }, storage);
        assert.equal(readPreferences(storage).accessibility.textSize, textSize);
    }
    storePreferences({ ...preferences, accessibility: DEFAULT_PREFERENCES.accessibility }, storage);
    assert.equal(readPreferences(storage).accessibility.textSize, 100);
});

test("Card presentation preferences survive saving and reading", () => {
    const storage = makeStorage();
    for (const cardLayout of ["full", "compact-table", "compact"]) {
        for (const style of ["mixed", "outline", "filled"]) {
            const preferences = {
                ...DEFAULT_PREFERENCES,
                appearance: { ...DEFAULT_PREFERENCES.appearance, style, showCardBackPattern: false },
                gameplay: { ...DEFAULT_PREFERENCES.gameplay, highlightMarriages: false },
                accessibility: { ...DEFAULT_PREFERENCES.accessibility, cardLayout, showCardDecorations: false }
            };
            storePreferences(preferences, storage);
            assert.deepEqual(readPreferences(storage), preferences);
        }
    }
});

test("The marriage highlight preference moves from accessibility to gameplay", () => {
    assert.equal(readPreferences(makeStorage()).gameplay.highlightMarriages, true);

    for (const highlightMarriages of [true, false]) {
        const storage = makeStorage([[key, JSON.stringify({ version: 1, preferences: { accessibility: { highlightMarriages } } })]]);
        assert.equal(readPreferences(storage).gameplay.highlightMarriages, highlightMarriages);

        const preferences = { ...DEFAULT_PREFERENCES, gameplay: { ...DEFAULT_PREFERENCES.gameplay, highlightMarriages: !highlightMarriages } };
        storePreferences(preferences, storage);
        assert.deepEqual(readPreferences(storage), preferences);
    }
});

test("Versioned preferences take precedence over old design, including defaults saved by reset", () => {
    const storage = makeStorage([[legacyKey, JSON.stringify({ theme: "dark" })]]);
    storePreferences(DEFAULT_PREFERENCES, storage);
    assert.deepEqual(readPreferences(storage), DEFAULT_PREFERENCES);
});

test("Preferences persist only known fields, including nested rule settings", () => {
    const storage = makeStorage();
    const gameplay = DEFAULT_PREFERENCES.gameplay;
    storePreferences({
        ...DEFAULT_PREFERENCES,
        hand: ["private"],
        gameplay: { ...gameplay, deck: [], preferredRules: { ...gameplay.preferredRules, talon: [] } }
    }, storage);
    assert.deepEqual(JSON.parse(storage.getItem(key)).preferences, DEFAULT_PREFERENCES);
});

test("Preferences do not overwrite settings created by a newer version", () => {
    const newer = JSON.stringify({ version: 3, preferences: { extra: true } });
    const storage = makeStorage([[key, newer]]);
    assert.deepEqual(readPreferences(storage), DEFAULT_PREFERENCES);
    storePreferences(DEFAULT_PREFERENCES, storage);
    assert.equal(storage.getItem(key), newer);
});

test("Preferences use defaults when storage is blocked or contains no usable record", () => {
    const blocked = {
        getItem() { throw new Error("Blocked"); },
        setItem() { throw new Error("Blocked"); }
    };
    const corrupt = makeStorage([[key, "[]"], [legacyKey, "broken"]]);
    assert.deepEqual(readPreferences(blocked), DEFAULT_PREFERENCES);
    assert.deepEqual(readPreferences(corrupt), DEFAULT_PREFERENCES);
    assert.doesNotThrow(() => storePreferences(DEFAULT_PREFERENCES, blocked));
});

test("Writing preferences tolerates exhausted storage", () => {
    const storage = {
        getItem: () => null,
        setItem() { throw new Error("Quota exceeded"); }
    };
    assert.doesNotThrow(() => storePreferences(DEFAULT_PREFERENCES, storage));
});

test("Training defaults to off, rejects non-booleans and persists independently", () => {
    const storage = makeStorage([[key, JSON.stringify({ version: 2, preferences: { gameplay: { training: "yes", botSpeed: "fast" } } })]]);
    const initial = readPreferences(storage);
    assert.equal(initial.gameplay.training, false);
    for (const training of [true, false]) {
        const preferences = { ...initial, gameplay: { ...initial.gameplay, training } };
        storePreferences(preferences, storage);
        assert.deepEqual(readPreferences(storage), preferences);
    }
});

test("The exposed talon hint defaults to visible and persists both choices", () => {
    for (const gameplay of [{}, { showKnownTalon: "false" }]) {
        const storage = makeStorage([[key, JSON.stringify({ version: 2, preferences: { gameplay } })]]);
        const initial = readPreferences(storage);
        assert.equal(initial.gameplay.showKnownTalon, true);
        for (const showKnownTalon of [false, true]) {
            storePreferences({ ...initial, gameplay: { ...initial.gameplay, showKnownTalon } }, storage);
            assert.equal(readPreferences(storage).gameplay.showKnownTalon, showKnownTalon);
        }
    }
});

test("All three sound levels start at 40 percent and keep explicit saved levels", () => {
    const { audio } = DEFAULT_PREFERENCES;
    assert.deepEqual([audio.interfaceVolume, audio.cardVolume, audio.eventVolume], [40, 40, 40]);
    assert.equal(readPreferences(makeStorage([[key, JSON.stringify({ version: 2, preferences: { audio: { cardVolume: 33 } } })]])).audio.cardVolume, 33);
    const storage = makeStorage([[key, JSON.stringify({ version: 2, preferences: { audio: { interfaceVolume: 100, cardVolume: 0 } } })]]);
    assert.deepEqual(readPreferences(storage).audio, { ...audio, interfaceVolume: 100, cardVolume: 0 });
});

test("Game volume persists, including mute, and rejects invalid storage values", () => {
    for (const volume of [0, 30, 60, 100, -1, 101, "0", null]) {
        const storage = makeStorage([[key, JSON.stringify({ version: 2, preferences: { audio: { volume } } })]]);
        const preferences = readPreferences(storage);
        assert.equal(preferences.audio.volume, [0, 30, 60, 100].includes(volume) ? volume : DEFAULT_PREFERENCES.audio.volume);
        storePreferences(preferences, storage);
        assert.deepEqual(readPreferences(storage), preferences);
    }
});

test("Interface, card and result sounds can be muted independently of the master volume", () => {
    const storage = makeStorage();
    for (const interfaceSounds of [false, true]) {
        for (const cardSounds of [false, true]) {
            for (const eventSounds of [false, true]) {
                const audio = { ...DEFAULT_PREFERENCES.audio, volume: 30, interfaceSounds, cardSounds, eventSounds, interfaceVolume: 17, cardVolume: 0, eventVolume: 83 };
                storePreferences({ ...DEFAULT_PREFERENCES, audio }, storage);
                assert.deepEqual(readPreferences(storage).audio, audio);
            }
        }
    }

    for (const audio of [{ volume: 30 }, { volume: 30, interfaceSounds: 0, cardSounds: "false", eventSounds: null }, { volume: 30, interfaceVolume: -1, cardVolume: 101, eventVolume: 0.5 }, { volume: 30, interfaceVolume: "50", cardVolume: false, eventVolume: null }]) {
        storage.setItem(key, JSON.stringify({ version: 2, preferences: { audio } }));
        assert.deepEqual(readPreferences(storage).audio, { ...DEFAULT_PREFERENCES.audio, volume: 30 });
    }
});
