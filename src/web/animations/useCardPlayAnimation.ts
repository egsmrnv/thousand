import { useCallback, useLayoutEffect, useRef } from "react";
import type { RefObject } from "react";

import { getCardId } from "thousand-game";

import type { BotSpeed } from "../game/automation.ts";
import type { GameEventBatch } from "../game/events.ts";
import { usePreferences } from "../preferences/context.ts";
import { useTranslation } from "../locale-context.ts";

const CARD_PLAY_DURATION: Record<BotSpeed, number> = { slow: 600, normal: 300, fast: 150 };
const CARD_PLAY_EASING = "cubic-bezier(.2, .7, .25, 1)";
const REDUCED_MOTION = "(prefers-reduced-motion: reduce)";

type PendingCardPlay = {
    readonly key: string;
    readonly dealAttempt: number;
    readonly playerId: number;
    readonly cardId: number;
    readonly origin: DOMRectReadOnly;
};

type PlayingCardEffect = {
    readonly dealAttempt: number;
    readonly face: SVGSVGElement;
    readonly cancel: () => void;
};

// ##############
// Confirmed card play effect.
// Эффект подтверждённого хода.
// ##############

export function useCardPlayAnimation(tableRef: RefObject<HTMLElement | null>, sessionId: string, humanPlayerId: number, paused: boolean) {
    const { preferences: { appearance, gameplay: { botSpeed }, accessibility } } = usePreferences();
    const { language } = useTranslation();
    const pending = useRef<PendingCardPlay | null>(null);
    const playing = useRef<PlayingCardEffect | null>(null);

    const cancelPlay = useCallback((): void => {
        pending.current = null;
        playing.current?.cancel();
    }, []);

    useLayoutEffect(() => {
        const table = tableRef.current;
        const viewport = window.visualViewport;
        const motion = window.matchMedia(REDUCED_MOTION);
        window.addEventListener("resize", cancelPlay);
        viewport?.addEventListener("resize", cancelPlay);
        viewport?.addEventListener("scroll", cancelPlay);
        table?.addEventListener("scroll", cancelPlay, { capture: true, passive: true });
        motion.addEventListener("change", cancelPlay);
        document.addEventListener("visibilitychange", cancelPlay);
        return () => {
            window.removeEventListener("resize", cancelPlay);
            viewport?.removeEventListener("resize", cancelPlay);
            viewport?.removeEventListener("scroll", cancelPlay);
            table?.removeEventListener("scroll", cancelPlay, true);
            motion.removeEventListener("change", cancelPlay);
            document.removeEventListener("visibilitychange", cancelPlay);
            cancelPlay();
        };
    }, [tableRef, cancelPlay]);

    useLayoutEffect(() => cancelPlay, [sessionId, paused, appearance, accessibility, botSpeed, language, cancelPlay]);

    const capturePlay = useCallback((batch: GameEventBatch): void => {
        if (batch.sessionId !== sessionId)
            return;

        cancelPlay();
        if (paused || accessibility.reducedMotion || window.matchMedia(REDUCED_MOTION).matches || document.hidden)
            return;

        const index = batch.events.findIndex(event => event.kind === "cardPlayed");
        const play = batch.events[index];
        if (play?.kind !== "cardPlayed")
            return;

        const cardId = getCardId(play.card);
        const selector = play.playerId === humanPlayerId
            ? `.hand-slot[data-card-id="${cardId}"] .playing-card`
            : `.player-seat[data-player-id="${play.playerId}"] .hidden-hand`;
        // (!) Read the lifted face or closed hand while the old DOM is still mounted.
        // (!) Измеряем поднятую карту или закрытую руку до обновления DOM.
        const origin = tableRef.current?.querySelector(selector)?.getBoundingClientRect();
        if (origin && origin.width > 0 && origin.height > 0)
            pending.current = { key: `${batch.sessionId}:${batch.sequence}:${index}`, dealAttempt: batch.dealAttempt, playerId: play.playerId, cardId, origin };
    }, [sessionId, paused, accessibility.reducedMotion, humanPlayerId, tableRef, cancelPlay]);

    const showPlay = useCallback((dealAttempt: number): void => {
        const current = playing.current;
        if (current !== null && (current.dealAttempt !== dealAttempt || !current.face.isConnected))
            current.cancel();

        const play = pending.current;
        pending.current = null;
        const table = tableRef.current;
        if (table === null || play === null || play.dealAttempt !== dealAttempt)
            return;

        const layer = table.querySelector(".card-play-effects");
        const target = table.querySelector(`.trick-cards .trick-card[data-player-id="${play.playerId}"][data-card-id="${play.cardId}"]`);
        const face = target?.querySelector(".playing-card");
        if (layer === null || !(face instanceof SVGSVGElement) || typeof layer.animate !== "function")
            return;

        const bounds = face.getBoundingClientRect();
        if (bounds.width === 0 || bounds.height === 0)
            return;

        const { left, top } = layer.getBoundingClientRect();
        const effect = document.createElement("div");
        effect.className = "card-play-effect";
        effect.dataset.cardPlay = play.key;
        effect.dataset.playerId = String(play.playerId);
        effect.dataset.winner = target?.getAttribute("data-winner") ?? "false";
        effect.style.left = `${bounds.left - left}px`;
        effect.style.top = `${bounds.top - top}px`;
        effect.style.width = `${bounds.width}px`;
        effect.style.height = `${bounds.height}px`;
        // Reuse the public PlayingCard face with the current table theme and format.
        // Используем открытую карту PlayingCard в текущей теме и формате стола.
        effect.append(face.cloneNode(true));

        const { origin, key } = play;
        const start = `translate(${origin.left - bounds.left}px, ${origin.top - bounds.top}px) scale(${origin.width / bounds.width}, ${origin.height / bounds.height})`;
        let animation: Animation | undefined;

        const cancel = (): void => {
            effect.remove();
            if (face.getAttribute("data-card-play-hidden") === key)
                face.removeAttribute("data-card-play-hidden");
            if (playing.current?.cancel === cancel)
                playing.current = null;
            animation?.cancel();
        };

        try {
            layer.append(effect);
            animation = effect.animate([{ transform: start }, { transform: "none" }], { duration: CARD_PLAY_DURATION[botSpeed], easing: CARD_PLAY_EASING, fill: "both" });
            face.setAttribute("data-card-play-hidden", key);
            playing.current = { dealAttempt, face, cancel };
            void animation.finished.then(cancel, cancel);
        } catch {
            cancel();
        }
    }, [tableRef, botSpeed]);

    return { capturePlay, showPlay, cancelPlay };
}
