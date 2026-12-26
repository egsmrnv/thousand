import { createGameRules } from "thousand-game";
import { DEFAULT_PLAYER_COUNT } from "../game/types.ts";
import { DEFAULT_LANGUAGE } from "../i18n.ts";
import type { UserPreferences } from "./types.ts";

export const DEFAULT_PREFERENCES: UserPreferences = {
    audio: { volume: 60, interfaceSounds: true, cardSounds: true, eventSounds: true, interfaceVolume: 100, cardVolume: 100, eventVolume: 100 },
    appearance: { felt: "green", theme: "light", deck: "auto", style: "mixed", showCardBackPattern: true },
    gameplay: { training: false, showKnownTalon: true, botSpeed: "normal", highlightMarriages: true, defaultPlayerCount: DEFAULT_PLAYER_COUNT, preferredRules: createGameRules() },
    general: { language: DEFAULT_LANGUAGE },
    accessibility: { textSize: 100, cardLayout: "full", showCardDecorations: true, reducedMotion: "off", enableLetterShortcuts: true, showKeyHints: true }
};
