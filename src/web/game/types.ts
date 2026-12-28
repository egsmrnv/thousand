import type { PlayerCommand } from "../../multiplayer/protocol.ts";
import type { PublicProfile } from "../../multiplayer/profile.ts";
import type { GameRules, CutResult, CardTransfer, Card, Suit, PlayedCard, MarriageDeclaration, TrickResult, ResignationBaseScore, RoundResult } from "thousand-game";
import type { BotId, PlayerObservation } from "../../bots/index.ts";
import type { GameEventBatch, GameNotice } from "./events.ts";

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
    readonly ownMarriages: readonly { readonly kind: Suit | "ace"; readonly declared: boolean }[];

    readonly contractPlayerId: number;
    readonly contractAmount: number;

    readonly players: readonly RoundPlayerStatistics[];
};

// ##############
// Browser table observation.
// Наблюдение браузерного стола.
// ##############

export type TableObservation = PlayerObservation & {
    readonly profiles?: readonly PublicProfile[];
    readonly dealAttempt: number;
    readonly deckCount: number;
    readonly talonCounts: readonly [number, number];
    readonly selectedTalonIndex: 0 | 1 | null;
    readonly lastCut: Omit<CutResult, "revealedCard"> | null;

    readonly handReviewPlayerId: number | null;

    readonly confirmedBids: Readonly<Partial<Record<number, number>>>;
    readonly challengePlayerId: number | null;
    readonly lastChallenge: BidChallengeResult | null;

    readonly resignationPlayerId: number | null;
    readonly resignationBaseScores: readonly ResignationBaseScore[] | null;

    readonly lastTrick: TrickResult | null;
    readonly lastMarriage: (PlayedCard & MarriageDeclaration) | null;
    readonly trickMarriageCardId: number | null;
    readonly lastPlayPenalized: boolean;

    readonly roundResult: RoundResult | null;
    readonly notices: readonly GameNotice[];
    readonly roundHistory: readonly CompletedRound[];
};

export type GameUpdate = {
    readonly observation: TableObservation;
    readonly batch: GameEventBatch;
};

// ##############
// Browser game controller.
// Контроллер браузерной партии.
// ##############

export type GameController = {
    readonly record?: (command: PlayerCommand) => void;
    readonly humanPlayerId: number;
    readonly sessionId: string;

    readonly getObservation: () => TableObservation;
    readonly getEventCursor: () => number;
    readonly getBotId: (playerId: number) => BotId | undefined;

    readonly start: () => GameUpdate;

    readonly cut: (count: number) => CutResult & GameUpdate;
    readonly cutBot: () => CutResult & GameUpdate;

    readonly deal: () => GameUpdate;

    readonly reviewHand: (redeal: boolean) => GameUpdate | void;
    readonly reviewBot: () => GameUpdate | void;

    readonly raise: (amount: number) => GameUpdate;
    readonly pass: () => GameUpdate;
    readonly bidBot: () => GameUpdate;

    readonly challenge: (check: boolean) => GameUpdate | void;
    readonly challengeBot: () => GameUpdate | void;

    readonly take: (index: 0 | 1) => GameUpdate;
    readonly redealTalon: () => GameUpdate;
    readonly exchange: (transfers: readonly CardTransfer[]) => GameUpdate;
    readonly exchangeBot: () => GameUpdate;

    readonly order: (amount: number) => GameUpdate;
    readonly orderBot: () => GameUpdate;

    readonly reviewResignation: (resign: boolean) => GameUpdate | void;
    readonly reviewBotResignation: () => GameUpdate | void;

    readonly play: (card: Card, declareMarriage?: boolean) => GameUpdate;
    readonly playBot: () => GameUpdate;
    readonly continueTrick: () => void;

    readonly score: () => GameUpdate;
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
