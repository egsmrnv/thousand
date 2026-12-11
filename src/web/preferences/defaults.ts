import { createGameRules } from "thousand-game";
import { DEFAULT_PLAYER_COUNT } from "../game/types.ts";
import { DEFAULT_LANGUAGE } from "../i18n.ts";
import type { UserPreferences } from "./types.ts";

export const DEFAULT_PREFERENCES: UserPreferences = {
    appearance: { felt: "green", theme: "light", deck: "auto", style: "mixed" },
    gameplay: { botSpeed: "normal", defaultPlayerCount: DEFAULT_PLAYER_COUNT, preferredRules: createGameRules() },
    general: { language: DEFAULT_LANGUAGE },
    accessibility: { cardLayout: "full", showCardDecorations: true, highlightMarriages: false, reducedMotion: false, enableLetterShortcuts: true, showKeyHints: true }
};
