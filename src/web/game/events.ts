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
    | { readonly kind: "redealRequested"; readonly playerId: number; readonly source: "hand" | "talon" }
    | { readonly kind: "biddingOpened"; readonly playerId: number; readonly amount: number }
    | { readonly kind: "bidRaised"; readonly playerId: number; readonly amount: number }
    | { readonly kind: "bidPassed"; readonly playerId: number }
    | { readonly kind: "contractDeclared"; readonly playerId: number; readonly amount: number }
    | { readonly kind: "contractResigned"; readonly playerId: number }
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

const CANCELLATION_ALERTS = ["banana", "jacks", "nines", "bluff", "foreignTrump", "followSuit", "mustTrump", "mustBeat"] as const;
const ALERT_KINDS = [...CANCELLATION_ALERTS, "bolt", "bolts", "barrel", "simultaneous"] as const;

export const NOTICE_KINDS = [...ALERT_KINDS, "attempt", "cut", "cutRetry", "dealerChange", "dealt", "handRedeal", "talonRedeal", "opening", "bid", "pass", "challenge", "justified", "talon", "exchange", "contract", "resignation", "marriage", "aceMarriage", "trump", "trick", "remainingTalon", "enteredBarrel", "staysOnBarrel", "scoreReset", "victory"] as const;

export type GameNotice = {
    readonly kind: typeof NOTICE_KINDS[number];
    readonly playerId: number;
    readonly roundNumber: number;
    readonly dealAttempt: number;
    readonly value: number;
};

export function copyNotice({ roundNumber, dealAttempt, playerId, kind, value }: GameNotice): GameNotice {
    return { roundNumber, dealAttempt, playerId, kind, value };
}

export function isAlert(item: GameNotice): boolean {
    return ALERT_KINDS.some(kind => kind === item.kind);
}

// (!) A v2 archive may end a round's log with a cancellation and no record of the next deal.
// (!) В архиве v2 последней записью раздачи могла быть отмена без записи о следующей сдаче.
export function isCancellationAlert(item: GameNotice): boolean {
    return CANCELLATION_ALERTS.some(kind => kind === item.kind);
}

export function isPersonalNotice(item: GameNotice, playerId: number): boolean {
    return item.playerId === playerId && (item.kind === "banana" || item.kind === "bolt");
}

export type GameEventBatch = {
    readonly notices?: readonly GameNotice[];
    readonly sessionId: string;
    readonly sequence: number;
    readonly roundNumber: number;
    readonly dealAttempt: number;
    readonly events: readonly GameEvent[];
};

/**
 * Project only public milestones. No hands, card arrays, talon index or command payloads.
 * В журнал попадают только публичные факты без рук, массивов карт, номера прикупа и команд.
 */
export function getHistoryNotices(batch: GameEventBatch): GameNotice[] {
    const { roundNumber, dealAttempt, events } = batch;
    const change = events.find(event => event.kind === "dealAttemptStarted");
    const previous = change?.previousDealAttempt ?? dealAttempt;
    const items: GameNotice[] = [];

    function add(kind: GameNotice["kind"], playerId: number, value = 0, attempt = previous): void {
        items.push({ kind, playerId, value, roundNumber, dealAttempt: attempt });
    }

    for (const event of events) {
        switch (event.kind) {
            case "deckCut":
                add(event.outcome === 0 ? "cut" : event.outcome === 1 ? "cutRetry" : "dealerChange", event.playerId, event.cutCount);
                break;
            case "cardsDealt": add("dealt", event.dealerId, event.cardCount); break;
            case "redealRequested": add(event.source === "hand" ? "handRedeal" : "talonRedeal", event.playerId); break;
            case "biddingOpened": add("opening", event.playerId, event.amount); break;
            case "bidRaised": add("bid", event.playerId, event.amount); break;
            case "bidPassed": add("pass", event.playerId); break;
            case "bidChallenged":
                add("challenge", event.challengerId, event.amount);
                if (!event.confirmed)
                    add("justified", event.bidderId, event.amount);
                break;
            case "talonTaken": add("talon", event.playerId, event.count); break;
            case "cardsExchanged": add("exchange", event.playerId, event.recipients.length); break;
            case "contractDeclared": add("contract", event.playerId, event.amount); break;
            case "contractResigned": add("resignation", event.playerId); break;
            case "marriageDeclared": add(event.marriage.kind === "ace" ? "aceMarriage" : "marriage", event.playerId, event.marriage.points); break;
            case "trumpChanged":
                if (event.playerId !== null && event.suit !== null)
                    add("trump", event.playerId, event.suit);
                break;
            case "trickCompleted": add("trick", event.winnerId, event.points); break;
            case "remainingTalonRevealed": add("remainingTalon", event.winnerId, event.points); break;
        }
    }

    // (!) The cancellation belongs to the old attempt, even when the same command shuffles again.
    // (!) Отмена относится к старой раскладке, даже если команда сразу перемешала новую колоду.
    for (const item of batch.notices ?? [])
        items.push(copyNotice(item));

    const shuffle = events.find(event => event.kind === "deckShuffled");
    if (change && shuffle)
        add("attempt", shuffle.dealerId, 0, dealAttempt);

    return items;
}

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
