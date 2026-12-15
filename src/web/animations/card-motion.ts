const CARD_EASING = "cubic-bezier(.2, .7, .25, 1)";

export type CardMotion = {
    readonly face: SVGSVGElement;
    readonly bounds: DOMRectReadOnly;
    readonly from: DOMRectReadOnly;
    readonly to: DOMRectReadOnly;
};

function transform(bounds: DOMRectReadOnly, frame: DOMRectReadOnly): string {
    return frame === bounds ? "none" : `translate(${frame.left - bounds.left}px, ${frame.top - bounds.top}px) scale(${frame.width / bounds.width}, ${frame.height / bounds.height})`;
}

/**
 * Animates copies of the public faces in the same theme as the table.
 * Перемещает копии открытых карт в текущей теме стола.
 */
export function animateCards(layer: Element, moves: readonly CardMotion[], key: string, playerId: number, duration: number, collect: boolean) {
    const { left, top } = layer.getBoundingClientRect();
    const effects: HTMLElement[] = [];
    const animations: Animation[] = [];
    const completions: Promise<boolean>[] = [];

    function remove(): void {
        effects.forEach(effect => effect.remove());
        animations.forEach(animation => animation.cancel());
    }

    try {
        for (const { face, bounds, from, to } of moves)
        {
            const effect = document.createElement("div");
            effect.className = collect ? "card-motion card-collection-effect" : "card-motion card-play-effect";
            effect.dataset.cardEffect = key;
            effect.dataset.playerId = String(playerId);
            effect.dataset.winner = face.closest("[data-winner]")?.getAttribute("data-winner") ?? "false";
            effect.style.left = `${bounds.left - left}px`;
            effect.style.top = `${bounds.top - top}px`;
            effect.style.width = `${bounds.width}px`;
            effect.style.height = `${bounds.height}px`;
            const source = collect ? face.closest(".trick-card-face") ?? face : face;
            effect.append(source.cloneNode(true));
            effects.push(effect);
            layer.append(effect);

            const animation = effect.animate([
                { transform: transform(bounds, from), opacity: 1 },
                { transform: transform(bounds, to), opacity: collect ? 0 : 1 }
            ], { duration, easing: CARD_EASING, fill: "both" });
            animations.push(animation);
            completions.push(animation.finished.then(() => true, () => false));
        }
    } catch (error) {
        remove();
        throw error;
    }

    return { finished: Promise.all(completions).then(results => results.every(Boolean)), remove };
}
