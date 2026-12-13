import { copyCard, getCardId } from "thousand-game";
import type { CardTransfer, PlayedCard, Suit } from "thousand-game";
import type { PlayerObservation } from "./types.ts";

// ##############
// Card memory types.
// Типы памяти карт.
// ##############

export type VoidSuit = {
    readonly playerId: number;
    readonly suit: Suit;
};

export type CardMemory = {
    readonly observerId: number;
    readonly roundNumber: number;
    readonly playedCards: readonly PlayedCard[];
    readonly voidSuits: readonly VoidSuit[];
    readonly knownOwners: readonly CardTransfer[];
};

// ##############
// Round memory lifecycle.
// Жизненный цикл памяти раздачи.
// ##############

/**
 * Создаёт пустую память для новой попытки раздачи.
 * Creates empty memory for a new deal attempt.
 *
 * (!) Reset on every redeal or cancellation, even at the same round number.
 */
export function createCardMemory(observerId: number, roundNumber: number): CardMemory {
    return { observerId, roundNumber, playedCards: [], voidSuits: [], knownOwners: [] };
}

/**
 * Запоминает только карты, которые наблюдатель сам передал.
 * Records only cards transferred by the observer.
 *
 * (!) Trusted controller only; call after successful exchange.
 * > Received cards are already visible in the recipient's own hand.
 */
export function rememberExchange(memory: CardMemory, senderId: number, transfers: readonly CardTransfer[]): CardMemory {
    if (senderId !== memory.observerId)
        return memory;

    if (memory.playedCards.length > 0 || memory.knownOwners.length > 0)
        throw new Error("Exchange memory already recorded or play started.");

    const ids = transfers.map(transfer => getCardId(transfer.card));
    const recipients = transfers.map(transfer => transfer.recipientId);

    if (transfers.length < 1 || transfers.length > 2 || new Set(ids).size !== ids.length || new Set(recipients).size !== recipients.length || recipients.includes(senderId))
        throw new Error("Invalid exchange memory event.");

    return {
        ...memory,
        knownOwners: transfers.map(transfer => ({ recipientId: transfer.recipientId, card: copyCard(transfer.card) }))
    };
}

// ##############
// Public trick events.
// Общедоступные события взяток.
// ##############

/**
 * Запоминает завершённую взятку и выводит отсутствующие масти.
 * Records a completed trick and infers void suits.
 *
 * (!) Use the effective trump of this trick, not a future trump.
 * (!) Pass only public played cards, never remainingTalon.
 * (!) Call exactly once per successfully completed trick.
 */
export function rememberCompletedTrick(memory: CardMemory, cards: readonly PlayedCard[], trump: Suit | null, mustTrump: boolean): CardMemory {
    if (cards.length < 2 || cards.length > 3 || new Set(cards.map(play => play.playerId)).size !== cards.length)
        throw new Error("Invalid completed trick memory event.");

    const playedIds = new Set(memory.playedCards.map(play => getCardId(play.card)));

    for (const play of cards)
    {
        const id = getCardId(play.card);
        if (playedIds.has(id))
            throw new Error("Card already recorded in memory.");
        playedIds.add(id);
    }

    const voidSuits = [...memory.voidSuits];
    const leadingSuit = cards[0].card.suit;

    function markVoid(playerId: number, suit: Suit): void {
        if (!voidSuits.some(entry => entry.playerId === playerId && entry.suit === suit))
            voidSuits.push({ playerId, suit });
    }

    for (const play of cards.slice(1))
    {
        if (play.card.suit === leadingSuit)
            continue;

        // (!) Following suit is mandatory, regardless of mustBeat.
        markVoid(play.playerId, leadingSuit);

        // (!) With mandatory trump, an off-suit non-trump discard
        // > also proves that the player holds no trump cards.
        if (mustTrump && trump !== null && play.card.suit !== trump)
            markVoid(play.playerId, trump);
    }

    return {
        ...memory,
        playedCards: [...memory.playedCards, ...cards.map(play => ({ playerId: play.playerId, card: copyCard(play.card) }))],
        voidSuits,
        knownOwners: memory.knownOwners.filter(transfer => !playedIds.has(getCardId(transfer.card)))
    };
}

// ##############
// Observation attachment.
// Подключение памяти к наблюдению.
// ##############

/** Copies the public cards and inferences of one observer. */
export function copyCardMemory(memory: CardMemory): CardMemory {
    return {
        observerId: memory.observerId,
        roundNumber: memory.roundNumber,
        playedCards: memory.playedCards.map(play => ({ playerId: play.playerId, card: copyCard(play.card) })),
        voidSuits: memory.voidSuits.map(({ playerId, suit }) => ({ playerId, suit })),
        knownOwners: memory.knownOwners.map(owner => ({ recipientId: owner.recipientId, card: copyCard(owner.card) }))
    };
}

/**
 * Добавляет независимый снимок памяти к наблюдению.
 * Attaches an independent memory snapshot to an observation.
 *
 * (!) Matching round numbers alone cannot detect redeals.
 * > The controller must explicitly reset memories on restarts.
 */
export function withCardMemory(observation: PlayerObservation, memory: CardMemory): PlayerObservation {
    if (observation.playerId !== memory.observerId || observation.roundNumber !== memory.roundNumber)
        throw new Error("Card memory does not match observation.");

    return { ...observation, memory: copyCardMemory(memory) };
}