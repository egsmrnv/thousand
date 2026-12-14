import type { GameEvent } from "../game/events.ts";
import { MARRIAGE_ANIMATION_UNITS, TRUMP_ANIMATION_UNITS, getAnimationDuration } from "../timing.ts";
import type { BotSpeed } from "../timing.ts";

type Confirmed<Event extends GameEvent> = {
    readonly event: Event;
    readonly key: string;
};

export type MarriageAnnouncement = Confirmed<Extract<GameEvent, { kind: "marriageDeclared" }>>;
export type TrumpAnnouncement = Confirmed<Extract<GameEvent, { kind: "trumpChanged" }>>;

const ANNOUNCEMENT_EASING = "ease-in-out";

/**
 * Accents the existing public result without changing its layout or status message.
 * Подсвечивает уже показанный результат, сохраняя раскладку и сообщение статуса.
 */
export function animateAnnouncements(table: Element, face: SVGSVGElement | null, marriage: MarriageAnnouncement | undefined, trump: TrumpAnnouncement | undefined, speed: BotSpeed) {
    const animations: Animation[] = [];
    const completions: Promise<void>[] = [];

    function accent(element: Element, keyframes: Keyframe[], key: string, units: number): void {
        const animation = element.animate(keyframes, { id: key, duration: getAnimationDuration(units, speed), easing: ANNOUNCEMENT_EASING });
        animations.push(animation);
        completions.push(animation.finished.then(() => {}, () => {}));
    }

    function remove(): void {
        animations.forEach(animation => animation.cancel());
    }

    try {
        if (marriage !== undefined)
        {
            const { playerId, marriage: result } = marriage.event;
            const suit = result.kind === "suit" ? `[data-marriage-suit="${result.suit}"]` : "";
            const panel = table.querySelector(`.marriage-result[data-player-id="${playerId}"][data-marriage-kind="${result.kind}"]${suit}`);
            const bonus = panel?.querySelector(`.marriage-bonus[data-points="${result.points}"]`);
            if (panel && bonus)
            {
                accent(panel, [{ opacity: .9, transform: "scale(.99)" }, { opacity: 1, transform: "scale(1.025)", offset: .35 }, { opacity: 1, transform: "none" }], marriage.key, MARRIAGE_ANIMATION_UNITS);
                accent(bonus, [{ transform: "none" }, { transform: "scale(1.1)", offset: .35 }, { transform: "none" }], marriage.key, MARRIAGE_ANIMATION_UNITS);

                const glow = face?.parentElement?.querySelector(".marriage-card-glow");
                if (glow)
                    accent(glow, [{ opacity: 0 }, { opacity: 1, offset: .3 }, { opacity: 0 }], marriage.key, MARRIAGE_ANIMATION_UNITS);
            }
        }

        if (trump !== undefined)
        {
            const { suit, playerId } = trump.event;
            const owner = playerId === null ? ":not([data-player-id])" : `[data-player-id="${playerId}"]`;
            const panel = table.querySelector(`.trump-summary[data-trump-suit="${suit ?? "none"}"]${owner}`);
            if (panel)
                accent(panel, [{ opacity: .9, transform: "none" }, { opacity: 1, transform: "scale(1.025)" }, { opacity: 1, transform: "none" }], trump.key, TRUMP_ANIMATION_UNITS);
        }
    } catch (error) {
        remove();
        throw error;
    }

    return { finished: Promise.all(completions), remove };
}
