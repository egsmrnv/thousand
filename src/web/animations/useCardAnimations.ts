import { useCallback, useLayoutEffect, useRef, useState } from "react";
import type { RefObject } from "react";

import { getCardId } from "thousand-game";
import type { CardTransfer, PlayedCard } from "thousand-game";

import type { CardsDealtEvent, GameEvent, GameEventBatch } from "../game/events.ts";
import type { TableObservation } from "../game/types.ts";
import { CARD_COLLECTION_UNITS, CARD_PLAY_UNITS, CARD_REVIEW_UNITS, MARRIAGE_ANIMATION_UNITS, PRESENTATION_BUFFER, TRUMP_ANIMATION_UNITS, getAnimationDuration, scaleDuration } from "../timing.ts";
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
import { canReviewTakenTalon, captureCardExchange, captureTalonTransfer, showTransfer } from "./transfer-motion.ts";
import type { TransferPresentation } from "./transfer-motion.ts";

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
    transfer?: TransferPresentation;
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
    const { preferences: { appearance, gameplay: { botSpeed }, accessibility }, motion: { gameAnimations } } = usePreferences();
    const { language } = useTranslation();
    const pending = useRef<PendingEffects | null>(null);
    const running = useRef<RunningEffects | null>(null);
    const activePresentation = useRef<string | null>(null);
    const [presentation, setPresentation] = useState<"deal" | "talon" | "exchange" | null>(null);
    const [staticTalon, setStaticTalon] = useState<TableObservation | null>(null);

    const endPresentation = useCallback((key: string | null): void => {
        if (key !== null && activePresentation.current === key)
        {
            activePresentation.current = null;
            setPresentation(null);
        }
    }, []);

    const cancelEffects = useCallback((): void => {
        pending.current = null;
        running.current?.cancel();
        running.current = null;
        endPresentation(activePresentation.current);
        setStaticTalon(null);
    }, [endPresentation]);

    useLayoutEffect(() => {
        const table = tableRef.current;
        const viewport = window.visualViewport;
        window.addEventListener("resize", cancelEffects);
        viewport?.addEventListener("resize", cancelEffects);
        viewport?.addEventListener("scroll", cancelEffects);
        table?.addEventListener("scroll", cancelEffects, { capture: true, passive: true });
        document.addEventListener("visibilitychange", cancelEffects);
        return () => {
            window.removeEventListener("resize", cancelEffects);
            viewport?.removeEventListener("resize", cancelEffects);
            viewport?.removeEventListener("scroll", cancelEffects);
            table?.removeEventListener("scroll", cancelEffects, true);
            document.removeEventListener("visibilitychange", cancelEffects);
            cancelEffects();
        };
    }, [tableRef, cancelEffects]);

    useLayoutEffect(() => cancelEffects, [sessionId, paused, appearance, accessibility, botSpeed, language, gameAnimations, cancelEffects]);

    const captureEvents = useCallback((batch: GameEventBatch, before: TableObservation, after: TableObservation, ownTransfers?: readonly CardTransfer[]): void => {
        if (batch.sessionId !== sessionId)
            return;

        cancelEffects();
        if (paused || document.hidden)
            return;

        if (!gameAnimations)
        {
            // (!) Use the current bot's existing exchange pause for a public talon review.
            // (!) Открытый прикуп виден в пределах обычной паузы бота перед обменом.
            if (batch.events.some(event => event.kind === "talonTaken" && canReviewTakenTalon(event, after)))
                setStaticTalon(after);
            return;
        }

        const effects: PendingEffects = { dealAttempt: batch.dealAttempt };
        const table = tableRef.current;
        for (const [index, event] of batch.events.entries())
        {
            const key = `${batch.sessionId}:${batch.sequence}:${index}`;
            if (event.kind === "deckCut")
                effects.cut = { event, key };
            else if (event.kind === "deckShuffled")
                effects.shuffle = { event, key };
            else if (event.kind === "cardsDealt")
            {
                const source = captureDealSource(table);
                if (source !== null)
                    effects.deal = { event, key, source };
            }
            else if (table !== null && event.kind === "talonTaken")
                effects.transfer = captureTalonTransfer(table, event, key, before, after) ?? undefined;
            else if (table !== null && event.kind === "cardsExchanged")
                effects.transfer = captureCardExchange(table, event, key, before, after, ownTransfers) ?? undefined;
            else if (event.kind === "cardPlayed")
            {
                const selector = event.playerId === humanPlayerId
                    ? `.hand-slot[data-card-id="${getCardId(event.card)}"] .playing-card`
                    : `.player-seat[data-player-id="${event.playerId}"] .hidden-hand`;
                // (!) Read the lifted face or closed hand before the DOM update.
                // (!) Измеряем поднятую карту или закрытую руку до обновления DOM.
                const origin = table?.querySelector(selector)?.getBoundingClientRect();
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

        if (effects.deal !== undefined || effects.transfer !== undefined || effects.cut !== undefined || effects.shuffle !== undefined || effects.play !== undefined || effects.trick !== undefined || effects.marriage !== undefined || effects.trump !== undefined)
            pending.current = effects;
        const blocking = effects.deal ?? effects.transfer;
        if (blocking !== undefined)
        {
            activePresentation.current = blocking.key;
            setPresentation("source" in blocking ? "deal" : blocking.kind);
        }
    }, [sessionId, paused, gameAnimations, humanPlayerId, tableRef, cancelEffects]);

    const showEffects = useCallback((dealAttempt: number, onCutShown: (key: string, revealed: boolean) => void): void => {
        const current = running.current;
        if (current !== null && (pending.current === null || current.dealAttempt !== dealAttempt || !current.anchor.isConnected))
            current.cancel();

        const effects = pending.current;
        pending.current = null;
        const table = tableRef.current;
        const blocking = effects?.deal ?? effects?.transfer;
        if (table === null || effects === null || effects.dealAttempt !== dealAttempt)
        {
            endPresentation(blocking?.key ?? null);
            return;
        }

        const layer = table.querySelector(".card-play-effects");
        if (layer === null || typeof layer.animate !== "function")
        {
            endPresentation(blocking?.key ?? null);
            return;
        }

        if (blocking !== undefined)
        {
            const { key } = blocking;
            try {
                const onEnd = (): void => {
                    if (running.current?.cancel === cancel)
                        running.current = null;
                    endPresentation(key);
                };
                const cancel = "source" in blocking
                    ? showDealing(layer, table, blocking.event, key, blocking.source, humanPlayerId, botSpeed, onEnd)
                    : showTransfer(layer, table, blocking, botSpeed, onEnd);
                if (cancel !== null)
                    running.current = { dealAttempt, anchor: layer, cancel };
                else
                    endPresentation(key);
            } catch { endPresentation(key); }
            return;
        }

        if (effects.cut !== undefined || effects.shuffle !== undefined)
        {
            const pile = table.querySelector(".deck-pile");
            if (pile !== null)
                running.current = { dealAttempt, anchor: pile, cancel: showDeckEffects(layer, pile, effects.cut, effects.shuffle, botSpeed, onCutShown) };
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
        let announcementTimer: number | undefined;
        let motion: ReturnType<typeof animateCards> | undefined;
        let announcements: ReturnType<typeof animateAnnouncements> | undefined;
        let flightFace: SVGSVGElement | null = null;

        const cancel = (): void => {
            if (running.current?.cancel !== cancel)
                return;

            running.current = null;
            window.clearTimeout(timer);
            window.clearTimeout(announcementTimer);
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
            const duration = getAnimationDuration(units, botSpeed);
            motion = animateCards(layer, cards, key, playerId, duration, collect);
            timer = window.setTimeout(cancel, duration + scaleDuration(PRESENTATION_BUFFER, botSpeed));
            void motion.finished.then(finished => {
                if (!stillShowing())
                    return;
                window.clearTimeout(timer);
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
                const units = Math.max(MARRIAGE_ANIMATION_UNITS, TRUMP_ANIMATION_UNITS);
                announcementTimer = window.setTimeout(cancel, getAnimationDuration(units, botSpeed) + scaleDuration(PRESENTATION_BUFFER, botSpeed));
                void announcements.finished.then(() => {
                    if (!stillShowing())
                        return;

                    window.clearTimeout(announcementTimer);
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
    }, [tableRef, botSpeed, humanPlayerId, endPresentation]);

    return { captureEvents, showEffects, cancelEffects, presentation, staticTalon };
}
