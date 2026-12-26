import type { GameRules } from "thousand-game";
import type { CardStyle } from "../PlayingCard.tsx";
import type { BotSpeed } from "../game/automation.ts";
import type { GameSetup } from "../game/types.ts";
import type { Language, MessageKey } from "../i18n.ts";

export const FELT_OPTIONS = [
    ["green", "feltGreen"], ["teal", "feltTeal"], ["blue", "feltBlue"], ["violet", "feltViolet"], ["red", "feltRed"], ["orange", "feltOrange"], ["gold", "feltGold"], ["neutral", "feltNeutral"]
] as const;

export const SUIT_STYLE_OPTIONS = [
    ["mixed", "mixedSuitStyle"], ["outline", "outline"], ["filled", "filled"]
] as const satisfies readonly (readonly [CardStyle, MessageKey])[];

export const CARD_LAYOUT_OPTIONS = [
    ["full", "cardLayoutFull"], ["compact-table", "cardLayoutCompactTable"], ["compact", "cardLayoutCompact"]
] as const satisfies readonly (readonly [string, MessageKey])[];

export const VOLUME_OPTIONS = [0, 30, 60, 100] as const;

export const TEXT_SIZE_OPTIONS = [
    [100, "textSizeDefault"], [115, "textSizeLarge"], [130, "textSizeExtraLarge"]
] as const satisfies readonly (readonly [number, MessageKey])[];

export const REDUCE_MOTION_OPTIONS = [
    ["off", "reduceMotionOff"], ["game", "reduceMotionGame"], ["all", "reduceMotionAll"]
] as const satisfies readonly (readonly [string, MessageKey])[];

export type ReduceMotion = typeof REDUCE_MOTION_OPTIONS[number][0];

type Theme = "light" | "dark";

export type UserPreferences = {
    readonly audio: {
        readonly volume: typeof VOLUME_OPTIONS[number];
        readonly interfaceSounds: boolean;
        readonly cardSounds: boolean;
        readonly eventSounds: boolean;
        readonly interfaceVolume: number;
        readonly cardVolume: number;
        readonly eventVolume: number;
    };
    readonly appearance: {
        readonly felt: typeof FELT_OPTIONS[number][0];
        readonly theme: Theme;
        readonly deck: Theme | "auto";
        readonly style: CardStyle;
        readonly showCardBackPattern: boolean;
    };
    readonly gameplay: {
        readonly training: boolean;
        readonly showKnownTalon: boolean;
        readonly botSpeed: BotSpeed;
        readonly highlightMarriages: boolean;
        readonly defaultPlayerCount: GameSetup["playerCount"];
        readonly preferredRules: Readonly<GameRules>;
    };
    readonly general: {
        readonly language: Language;
    };
    readonly accessibility: {
        readonly textSize: typeof TEXT_SIZE_OPTIONS[number][0];
        readonly cardLayout: typeof CARD_LAYOUT_OPTIONS[number][0];
        readonly showCardDecorations: boolean;
        readonly reducedMotion: ReduceMotion;
        readonly enableLetterShortcuts: boolean;
        readonly showKeyHints: boolean;
    };
};
