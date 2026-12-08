import type { GameRules } from "thousand-game";
import type { CardStyle } from "../PlayingCard.tsx";
import type { BotSpeed } from "../game/automation.ts";
import type { GameSetup } from "../game/types.ts";
import type { Language } from "../i18n.ts";

export const FELT_OPTIONS = [
    ["green", "feltGreen"], ["teal", "feltTeal"], ["blue", "feltBlue"], ["violet", "feltViolet"], ["red", "feltRed"], ["orange", "feltOrange"], ["gold", "feltGold"], ["neutral", "feltNeutral"]
] as const;

type Theme = "light" | "dark";

export type UserPreferences = {
    readonly appearance: {
        readonly felt: typeof FELT_OPTIONS[number][0];
        readonly theme: Theme;
        readonly deck: Theme | "auto";
        readonly style: CardStyle;
    };
    readonly gameplay: {
        readonly botSpeed: BotSpeed;
        readonly defaultPlayerCount: GameSetup["playerCount"];
        readonly preferredRules: Readonly<GameRules>;
    };
    readonly general: {
        readonly language: Language;
    };
    readonly accessibility: {
        readonly reducedMotion: boolean;
        readonly enableLetterShortcuts: boolean;
        readonly showKeyHints: boolean;
    };
};
