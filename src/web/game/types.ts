import type { GameRules, CutResult } from "thousand-game";
import type { BotId, PlayerObservation } from "../../bots/index.ts";

// ##############
// Browser game configuration.
// Конфигурация браузерной партии.
// ##############

export type GameConfiguration = {
    readonly playerCount: 2 | 3 | 4;
    readonly rules?: Partial<GameRules>;
    readonly opponents: readonly BotId[];
};

// ##############
// Browser game random sources.
// Источники случайных чисел.
// ##############

export type GameRandomSources = {
    readonly game?: () => number;
    readonly bots?: () => number;
};

// ##############
// Browser table observation.
// Наблюдение браузерного стола.
// ##############

export type TableObservation = PlayerObservation & {
    readonly deckCount: number;

    readonly talonCounts: readonly [number, number];

    readonly selectedTalonIndex: 0 | 1 | null;

    readonly handReviewPlayerId: number | null;
};

// ##############
// Browser game controller.
// Контроллер браузерной партии.
// ##############

export type GameController = {
    readonly humanPlayerId: number;

    readonly getObservation: () => TableObservation;
    readonly getBotId: (playerId: number) => BotId | undefined;

    readonly start: () => void;

    readonly cut: (count: number) => CutResult;
    readonly cutBot: () => CutResult;

    readonly deal: () => void;

    readonly reviewHand: (redeal: boolean) => void;
    readonly reviewBot: () => void;
};

// ##############
// Game setup draft.
// Настройки будущей партии.
// ##############

export type GameSetup = {
    readonly playerCount: 2 | 3 | 4;
    readonly rules: Readonly<GameRules>;
};