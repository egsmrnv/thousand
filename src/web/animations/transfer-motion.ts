import { GAME_PHASES, getCardId } from "thousand-game";
import type { CardTransfer } from "thousand-game";

import type { CardsExchangedEvent, TalonTakenEvent } from "../game/events.ts";
import type { TableObservation } from "../game/types.ts";
import { CARD_EXCHANGE_UNITS, TALON_REVIEW_UNITS, TALON_TRANSFER_INTERVAL_UNITS, TALON_TRANSFER_UNITS, getAnimationDuration, getTalonTransferDuration } from "../timing.ts";
import type { BotSpeed } from "../timing.ts";

type Arrival = {
    readonly from: DOMRectReadOnly;
    readonly playerId: number;
} & ({ readonly cardId: number } | { readonly backIndex: number });

export type TransferPresentation = {
    readonly kind: "talon" | "exchange";
    readonly key: string;
    readonly arrivals: readonly Arrival[];
    readonly review: boolean;
};

function handSlot(table: Element, cardId: number): Element | null {
    return table.querySelector(`.player-hand .hand-slot[data-card-id="${cardId}"]`);
}

function hiddenHand(table: Element, playerId: number): Element | null {
    return table.querySelector(`.player-seat[data-player-id="${playerId}"] .hidden-hand`);
}

// ##############
// Origins before React updates the table.
// Исходные позиции до обновления стола в React.
// ##############

export function canReviewTakenTalon(event: TalonTakenEvent, observation: TableObservation): boolean {
    return observation.phase === GAME_PHASES.EXCHANGING && event.playerId === observation.currentPlayerId && event.playerId !== observation.playerId && event.talonIndex === observation.selectedTalonIndex && event.count > 0 && observation.visibleTalon.length === event.count;
}

export function captureTalonTransfer(table: Element, event: TalonTakenEvent, key: string, before: TableObservation, after: TableObservation): TransferPresentation | null {
    const { talonIndex, playerId, count } = event;
    const backs = table.querySelectorAll(`[data-talon-index="${talonIndex}"] .talon-cards .card-back`);
    if (count === 0 || backs.length !== count || before.talonCounts[talonIndex] !== count || after.selectedTalonIndex !== talonIndex)
        return null;

    const human = playerId === after.playerId;
    const previousSize = before.players.find(player => player.playerId === playerId)?.handSize;
    if (previousSize === undefined || (human && after.visibleTalon.length !== count))
        return null;

    const arrivals = Array.from(backs, (back, index) => {
        const from = back.getBoundingClientRect();
        return human ? { from, playerId, cardId: getCardId(after.visibleTalon[index]) } : { from, playerId, backIndex: previousSize + index };
    });
    return { kind: "talon", key, arrivals, review: canReviewTakenTalon(event, after) };
}

export function captureCardExchange(table: Element, event: CardsExchangedEvent, key: string, before: TableObservation, after: TableObservation, ownTransfers: readonly CardTransfer[] = []): TransferPresentation | null {
    const arrivals: Arrival[] = [];
    const beforeIds = new Set(before.hand.map(getCardId));
    const afterIds = new Set(after.hand.map(getCardId));
    const received = [...afterIds].filter(cardId => !beforeIds.has(cardId));
    const humanSends = event.playerId === before.playerId;
    const closedSource = humanSends ? null : hiddenHand(table, event.playerId)?.getBoundingClientRect();

    for (const { playerId, count } of event.recipients)
    {
        if (humanSends)
        {
            // (!) Own confirmed assignments identify the recipient of each removed card.
            // (!) Получателя каждой выбывшей карты определяет подтверждённое назначение человека.
            const cards = ownTransfers.filter(transfer => transfer.recipientId === playerId).map(({ card }) => getCardId(card));
            const previousSize = before.players.find(player => player.playerId === playerId)?.handSize;
            if (previousSize === undefined || cards.length !== count || cards.some(cardId => !beforeIds.has(cardId) || afterIds.has(cardId)))
                continue;

            cards.forEach((cardId, index) => {
                const from = handSlot(table, cardId)?.querySelector(".playing-card")?.getBoundingClientRect();
                if (from !== undefined)
                    arrivals.push({ from, playerId, backIndex: previousSize + index });
            });
        }
        else if (closedSource != null)
        {
            if (playerId === after.playerId)
            {
                if (received.length === count)
                    received.forEach(cardId => arrivals.push({ from: closedSource, playerId, cardId }));
            }
            else
            {
                const previousSize = before.players.find(player => player.playerId === playerId)?.handSize;
                if (previousSize !== undefined)
                    for (let index = 0; index < count; index++)
                        arrivals.push({ from: closedSource, playerId, backIndex: previousSize + index });
            }
        }
    }

    return arrivals.length === 0 ? null : { kind: "exchange", key, arrivals, review: false };
}

// ##############
// Confirmed transfers and their local presentation timer.
// Подтверждённые передачи и локальный таймер показа.
// ##############

export function showTransfer(layer: Element, table: Element, transfer: TransferPresentation, speed: BotSpeed, onEnd: () => void): (() => void) | null {
    const talon = transfer.kind === "talon";
    const reviewGroup = transfer.review ? table.querySelector("[data-selected-talon] .talon-cards") : null;
    const publicFaces = reviewGroup?.querySelectorAll(".playing-card");
    if (transfer.review && publicFaces?.length !== transfer.arrivals.length)
        return null;

    const landings = transfer.arrivals.flatMap((arrival, index) => {
        const target = "cardId" in arrival ? handSlot(table, arrival.cardId) : hiddenHand(table, arrival.playerId)?.querySelectorAll(".card-back")[arrival.backIndex];
        const display = "cardId" in arrival ? target?.querySelector(".playing-card") : target;
        const bounds = display?.getBoundingClientRect();
        const { from } = arrival;
        if (target == null || bounds === undefined || !bounds.width || !bounds.height || !from.width || !from.height)
            return [];

        const face = publicFaces?.[index] ?? (talon && "cardId" in arrival ? display : null);
        return [{ arrival, target, bounds, face, index }];
    });
    if (landings.length === 0 || (talon && landings.length !== transfer.arrivals.length))
        return null;

    const overlay = layer.getBoundingClientRect();
    const hold = reviewGroup === null ? 0 : getAnimationDuration(TALON_REVIEW_UNITS, speed);
    const duration = getAnimationDuration(talon ? TALON_TRANSFER_UNITS : CARD_EXCHANGE_UNITS, speed);
    const flights: HTMLElement[] = [];
    const animations: Animation[] = [];
    const timers: number[] = [];
    let active = true;

    function cleanUp(): void {
        active = false;
        timers.forEach(timer => window.clearTimeout(timer));
        animations.forEach(animation => animation.cancel());
        flights.forEach(flight => flight.remove());
        landings.forEach(({ target }) => target.removeAttribute("data-transfer-pending"));
        reviewGroup?.removeAttribute("data-transfer-pending");
    }

    function finish(): void {
        if (!active)
            return;

        cleanUp();
        onEnd();
    }

    try {
        const startedAt = performance.now();
        const remaining = (delay: number): number => Math.max(0, delay - (performance.now() - startedAt));
        const launches: ((startTime: Animation["startTime"]) => void)[] = [];
        reviewGroup?.setAttribute("data-transfer-pending", "");
        for (const { arrival, target, bounds, face, index } of landings)
        {
            const { from, playerId } = arrival;
            const flight = document.createElement("div");
            flight.className = "transfer-flight";
            flight.dataset.transferKind = transfer.kind;
            flight.dataset.transferEffect = transfer.key;
            flight.dataset.recipientId = String(playerId);
            flight.style.left = `${from.left - overlay.left}px`;
            flight.style.top = `${from.top - overlay.top}px`;
            flight.style.width = `${from.width}px`;
            flight.style.height = `${from.height}px`;
            const faceCopy = face?.cloneNode(true);
            const back = document.createElement("span");
            back.className = "card-back";
            flight.append(faceCopy ?? back);
            flights.push(flight);
            target.setAttribute("data-transfer-pending", "");
            layer.append(flight);

            const transform = `translate(${bounds.left - from.left}px, ${bounds.top - from.top}px) scale(${bounds.width / from.width}, ${bounds.height / from.height})`;
            launches.push(startTime => {
                if (transfer.review)
                    flight.replaceChildren(back);

                const delay = talon ? getAnimationDuration(index * TALON_TRANSFER_INTERVAL_UNITS, speed) : 0;
                const animation = flight.animate([{ transform: "none" }, { transform }], { delay, duration, easing: "ease-out", fill: "forwards" });
                animations.push(animation);
                if (startTime !== null)
                    animation.startTime = startTime;
                void animation.finished.then(() => {
                    if (!active)
                        return;

                    target.removeAttribute("data-transfer-pending");
                    flight.remove();
                }).catch(finish);
            });
        }

        const launch = (): void => {
            const startTime = document.timeline.currentTime;
            launches.forEach(fly => fly(startTime));
        };
        if (hold === 0)
            launch();
        else
            timers.push(window.setTimeout(() => {
                try { launch(); } catch { finish(); }
            }, remaining(hold)));

        // (!) Release the presentation barrier independently of WAAPI completion.
        // (!) Снимаем барьер показа независимо от завершения WAAPI.
        const total = talon ? getTalonTransferDuration(landings.length, speed) : duration;
        timers.push(window.setTimeout(finish, remaining(hold + total)));
    } catch {
        cleanUp();
        return null;
    }

    return finish;
}
