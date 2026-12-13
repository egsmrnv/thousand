import type { GameRules, CutResult, CardTransfer, Card, PlayedCard, TrickResult, RoundResult } from "thousand-game";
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
// Bid challenge result.
// Результат оспаривания ставки.
// ##############

export type BidChallengeResult = {
    readonly bidderId: number;
    readonly challengerId: number;
    readonly amount: number;
    readonly confirmed: boolean;
};

// ##############
// Completed round statistics.
// Статистика завершённой раздачи.
// ##############

export type RoundPlayerStatistics = {
    readonly playerId: number;
    readonly roundPoints: number;
    readonly tricksWon: number;
};

export type CompletedRound = {
    readonly result: RoundResult;

    readonly contractPlayerId: number;
    readonly contractAmount: number;

    readonly players: readonly RoundPlayerStatistics[];
};

// ##############
// Browser table observation.
// Наблюдение браузерного стола.
// ##############

export type TableObservation = PlayerObservation & {
    readonly dealAttempt: number;
    readonly deckCount: number;
    readonly talonCounts: readonly [number, number];
    readonly selectedTalonIndex: 0 | 1 | null;
    readonly lastCut: Omit<CutResult, "revealedCard"> | null;

    readonly handReviewPlayerId: number | null;

    readonly challengePlayerId: number | null;
    readonly lastChallenge: BidChallengeResult | null;

    readonly resignationPlayerId: number | null;

    readonly lastTrick: TrickResult | null;
    readonly lastMarriage: PlayedCard | null;
    readonly lastPlayPenalized: boolean;

    readonly roundResult: RoundResult | null;
    readonly roundHistory: readonly CompletedRound[];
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

    readonly raise: (amount: number) => void;
    readonly pass: () => void;
    readonly bidBot: () => void;

    readonly challenge: (check: boolean) => void;
    readonly challengeBot: () => void;

    readonly take: (index: 0 | 1) => void;
    readonly redealTalon: () => void;
    readonly exchange: (transfers: readonly CardTransfer[]) => void;
    readonly exchangeBot: () => void;

    readonly order: (amount: number) => void;
    readonly orderBot: () => void;

    readonly reviewResignation: (resign: boolean) => void;
    readonly reviewBotResignation: () => void;

    readonly play: (card: Card, declareMarriage?: boolean) => void;
    readonly playBot: () => void;
    readonly continueTrick: () => void;

    readonly score: () => void;
};

// ##############
// Game setup draft.
// Настройки будущей партии.
// ##############

export const PLAYER_COUNTS = [2, 3, 4] as const;
export const DEFAULT_PLAYER_COUNT = 4;

export const TABLE_DISTRIBUTION = {
    2: { active: 2, dealer: false, hand: 10, talons: 2, talonSize: 2 },
    3: { active: 3, dealer: false, hand: 7, talons: 1, talonSize: 3 },
    4: { active: 3, dealer: true, hand: 7, talons: 1, talonSize: 3 }
} as const;

export type GameSetup = {
    readonly playerCount: 2 | 3 | 4;
    readonly rules: Readonly<GameRules>;
};
