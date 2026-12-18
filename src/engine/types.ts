import type { SUITS, RANKS, GAME_PHASES } from "./constants.ts";
import type { GameRules } from "./settings.ts";

export type Suit = (typeof SUITS)[keyof typeof SUITS];

export type Rank = (typeof RANKS)[keyof typeof RANKS];

export type GamePhase = (typeof GAME_PHASES)[keyof typeof GAME_PHASES];

export type Card = {
    readonly suit: Suit;
    readonly rank: Rank;
};

/**
 * Card played by a player in a trick. / Сыгранная карта во взятке.
*/
export type PlayedCard = {
    readonly playerId: number;
    readonly card: Card;
};

export type PlayerState = {
    readonly id: number,
    hand: readonly Card[],
    totalPoints: number,
    roundPoints: number,
    tricksWon: number,
    bolts: number,
    bananasRemaining: number,
    barrelAttemptsUsed:	number
};

export type TrumpState = {
    readonly suit: Suit;
    readonly playerId: number;
} | {
    readonly suit: null;
    readonly playerId: null;
};

export type GameState = {
    readonly rules: Readonly<GameRules>;
    players: readonly PlayerState[];
    cutting: CuttingState;

    bidding: BiddingState | null;
    exchange: ExchangeState | null;
    contract: ContractState | null;

    phase: GamePhase;
    roundNumber: number;
    dealAttempt: number; // Increments on a new deal, redeal or cutting penalty.
    roundResult: RoundResult | null;

    deck: readonly Card[];
    talon: readonly Card[];
    secondTalon: readonly Card[]; // for 2-player game

    dealerId: number;
    currentPlayerId: number | null;

    trump: TrumpState;
    currentTrick: readonly PlayedCard[];

    winnerId: number | null;
};

/**
 * Состояние снятия колоды (чтобы отслеживать сколько выпало нежелательных карт для штрафа).
 * Deck cutting state (to detect the number of illegal cards for penalty).
*/
export type CuttingState = {
    revealedCard: Card | null; // Last card shown during cutting; cleared when a fresh deck is prepared.
    jackCount: number;
    nineCount: number;
};

/**
 * revealedCard - какая карта открылась после снятия / opened card after cutting
 * 0.success - Можно раздавать
 * 1.retry - Повторить
 * 2.dealerChanged - Право сдачи переходит другому
*/
export type CutResult = {
    readonly revealedCard: Card;
    readonly outcome: 0 | 1 | 2; // "success" | "retry" | "dealerChanged";
    readonly dealerChange?: {
        readonly jackCount: number;
        readonly nineCount: number;
        readonly penalty: { readonly playerId: number; readonly points: number } | null;
    };
};

/**
 * Состояние торговли.
 * Bidding state.
*/
export type BiddingState = {
    currentBid: number;
    highestBidderId: number;
    passedPlayerIds: readonly number[];
    hasRaised: boolean;
    challengeOpen: boolean;
};

/**
 * Состояние получения прикупа и обмена картами.
*/
export type ExchangeState = {
    readonly talonIndex: 0 | 1;
    readonly selectedTalon: readonly Card[];
    readonly dealerTalonPoints: number;
};

/**
 * Карта, передаваемая сопернику.
 * Card transferred to an opponent.
*/
export type CardTransfer = {
    readonly recipientId: number;
    readonly card: Card;
};

/**
 * Окончательный заказ игрока.
 * Final contract of the bidding-phase winner.
*/
export type ContractState = {
    readonly playerId: number;
    readonly amount: number;
    readonly resigned: boolean;
};

/**
 * Результат завершённой взятки.
 * Completed trick result.
*/
export type TrickResult = {
    readonly dealAttempt: number;
    readonly trumpSuit: Suit | null;
    readonly cards: readonly PlayedCard[];
    readonly winnerId: number;
    readonly points: number;
    readonly remainingTalon: readonly Card[];
};

export type MarriageDeclaration = {
    readonly kind: "suit";
    readonly suit: Suit;
    readonly points: number;
} | {
    readonly kind: "ace";
    readonly points: number;
};

/**
 * Результат команды хода. outcome: 0 - сыгран, 1 - оштрафован
 * Card play result. outcome: 0 - played, 1 - penalized
*/
export type PlayCardResult = {
    readonly outcome: 0;
    readonly played: PlayedCard;
    readonly marriage: MarriageDeclaration | null;
    readonly completedTrick: TrickResult | null;
} | {
    readonly outcome: 1;
    readonly penalty: { readonly playerId: number; readonly points: number; readonly reason: "foreignTrump" | "followSuit" | "mustTrump" | "mustBeat" };
};

/**
 * Результат подсчёта очков отдельного игрока (!до бочки).
 * Player round score (!before barrel).
 */
export type PlayerRoundScore = {
    readonly playerId: number;
    readonly isActive: boolean;
    readonly wasOnBarrel: boolean;

    readonly previousPoints: number;
    readonly baseDelta: number;
    readonly pointsAfterBase: number;

    readonly boltDelta: number;
    readonly bolts: number;
    readonly boltAdded: boolean;

    readonly totalPoints: number;
    readonly barrelAttemptsUsed: number;
};

export type ResignationBaseScore = Pick<PlayerRoundScore, "playerId" | "isActive" | "wasOnBarrel" | "baseDelta">;

/**
 * Очки всех игроков.
 * Scores of all players.
 */
export type RoundScoreResult = {
    readonly resigned: boolean;
    readonly contractDone: boolean;
    readonly players: readonly PlayerRoundScore[];
};

/**
 * Итоговый результат игрока после обработки бочки.
 * Final player score after barrel resolution.
 */
export type FinalPlayerRoundScore = PlayerRoundScore & {
    readonly barrelDelta: number;
};

/**
 * Итоговый результат раздачи.
 * Final round result.
 */
export type RoundResult = {
    readonly roundNumber: number;
    readonly resigned: boolean;
    readonly contractDone: boolean;
    readonly winnerId: number | null;
    readonly players: readonly FinalPlayerRoundScore[];
};
