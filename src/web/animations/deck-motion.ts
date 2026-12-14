import type { DeckCutEvent, DeckShuffledEvent } from "../game/events.ts";
import { DECK_CUT_UNITS, DECK_SHUFFLE_UNITS, PRESENTATION_BUFFER, getAnimationDuration, getDeckReviewDuration, scaleDuration } from "../timing.ts";
import type { BotSpeed } from "../timing.ts";

type ConfirmedDeckEvent<Event> = { readonly event: Event; readonly key: string };
export type ConfirmedCut = ConfirmedDeckEvent<DeckCutEvent>;
export type ConfirmedShuffle = ConfirmedDeckEvent<DeckShuffledEvent>;

const DECK_EASING = "cubic-bezier(.35, .1, .2, 1)";

function createPacket(back: HTMLElement, count: number, total: number, width: number): HTMLElement {
    const packet = document.createElement("div");
    packet.className = "deck-motion-packet";
    packet.dataset.count = String(count);
    const layers = Math.min(count, 5);
    for (let index = 0; index < layers; index++)
    {
        const card = back.cloneNode(true);
        if (card instanceof HTMLElement)
        {
            const depth = layers === 1 ? 0 : width * .15 * count / total * index / (layers - 1);
            card.style.setProperty("--deck-motion-depth", `${depth}px`);
            packet.append(card);
        }
    }

    return packet;
}

/**
 * Presents confirmed deck results using only the public backs and pile geometry.
 * Показывает подтверждённые операции через общие рубашки и геометрию колоды.
 */
export function showDeckEffects(layer: Element, pile: Element, cut: ConfirmedCut | undefined, shuffle: ConfirmedShuffle | undefined, speed: BotSpeed, onCutShown: (key: string, revealed: boolean) => void): () => void {
    const back = pile.querySelector<HTMLElement>(".card-back");
    const display = pile.closest(".cut-display");
    let visual: HTMLElement | null = null;
    let animations: Animation[] = [];
    let timer: number | undefined;
    let stopped = false;
    let cutPending = cut !== undefined;

    function finishCut(revealed: boolean): void {
        if (cut === undefined || !cutPending)
            return;

        cutPending = false;
        onCutShown(cut.key, revealed);
    }

    function clearMotion(): void {
        visual?.remove();
        visual = null;
        animations.forEach(animation => animation.cancel());
        animations = [];
        pile.removeAttribute("data-deck-motion-hidden");
    }

    function cancel(): void {
        if (stopped)
            return;

        stopped = true;
        window.clearTimeout(timer);
        clearMotion();
        display?.removeAttribute("data-cut-motion");
        finishCut(false);
    }

    function moveDeck(count: number, cutCount: number | null, key: string, after: () => void): void {
        if (stopped || back === null || !pile.isConnected || !layer.isConnected)
        {
            cancel();
            return;
        }

        const { left, top, width, height } = pile.getBoundingClientRect();
        if (width === 0 || height === 0)
        {
            cancel();
            return;
        }

        const overlay = layer.getBoundingClientRect();
        const firstCount = cutCount ?? Math.floor(count / 2);
        const upper = createPacket(back, firstCount, count, width);
        const lower = createPacket(back, count - firstCount, count, width);
        const frame = (x: number, y: number, offset: number, zIndex: number): Keyframe => ({ transform: `translate(${x * width}px, ${y * height}px)`, offset, zIndex });
        const cutFrames = [
            [frame(0, 0, 0, 2), frame(-.73, -.13, .33, 2), frame(-.73, .18, .58, 0), frame(0, 0, 1, 0)],
            [frame(0, 0, 0, 1), frame(.39, .03, .44, 1), frame(0, 0, 1, 1)]
        ];
        const shuffleFrames = [
            [frame(0, 0, 0, 2), frame(-.61, -.11, .26, 2), frame(-.16, -.09, .49, 2), frame(-.31, .06, .65, 0), frame(0, 0, 1, 2)],
            [frame(0, 0, 0, 1), frame(.61, .09, .26, 1), frame(.16, .08, .49, 1), frame(.27, -.06, .65, 1), frame(0, 0, 1, 1)]
        ];
        const frames = cutCount === null ? shuffleFrames : cutFrames;
        const duration = getAnimationDuration(cutCount === null ? DECK_SHUFFLE_UNITS : DECK_CUT_UNITS, speed);

        visual = document.createElement("div");
        visual.className = "deck-motion";
        visual.dataset.deckMotion = cutCount === null ? "shuffle" : "cut";
        visual.dataset.deckEffect = key;
        visual.style.left = `${left - overlay.left}px`;
        visual.style.top = `${top - overlay.top}px`;
        visual.style.width = `${width}px`;
        visual.style.height = `${height}px`;
        visual.append(lower, upper);

        try {
            layer.append(visual);
            const completions = [upper, lower].map((packet, index) => {
                const animation = packet.animate(frames[index], { duration, easing: DECK_EASING, fill: "both" });
                animations.push(animation);
                return animation.finished.then(() => true, () => false);
            });
            pile.setAttribute("data-deck-motion-hidden", "");
            if (cutCount !== null)
                display?.setAttribute("data-cut-motion", "");

            // (!) A stalled animation must not hide a cut or penalty on a human turn.
            // (!) Зависшая анимация не должна скрывать снятие и штраф до хода человека.
            timer = window.setTimeout(cancel, duration + scaleDuration(PRESENTATION_BUFFER, speed));
            void Promise.all(completions).then(results => {
                if (stopped)
                    return;
                window.clearTimeout(timer);
                if (results.some(result => !result) || !pile.isConnected)
                {
                    cancel();
                    return;
                }

                clearMotion();
                display?.removeAttribute("data-cut-motion");
                after();
            }).catch(cancel);
        } catch { cancel(); }
    }

    function showShuffle(): void {
        try {
            if (shuffle !== undefined)
                moveDeck(shuffle.event.count, null, shuffle.key, cancel);
        } catch { cancel(); }
    }

    try {
        if (cut === undefined)
            showShuffle();
        else
            moveDeck(cut.event.count, cut.event.cutCount, cut.key, () => {
                finishCut(true);
                if (shuffle !== undefined)
                    timer = window.setTimeout(showShuffle, getDeckReviewDuration(cut.event.outcome === 2, speed));
                else
                    cancel();
            });
    } catch { cancel(); }

    return cancel;
}
