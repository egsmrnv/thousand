import { PLAYER_COUNTS } from "../game/types.ts";
import { DEFAULT_PREFERENCES } from "./defaults.ts";
import { CARD_LAYOUT_OPTIONS, FELT_OPTIONS, REDUCE_MOTION_OPTIONS, SUIT_STYLE_OPTIONS, TEXT_SIZE_OPTIONS, VOLUME_OPTIONS } from "./types.ts";
import type { UserPreferences } from "./types.ts";

const STORAGE_KEY = "thousand.preferences";
const LEGACY_STORAGE_KEY = "thousand.table.design";
const STORAGE_VERSION = 2;

type PreferencesStorage = Pick<Storage, "getItem" | "setItem">;

function record(value: unknown): Record<string, unknown> | undefined {
    if (typeof value === "object" && value !== null && !Array.isArray(value))
        return value as Record<string, unknown>;
}

function parseRecord(value: string | null): Record<string, unknown> | undefined {
    try {
        return value === null ? undefined : record(JSON.parse(value));
    } catch {
        return undefined;
    }
}

function choice<T>(value: unknown, options: readonly T[], fallback: T): T {
    return options.find(option => option === value) ?? fallback;
}

function percent(value: unknown, fallback: number): number {
    return typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= 100 ? value : fallback;
}

function boolean(value: unknown, fallback: boolean): boolean {
    return typeof value === "boolean" ? value : fallback;
}

function validatePreferences(value: Record<string, unknown>, legacyMotion = false): UserPreferences {
    const audio = record(value.audio);
    const appearance = record(value.appearance);
    const gameplay = record(value.gameplay);
    const general = record(value.general);
    const accessibility = record(value.accessibility);
    const defaults = DEFAULT_PREFERENCES;
    const savedMotion = accessibility?.reducedMotion;
    const motionChoice = legacyMotion && typeof savedMotion === "boolean" ? (savedMotion ? "all" : "off") : savedMotion;

    const storedRules = record(gameplay?.preferredRules);
    const preferredRules = { ...defaults.gameplay.preferredRules };
    for (const key of Object.keys(preferredRules) as (keyof typeof preferredRules)[])
        preferredRules[key] = boolean(storedRules?.[key], preferredRules[key] === true);

    return {
        audio: {
            volume: choice(audio?.volume, VOLUME_OPTIONS, defaults.audio.volume),
            interfaceSounds: boolean(audio?.interfaceSounds, defaults.audio.interfaceSounds),
            cardSounds: boolean(audio?.cardSounds, defaults.audio.cardSounds),
            eventSounds: boolean(audio?.eventSounds, defaults.audio.eventSounds),
            interfaceVolume: percent(audio?.interfaceVolume, defaults.audio.interfaceVolume),
            cardVolume: percent(audio?.cardVolume, defaults.audio.cardVolume),
            eventVolume: percent(audio?.eventVolume, defaults.audio.eventVolume)
        },
        appearance: {
            felt: FELT_OPTIONS.find(([felt]) => felt === appearance?.felt)?.[0] ?? defaults.appearance.felt,
            theme: choice(appearance?.theme, ["light", "dark"], defaults.appearance.theme),
            deck: choice(appearance?.deck, ["auto", "light", "dark"], defaults.appearance.deck),
            style: choice(appearance?.style, SUIT_STYLE_OPTIONS.map(([style]) => style), defaults.appearance.style),
            showCardBackPattern: boolean(appearance?.showCardBackPattern, defaults.appearance.showCardBackPattern)
        },
        gameplay: {
            showKnownTalon: boolean(gameplay?.showKnownTalon, defaults.gameplay.showKnownTalon),
            training: boolean(gameplay?.training, defaults.gameplay.training),
            botSpeed: choice(gameplay?.botSpeed, ["slow", "normal", "fast"], defaults.gameplay.botSpeed),
            highlightMarriages: boolean(gameplay?.highlightMarriages, boolean(accessibility?.highlightMarriages, defaults.gameplay.highlightMarriages)),
            defaultPlayerCount: choice(gameplay?.defaultPlayerCount, PLAYER_COUNTS, defaults.gameplay.defaultPlayerCount),
            preferredRules
        },
        general: { language: choice(general?.language, ["ru", "en"], defaults.general.language) },
        accessibility: {
            textSize: choice(accessibility?.textSize, TEXT_SIZE_OPTIONS.map(([size]) => size), defaults.accessibility.textSize),
            cardLayout: choice(accessibility?.cardLayout, CARD_LAYOUT_OPTIONS.map(([layout]) => layout), defaults.accessibility.cardLayout),
            showCardDecorations: boolean(accessibility?.showCardDecorations, defaults.accessibility.showCardDecorations),
            reducedMotion: choice(motionChoice, REDUCE_MOTION_OPTIONS.map(([mode]) => mode), defaults.accessibility.reducedMotion),
            enableLetterShortcuts: boolean(accessibility?.enableLetterShortcuts, defaults.accessibility.enableLetterShortcuts),
            showKeyHints: boolean(accessibility?.showKeyHints, defaults.accessibility.showKeyHints)
        }
    };
}

export function readPreferences(storage?: PreferencesStorage): UserPreferences {
    try {
        const source = storage ?? localStorage;
        const saved = parseRecord(source.getItem(STORAGE_KEY));
        const preferences = record(saved?.preferences);
        if ((saved?.version === STORAGE_VERSION || saved?.version === 1) && preferences !== undefined)
            return validatePreferences(preferences, saved.version === 1);

        const legacy = parseRecord(source.getItem(LEGACY_STORAGE_KEY));
        if (legacy !== undefined)
            return validatePreferences({ appearance: legacy, gameplay: legacy, general: legacy, accessibility: legacy }, true);
    } catch {
        // Browser storage can be unavailable. / Хранилище браузера может быть недоступно.
    }

    return DEFAULT_PREFERENCES;
}

export function storePreferences(preferences: UserPreferences, storage?: PreferencesStorage): void {
    try {
        const target = storage ?? localStorage;
        const saved = parseRecord(target.getItem(STORAGE_KEY));
        // Preserve data written by a newer client. / Сохраняем данные более новой версии клиента.
        if (typeof saved?.version === "number" && saved.version > STORAGE_VERSION)
            return;

        target.setItem(STORAGE_KEY, JSON.stringify({ version: STORAGE_VERSION, preferences: validatePreferences(preferences) }));
    } catch {
        // Keep preferences in memory. / Настройки продолжают действовать в этой сессии.
    }
}
