import type { Card, CutResult, MarriageDeclaration, PlayedCard, Suit } from "thousand-game";

export type DeckShuffledEvent = { readonly kind: "deckShuffled"; readonly dealerId: number; readonly count: number };
export type CardsDealtEvent = {
    readonly kind: "cardsDealt";
    readonly dealerId: number;
    readonly cardCount: number;
    readonly recipients: readonly { readonly playerId: number; readonly count: number }[];
    readonly talonCounts: readonly [number, number];
};
export type TalonTakenEvent = { readonly kind: "talonTaken"; readonly playerId: number; readonly talonIndex: 0 | 1; readonly count: number };
export type CardsExchangedEvent = {
    readonly kind: "cardsExchanged";
    readonly playerId: number;
    readonly recipients: readonly { readonly playerId: number; readonly count: number }[];
};
export type DeckCutEvent = {
    readonly kind: "deckCut";
    readonly playerId: number;
    readonly count: number;
    readonly cutCount: number;
    readonly revealedCard: Card;
    readonly outcome: CutResult["outcome"];
    readonly dealerChange?: NonNullable<CutResult["dealerChange"]> & { readonly dealerId: number };
};

// ##############
// Confirmed presentation facts.
// Подтверждённые факты для представления.
// ##############

export type GameEvent =
    | DeckShuffledEvent
    | DeckCutEvent
    | CardsDealtEvent
    | TalonTakenEvent
    | CardsExchangedEvent
    | { readonly kind: "cardPlayed"; readonly playerId: number; readonly card: Card }
    | { readonly kind: "marriageDeclared"; readonly playerId: number; readonly marriage: MarriageDeclaration }
    | { readonly kind: "trumpChanged"; readonly playerId: number | null; readonly suit: Suit | null }
    | { readonly kind: "trickCompleted"; readonly winnerId: number; readonly trumpSuit: Suit | null; readonly cards: readonly PlayedCard[]; readonly points: number }
    | { readonly kind: "remainingTalonRevealed"; readonly winnerId: number; readonly cards: readonly Card[]; readonly points: number }
    | { readonly kind: "roundScored"; readonly winnerId: number | null; readonly contractDone: boolean; readonly resigned: boolean; readonly scores: readonly { readonly playerId: number; readonly previousPoints: number; readonly totalPoints: number }[] }
    | { readonly kind: "bidChallenged"; readonly bidderId: number; readonly challengerId: number; readonly amount: number; readonly confirmed: boolean }
    | { readonly kind: "dangerZonePenalty"; readonly dealAttempt: number; readonly playerId: number; readonly points: number }
    | { readonly kind: "dealAttemptStarted"; readonly previousDealAttempt: number; readonly dealAttempt: number };

export const NOTICE_KINDS = ["banana", "bolt", "bolts", "jacks", "nines", "bluff", "foreignTrump", "followSuit", "mustTrump", "mustBeat", "barrel", "simultaneous"] as const;

export type GameNotice = {
    readonly kind: typeof NOTICE_KINDS[number];
    readonly playerId: number;
    readonly roundNumber: number;
    readonly dealAttempt: number;
    readonly value: number;
};

export type GameEventBatch = {
    readonly notices?: readonly GameNotice[];
    readonly sessionId: string;
    readonly sequence: number;
    readonly roundNumber: number;
    readonly dealAttempt: number;
    readonly events: readonly GameEvent[];
};

export type GameEventConsumer = (batch: GameEventBatch) => void | Promise<void>;

/**
 * Delivers each batch at most once to the current screen.
 * Передаёт каждую порцию текущему экрану не более одного раза.
 */
export function createGameEventDelivery(sessionId: string, initialCursor: number): (batch: GameEventBatch, ...consumers: GameEventConsumer[]) => void {
    let cursor = initialCursor;

    return (batch, ...consumers) => {
        if (batch.sessionId !== sessionId || batch.sequence <= cursor)
            return;

        cursor = batch.sequence;
        // (!) Copy only the public batch. A consumer cannot change the next consumer's input.
        // (!) Копируем только публичную порцию. Обработчик не меняет входные данные следующего.
        for (const consume of consumers)
        {
            try {
                // (!) Never wait for an effect or retry a failed delivery.
                // (!) Не ждём завершения эффекта и не повторяем доставку при ошибке.
                const pending = consume(structuredClone(batch));
                if (pending !== undefined)
                    void Promise.resolve(pending).catch(() => {});
            } catch {
                // (!) A presentation error cannot replay a committed command.
                // (!) Ошибка представления не приводит к повтору принятой команды.
            }
        }
    };
}
