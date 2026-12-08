import type { Card, PlayedCard, GamePhase, GameRules, TrumpState, BiddingState, ContractState, CuttingState, CardTransfer, CutResult, PlayCardResult } from "thousand-game";
import type { BotId } from "./profiles.ts";
import type { CardMemory } from "./memory.ts";

// ##############
// Computer player characteristics.
// Характеристики компьютерных игроков.
// ##############

export const BOT_DIFFICULTIES = {
    EASY: 0,
    NORMAL: 1,
    HARD: 2
} as const;

export const BOT_RISK_LEVELS = {
    LOW: 0,
    MEDIUM: 1,
    HIGH: 2
} as const;

export const BOT_BLUFF_LEVELS = {
    NEVER: 0,
    OCCASIONAL: 1,
    FREQUENT: 2
} as const;

export type BotDifficulty = (typeof BOT_DIFFICULTIES)[keyof typeof BOT_DIFFICULTIES];
export type BotRisk = (typeof BOT_RISK_LEVELS)[keyof typeof BOT_RISK_LEVELS];
export type BotBluff = (typeof BOT_BLUFF_LEVELS)[keyof typeof BOT_BLUFF_LEVELS];

export type BotLanguage = "en" | "ru";

// ##############
// Computer player profile and configuration.
// Профиль и конфигурация компьютерного игрока.
// ##############

/**
 * Постоянный профиль компьютерного игрока.
 * Permanent computer player profile.
 */
export type BotProfile = {
    readonly name: Readonly<Record<BotLanguage, string>>;
    readonly symbol: string;

    readonly difficulty: BotDifficulty;
    readonly risk: BotRisk;
    readonly bluff: BotBluff;
};

/**
 * Конфигурация компьютерного игрока в конкретной партии.
 * Computer player configuration within a specific game.
 *
 * playerId - Seat at the game table. / Место за игровым столом.
 * botId - Permanent bot identity. / Постоянный ID бота.
 */
export type BotConfig = {
    readonly playerId: number;
    readonly botId: BotId;
};

// ##############
// Player observation.
// Доступное игроку состояние партии.
// ##############

/**
 * Общедоступная информация об игроке.
 * Public player information.
 *
 * (!) Does not contain private cards.
 * (!) Не содержит закрытых карт.
 */
export type PublicPlayerState = {
    readonly playerId: number;
    readonly isActive: boolean;

    readonly handSize: number;

    readonly totalPoints: number;
    readonly roundPoints: number;
    readonly tricksWon: number;

    readonly bolts: number;
    readonly bananasRemaining: number;
    readonly barrelAttemptsUsed: number;
};

/**
 * Доступные игроку действия.
 * Available player actions.
 */
export type PlayerActions = {
    // Cutting / Снятие
    readonly maxCutCount: number | null;

    // Dealing / Раздача
    readonly canRequestRedeal: boolean;

    // Bidding / Торговля
    readonly nextBid: number | null;
    readonly canPass: boolean;
    readonly canChallenge: boolean;

    // Talon and exchange / Прикуп и обмен
    readonly talonChoices: readonly (0 | 1)[];
    readonly canRequestTalonRedeal: boolean;

    readonly exchangeRecipients: readonly number[];

    // Contract / Заказ
    readonly minContract: number | null;
    readonly maxContract: number | null;
    readonly canResign: boolean;

    // Playing / Розыгрыш
    readonly legalMoves: readonly Card[];
    readonly marriageMoves: readonly Card[];
};

/**
 * Ограниченное представление игрового состояния.
 * Restricted representation of the game state.
 *
 * (!) Only information available to the observing player.
 * (!) Только информация, доступная наблюдающему игроку.
 */
export type PlayerObservation = {
    readonly playerId: number;

    readonly phase: GamePhase;
    readonly roundNumber: number;

    readonly rules: Readonly<GameRules>;

    readonly dealerId: number;
    readonly currentPlayerId: number | null;

    // (!) Private hand of the observing player.
    readonly hand: readonly Card[];

    // (!) Public information about all players.
    readonly players: readonly PublicPlayerState[];

    readonly cutting: Readonly<CuttingState>;

    readonly bidding: Readonly<BiddingState> | null;
    readonly contract: Readonly<ContractState> | null;

    readonly trump: TrumpState;
    readonly currentTrick: readonly PlayedCard[];

    // (!) Only the visible talon cards.
    readonly visibleTalon: readonly Card[];

    // (!) Optional observer-specific memory from trusted game events.
    readonly memory?: CardMemory;

    readonly actions: PlayerActions;

    readonly winnerId: number | null;
};


// ##############
// Bot decisions.
// Решения компьютерных игроков.
// ##############

/**
 * Контекст принятия решения.
 * Decision-making context.
 *
 * (!) Optional decisions must be requested separately.
 */
export type BotDecisionStage =
    | "turn"
    | "handReview"
    | "challenge"
    | "resignation";

/**
 * Игровое решение компьютерного соперника.
 * Computer player's game decision.
 */
export type BotDecision =
    | { readonly kind: "skip" }

    // Cutting / Снятие
    | {
        readonly kind: "cut";
        readonly count: number;
    }

    // Dealing / Раздача
    | { readonly kind: "requestRedeal" }

    // Bidding / Торговля
    | {
        readonly kind: "raiseBid";
        readonly amount: number;
    }
    | { readonly kind: "passBid" }
    | { readonly kind: "challengeBid" }

    // Talon / Прикуп
    | {
        readonly kind: "takeTalon";
        readonly index: 0 | 1;
    }
    | { readonly kind: "requestTalonRedeal" }

    // Exchange / Обмен
    | {
        readonly kind: "exchangeCards";
        readonly transfers: readonly CardTransfer[];
    }

    // Contract / Заказ
    | {
        readonly kind: "declareContract";
        readonly amount: number;
    }
    | { readonly kind: "resignContract" }

    // Playing / Розыгрыш
    | {
        readonly kind: "playCard";
        readonly card: Card;
        readonly declareMarriage: boolean;
    };

/**
 * Результат исполнения решения.
 * Result of decision execution.
 */
export type BotDecisionResult =
    | { readonly kind: "applied" }
    | { readonly kind: "skipped" }
    | {
        readonly kind: "cut";
        readonly result: CutResult;
    }
    | {
        readonly kind: "challenge";
        readonly confirmed: boolean;
    }
    | {
        readonly kind: "play";
        readonly result: PlayCardResult;
    };

/**
 * Интерфейс стратегии компьютерного игрока.
 * Computer player strategy interface.
 */
export type BotStrategy = (observation: PlayerObservation, profile: BotProfile, stage: BotDecisionStage, random: () => number) => BotDecision;