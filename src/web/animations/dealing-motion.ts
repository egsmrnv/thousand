import type { CardsDealtEvent } from "../game/events.ts";
import { DEAL_CARD_UNITS, DEAL_INTERVAL_UNITS, getAnimationDuration, getDealDuration } from "../timing.ts";
import type { BotSpeed } from "../timing.ts";

type DealTarget = {
    readonly card: Element;
    readonly face: Element;
    readonly label?: Element | null;
    readonly kind: "hand" | "talon";
};

export type DealSource = { readonly bounds: DOMRectReadOnly; readonly pile: HTMLElement };

// ##############
// Deal geometry.
// Геометрия раздачи.
// ##############

export function captureDealSource(table: HTMLElement | null): DealSource | null {
    const pile = table?.querySelector(".deck-pile");
    const bounds = pile?.getBoundingClientRect();
    const copy = pile?.cloneNode(true);
    if (bounds === undefined || bounds.width === 0 || bounds.height === 0 || !(copy instanceof HTMLElement) || copy.children.length === 0)
        return null;

    return { bounds, pile: copy };
}

function getTargets(table: Element, event: CardsDealtEvent, humanPlayerId: number): DealTarget[] {
    const hands: DealTarget[][] = [];
    for (const { playerId, count } of event.recipients)
    {
        const cards = playerId === humanPlayerId
            ? table.querySelectorAll(".player-hand .hand-slot")
            : table.querySelectorAll(`.player-seat[data-player-id="${playerId}"] .hidden-hand .card-back`);
        if (cards.length !== count)
            return [];

        const hand: DealTarget[] = [];
        for (const card of cards)
        {
            const face = playerId === humanPlayerId ? card.querySelector(".playing-card") : card;
            if (face === null)
                return [];
            hand.push({ card, face, kind: "hand" });
        }
        hands.push(hand);
    }

    const targets: DealTarget[] = [];
    for (let index = 0; index < Math.max(...event.recipients.map(({ count }) => count)); index++)
        for (const hand of hands)
            if (hand[index] !== undefined)
                targets.push(hand[index]);

    // (!) The remaining backs go straight to their public talon positions.
    // (!) Последние рубашки сразу летят на открытые позиции прикупов.
    for (const [index, count] of event.talonCounts.entries())
    {
        if (count === 0)
            continue;
        const group = table.querySelector(`[data-talon-index="${index}"]`);
        const cards = group?.querySelectorAll(".talon-cards .card-back");
        if (cards === undefined || cards.length !== count)
            return [];

        const label = group?.querySelector(".card-group-label");
        cards.forEach((card, index) => targets.push({ card, face: card, label: index === count - 1 ? label : null, kind: "talon" }));
    }

    return targets;
}

function getLanding(face: Element, source: DOMRectReadOnly): string | null {
    const { left, top, width, height } = face.getBoundingClientRect();
    if (width === 0 || height === 0)
        return null;

    const x = left + width / 2 - (source.left + source.width / 2);
    const y = top + height / 2 - (source.top + source.height / 2);
    const transform = getComputedStyle(face).transform;
    if (face instanceof HTMLElement && transform !== "none")
    {
        const matrix = new DOMMatrixReadOnly(transform);
        const angle = Math.atan2(matrix.b, matrix.a);
        return `translate(${x}px, ${y}px) rotate(${angle}rad) scale(${face.offsetWidth / source.width}, ${face.offsetHeight / source.height})`;
    }

    return `translate(${x}px, ${y}px) scale(${width / source.width}, ${height / source.height})`;
}

// ##############
// Dealing presentation.
// Показ раздачи.
// ##############

export function showDealing(layer: Element, table: Element, event: CardsDealtEvent, key: string, source: DealSource, humanPlayerId: number, speed: BotSpeed, onEnd: () => void): (() => void) | null {
    const targets = getTargets(table, event, humanPlayerId);
    const template = source.pile.querySelector(".card-back");
    if (targets.length !== event.cardCount || targets.length === 0 || template === null)
        return null;

    const landings = targets.map(({ face }) => getLanding(face, source.bounds));
    if (landings.some(landing => landing === null))
        return null;

    const { left, top, width, height } = source.bounds;
    const overlay = layer.getBoundingClientRect();
    const visual = document.createElement("div");
    visual.className = "deal-motion";
    visual.dataset.dealEffect = key;
    visual.style.left = `${left - overlay.left}px`;
    visual.style.top = `${top - overlay.top}px`;
    visual.style.width = `${width}px`;
    visual.style.height = `${height}px`;

    const deck = source.pile;
    const backs = Array.from(deck.querySelectorAll<HTMLElement>(".card-back"));
    visual.append(deck);
    const animations: Animation[] = [];
    const timers: number[] = [];
    let active = true;

    function cleanUp(): void {
        active = false;
        timers.forEach(timer => window.clearTimeout(timer));
        animations.forEach(animation => animation.cancel());
        visual.remove();
        targets.forEach(({ card, label }) => {
            card.removeAttribute("data-deal-pending");
            label?.removeAttribute("data-deal-pending");
        });
    }

    function finish(): void {
        if (!active)
            return;

        cleanUp();
        onEnd();
    }

    function advanceDeck(remaining: number): void {
        deck.style.setProperty("--deal-depth", `${width * .045 * remaining / event.cardCount}px`);
        const visibleLayers = Math.ceil(backs.length * remaining / event.cardCount);
        for (const [index, back] of backs.entries())
            if (back.hidden !== (index >= visibleLayers))
                back.hidden = index >= visibleLayers;
        deck.dataset.remaining = String(remaining);
    }

    try {
        layer.append(visual);
        const startTime = document.timeline.currentTime;
        const startedAt = performance.now();
        const remainingDelay = (delay: number): number => Math.max(0, delay - (performance.now() - startedAt));
        targets.forEach(({ card, label, kind }, index) => {
            card.setAttribute("data-deal-pending", "");
            label?.setAttribute("data-deal-pending", "");
            const flight = document.createElement("div");
            flight.className = "deal-flight";
            flight.dataset.dealTarget = kind;
            flight.append(template.cloneNode(true));
            visual.append(flight);
            const delay = getAnimationDuration(index * DEAL_INTERVAL_UNITS, speed);
            const animation = flight.animate([{ opacity: 1, transform: "none" }, { opacity: 1, transform: landings[index] ?? "none" }], {
                delay,
                duration: getAnimationDuration(DEAL_CARD_UNITS, speed),
                easing: "ease-out",
                fill: "forwards"
            });
            animations.push(animation);
            void animation.finished.then(() => {
                if (!active)
                    return;

                card.removeAttribute("data-deal-pending");
                label?.removeAttribute("data-deal-pending");
                flight.remove();
                animation.cancel();
            }).catch(finish);

            if (startTime !== null)
                animation.startTime = startTime;
            const remaining = event.cardCount - index - 1;
            if (delay === 0)
                advanceDeck(remaining);
            else
                timers.push(window.setTimeout(() => advanceDeck(remaining), remainingDelay(delay)));
        });

        // (!) WAAPI completion reveals individual cards. This timer releases the local presentation barrier.
        // (!) WAAPI открывает отдельные карты, а этот таймер снимает локальный барьер показа.
        timers.push(window.setTimeout(finish, remainingDelay(getDealDuration(event.cardCount, speed))));
    } catch {
        cleanUp();
        return null;
    }

    return finish;
}
