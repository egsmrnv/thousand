import { useCallback, useLayoutEffect, useRef, useState } from "react";
import type { RefObject } from "react";

import { getCardId } from "thousand-game";
import type { PlayedCard } from "thousand-game";

import type { CardsDealtEvent, GameEvent, GameEventBatch } from "../game/events.ts";
import { CARD_COLLECTION_UNITS, CARD_PLAY_UNITS, CARD_REVIEW_UNITS, getAnimationDuration } from "../timing.ts";
import { usePreferences } from "../preferences/context.ts";
import { useTranslation } from "../locale-context.ts";
import { animateCards } from "./card-motion.ts";
import type { CardMotion } from "./card-motion.ts";
import { animateAnnouncements } from "./announcements.ts";
import type { MarriageAnnouncement, TrumpAnnouncement } from "./announcements.ts";
import { showDeckEffects } from "./deck-motion.ts";
import type { ConfirmedCut, ConfirmedShuffle } from "./deck-motion.ts";
import { captureDealSource, showDealing } from "./dealing-motion.ts";
import type { DealSource } from "./dealing-motion.ts";

const REDUCED_MOTION = "(prefers-reduced-motion: reduce)";
const COLLECTED_CARD_SCALE = 0.25;

type Confirmed<Event extends GameEvent> = {
    readonly event: Event;
    readonly key: string;
};

type PendingEffects = {
    readonly dealAttempt: number;
    cut?: ConfirmedCut;
    shuffle?: ConfirmedShuffle;
    deal?: Confirmed<CardsDealtEvent> & { readonly source: DealSource };
    play?: Confirmed<Extract<GameEvent, { kind: "cardPlayed" }>> & { readonly origin?: DOMRectReadOnly };
    marriage?: MarriageAnnouncement;
    trump?: TrumpAnnouncement;
    trick?: Confirmed<Extract<GameEvent, { kind: "trickCompleted" }>>;
    talon?: Confirmed<Extract<GameEvent, { kind: "remainingTalonRevealed" }>>;
};

type RunningEffects = {
    readonly dealAttempt: number;
    readonly anchor: Element;
    readonly cancel: () => void;
};

function findTrickFace(trick: Element, { playerId, card }: PlayedCard): SVGSVGElement | null {
    return trick.querySelector<SVGSVGElement>(`.trick-card[data-player-id="${playerId}"][data-card-id="${getCardId(card)}"] .playing-card`);
}

// ##############
// Card effects for a confirmed batch.
// Карточные эффекты подтверждённой порции.
// ##############

export function useCardAnimations(tableRef: RefObject<HTMLElement | null>, sessionId: string, humanPlayerId: number, paused: boolean) {
    const { preferences: { appearance, gameplay: { botSpeed }, accessibility } } = usePreferences();
    const { language } = useTranslation();
    const pending = useRef<PendingEffects | null>(null);
    const running = useRef<RunningEffects | null>(null);
    const activeDeal = useRef<string | null>(null);
    const [dealing, setDealing] = useState(false);

    const endDeal = useCallback((key: string | null): void => {
        if (key !== null && activeDeal.current === key)
        {
            activeDeal.current = null;
            setDealing(false);
        }
    }, []);

    const cancelEffects = useCallback((): void => {
        pending.current = null;
        running.current?.cancel();
        running.current = null;
        endDeal(activeDeal.current);
    }, [endDeal]);

    useLayoutEffect(() => {
        const table = tableRef.current;
        const viewport = window.visualViewport;
        const motion = window.matchMedia(REDUCED_MOTION);
        window.addEventListener("resize", cancelEffects);
        viewport?.addEventListener("resize", cancelEffects);
        viewport?.addEventListener("scroll", cancelEffects);
        table?.addEventListener("scroll", cancelEffects, { capture: true, passive: true });
        motion.addEventListener("change", cancelEffects);
        document.addEventListener("visibilitychange", cancelEffects);
        return () => {
            window.removeEventListener("resize", cancelEffects);
            viewport?.removeEventListener("resize", cancelEffects);
            viewport?.removeEventListener("scroll", cancelEffects);
            table?.removeEventListener("scroll", cancelEffects, true);
            motion.removeEventListener("change", cancelEffects);
            document.removeEventListener("visibilitychange", cancelEffects);
            cancelEffects();
        };
    }, [tableRef, cancelEffects]);

    useLayoutEffect(() => cancelEffects, [sessionId, paused, appearance, accessibility, botSpeed, language, cancelEffects]);

    const captureEvents = useCallback((batch: GameEventBatch): void => {
        if (batch.sessionId !== sessionId)
            return;

        cancelEffects();
        if (paused || accessibility.reducedMotion || window.matchMedia(REDUCED_MOTION).matches || document.hidden)
            return;

        const effects: PendingEffects = { dealAttempt: batch.dealAttempt };
        for (const [index, event] of batch.events.entries())
        {
            const key = `${batch.sessionId}:${batch.sequence}:${index}`;
            if (event.kind === "deckCut")
                effects.cut = { event, key };
            else if (event.kind === "deckShuffled")
                effects.shuffle = { event, key };
            else if (event.kind === "cardsDealt")
            {
                const source = captureDealSource(tableRef.current);
                if (source !== null)
                    effects.deal = { event, key, source };
            }
            else if (event.kind === "cardPlayed")
            {
                const selector = event.playerId === humanPlayerId
                    ? `.hand-slot[data-card-id="${getCardId(event.card)}"] .playing-card`
                    : `.player-seat[data-player-id="${event.playerId}"] .hidden-hand`;
                // (!) Read the lifted face or closed hand before the DOM update.
                // (!) Измеряем поднятую карту или закрытую руку до обновления DOM.
                const origin = tableRef.current?.querySelector(selector)?.getBoundingClientRect();
                effects.play = { event, key, origin };
            }
            else if (event.kind === "marriageDeclared")
                effects.marriage = { event, key };
            else if (event.kind === "trumpChanged")
                effects.trump = { event, key };
            else if (event.kind === "trickCompleted")
                effects.trick = { event, key };
            else if (event.kind === "remainingTalonRevealed")
                effects.talon = { event, key };
        }

        if (effects.deal !== undefined || effects.cut !== undefined || effects.shuffle !== undefined || effects.play !== undefined || effects.trick !== undefined || effects.marriage !== undefined || effects.trump !== undefined)
            pending.current = effects;
        if (effects.deal !== undefined)
        {
            activeDeal.current = effects.deal.key;
            setDealing(true);
        }
    }, [sessionId, paused, accessibility.reducedMotion, humanPlayerId, tableRef, cancelEffects]);

    const showEffects = useCallback((dealAttempt: number): void => {
        const current = running.current;
        if (current !== null && (current.dealAttempt !== dealAttempt || !current.anchor.isConnected))
            current.cancel();

        const effects = pending.current;
        pending.current = null;
        const table = tableRef.current;
        if (table === null || effects === null || effects.dealAttempt !== dealAttempt)
        {
            endDeal(effects?.deal?.key ?? null);
            return;
        }

        const layer = table.querySelector(".card-play-effects");
        if (layer === null || typeof layer.animate !== "function")
        {
            endDeal(effects.deal?.key ?? null);
            return;
        }

        if (effects.deal !== undefined)
        {
            const { event, key, source } = effects.deal;
            try {
                const cancel = showDealing(layer, table, event, key, source, humanPlayerId, botSpeed, () => {
                    if (running.current?.cancel === cancel)
                        running.current = null;
                    endDeal(key);
                });
                if (cancel !== null)
                    running.current = { dealAttempt, anchor: layer, cancel };
                else
                    endDeal(key);
            } catch { endDeal(key); }
            return;
        }

        if (effects.cut !== undefined || effects.shuffle !== undefined)
        {
            const pile = table.querySelector(".deck-pile");
            if (pile !== null)
                running.current = { dealAttempt, anchor: pile, cancel: showDeckEffects(layer, pile, effects.cut, effects.shuffle, botSpeed) };
            return;
        }

        const { play, trick, talon, marriage, trump } = effects;
        const trickGroup = table.querySelector(trick === undefined ? ".trick-cards" : ".trick-cards[data-completed-trick]");
        if (trickGroup === null)
            return;

        const talonGroup = talon === undefined ? null : table.querySelector("[data-remaining-talon]");
        if (talon !== undefined && talonGroup?.getAttribute("data-remaining-talon") !== talon.event.cards.map(getCardId).join(" "))
            return;

        let timer: number | undefined;
        let motion: ReturnType<typeof animateCards> | undefined;
        let announcements: ReturnType<typeof animateAnnouncements> | undefined;
        let flightFace: SVGSVGElement | null = null;

        const cancel = (): void => {
            if (running.current?.cancel !== cancel)
                return;

            running.current = null;
            window.clearTimeout(timer);
            motion?.remove();
            announcements?.remove();
            flightFace?.removeAttribute("data-card-play-hidden");
            trickGroup.removeAttribute("data-card-collection-hidden");
            talonGroup?.removeAttribute("data-card-collection-hidden");
        };

        function stillShowing(): boolean {
            if (running.current?.cancel !== cancel)
                return false;
            if (trickGroup?.isConnected && layer?.isConnected)
                return true;

            cancel();
            return false;
        }

        const move = (cards: readonly CardMotion[], key: string, playerId: number, collect: boolean, after: () => void): void => {
            const units = collect ? CARD_COLLECTION_UNITS : CARD_PLAY_UNITS;
            motion = animateCards(layer, cards, key, playerId, getAnimationDuration(units, botSpeed), collect);
            void motion.finished.then(finished => {
                if (!stillShowing())
                    return;
                if (!finished)
                {
                    cancel();
                    return;
                }

                motion?.remove();
                motion = undefined;
                after();
            }).catch(cancel);
        };

        const review = (after: () => void): void => {
            timer = window.setTimeout(() => {
                if (!stillShowing())
                    return;
                try { after(); }
                catch { cancel(); }
            }, getAnimationDuration(CARD_REVIEW_UNITS, botSpeed));
        };

        const collect = (group: Element, faces: readonly (SVGSVGElement | null)[], key: string, winnerId: number, after: () => void): void => {
            const seat = table.querySelector(`.player-seat[data-player-id="${winnerId}"]`)?.getBoundingClientRect();
            if (seat === undefined || seat.width === 0 || seat.height === 0 || faces.length === 0)
            {
                cancel();
                return;
            }

            const cards: CardMotion[] = [];
            for (const face of faces)
            {
                const bounds = face?.getBoundingClientRect();
                if (face === null || bounds === undefined || bounds.width === 0 || bounds.height === 0)
                {
                    cancel();
                    return;
                }

                const width = bounds.width * COLLECTED_CARD_SCALE;
                const height = bounds.height * COLLECTED_CARD_SCALE;
                const to = new DOMRectReadOnly(seat.left + (seat.width - width) / 2, seat.top + (seat.height - height) / 2, width, height);
                cards.push({ face, bounds, from: bounds, to });
            }

            group.setAttribute("data-card-collection-hidden", key);
            move(cards, key, winnerId, true, after);
        };

        const revealTalon = (): void => {
            if (talon === undefined || talonGroup === null)
                return;

            talonGroup.removeAttribute("data-card-collection-hidden");
            review(() => {
                const faces = Array.from(talonGroup.querySelectorAll<SVGSVGElement>(".talon-cards .playing-card"));
                if (faces.length === talon.event.cards.length)
                    collect(talonGroup, faces, talon.key, talon.event.winnerId, () => {});
                else
                    cancel();
            });
        };

        const afterPlay = (face: SVGSVGElement | null): void => {
            flightFace?.removeAttribute("data-card-play-hidden");

            if (marriage !== undefined || trump !== undefined)
            {
                announcements = animateAnnouncements(table, face, marriage, trump, botSpeed);
                void announcements.finished.then(() => {
                    if (!stillShowing())
                        return;

                    announcements?.remove();
                    announcements = undefined;
                    if (trick === undefined)
                        cancel();
                }).catch(cancel);
            }
            else if (trick === undefined)
                cancel();

            if (trick !== undefined)
                review(() => collect(trickGroup, trick.event.cards.map(card => findTrickFace(trickGroup, card)), trick.key, trick.event.winnerId, revealTalon));
        };

        running.current = { dealAttempt, anchor: trickGroup, cancel };
        try {
            if (talon !== undefined)
                talonGroup?.setAttribute("data-card-collection-hidden", talon.key);

            const face = play === undefined ? null : findTrickFace(trickGroup, play.event);
            const bounds = face?.getBoundingClientRect();
            const origin = play?.origin;
            if (play !== undefined && face !== null && bounds && origin && bounds.width > 0 && bounds.height > 0 && origin.width > 0 && origin.height > 0)
            {
                flightFace = face;
                move([{ face, bounds, from: origin, to: bounds }], play.key, play.event.playerId, false, () => afterPlay(face));
                face.setAttribute("data-card-play-hidden", play.key);
            }
            else
                afterPlay(face);
        } catch { cancel(); }
    }, [tableRef, botSpeed, humanPlayerId, endDeal]);

    return { captureEvents, showEffects, cancelEffects, dealing };
}
