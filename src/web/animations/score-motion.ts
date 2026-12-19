import { useCallback, useLayoutEffect, useRef } from "react";
import type { RefObject } from "react";

import { getBarrelStatus, getPenaltyScoreStages, getRoundScoreStages, getScoreCounterChanges } from "../game/results-model.ts";
import type { GameEvent, GameEventBatch } from "../game/events.ts";
import type { TableObservation } from "../game/types.ts";
import { getContractStatus } from "../i18n.ts";
import { usePreferences } from "../preferences/context.ts";
import { COUNTER_CHANGE_UNITS, PENALTY_ACCENT_UNITS, SCORE_ACCENT_UNITS, SCORE_CHANGE_UNITS, VICTORY_ANIMATION_UNITS, getAnimationDuration } from "../timing.ts";

type RoundPointEvent = Extract<GameEvent, { kind: "cardPlayed" | "marriageDeclared" | "trickCompleted" | "remainingTalonRevealed" }>;
type ScoreEvent = RoundPointEvent | Extract<GameEvent, { kind: "roundScored" | "deckCut" | "dangerZonePenalty" | "bidChallenged" }>;
type ScorePresentation = { readonly event: ScoreEvent; readonly bluffPenalty?: number; readonly key: string; readonly before: TableObservation; readonly after: TableObservation };
type ScoreProgress = { readonly target: HTMLElement; readonly amount: number; readonly status: Element | null };
type ScoreNumber = { readonly field: Element; readonly display: Element; readonly stages: readonly number[]; readonly progress?: ScoreProgress };
type ScoreAccent = { readonly target: Element; readonly tone: string; readonly units: number };

// ##############
// Public score presentation.
// Показ публичного счёта.
// ##############

export function interpolateScore(stages: readonly number[], progress: number): number {
    const position = Math.max(0, Math.min(1, progress)) * (stages.length - 1);
    const step = Math.floor(position);
    const from = stages[step];
    const to = stages[step + 1] ?? from;
    const points = Math.round(from + (to - from) * (position - step));
    return points === 0 ? 0 : points;
}

function isRoundPointEvent(event: GameEvent): event is RoundPointEvent {
    return event.kind === "cardPlayed" || event.kind === "marriageDeclared" || event.kind === "trickCompleted" || event.kind === "remainingTalonRevealed";
}

export function getRoundPointChanges(before: TableObservation, after: TableObservation) {
    if (before.dealAttempt !== after.dealAttempt)
        return [];

    return after.players.flatMap(({ playerId, roundPoints }) => {
        const previous = before.players.find(player => player.playerId === playerId)?.roundPoints;
        return previous === undefined || previous === roundPoints ? [] : [{ playerId, previous, roundPoints }];
    });
}

export function getContractFill(points: number, amount: number) {
    return { fraction: Math.min(1, Math.max(0, points / amount)), reached: points >= amount };
}

function getScoreTargets(root: Element, { event, before, after, bluffPenalty }: ScorePresentation) {
    const numbers: ScoreNumber[] = [];
    const accents: ScoreAccent[] = [];

    function count(field: Element | null | undefined, stages: readonly number[], progress?: ScoreProgress): void {
        const display = field?.querySelector(".score-animated");
        if (field != null && display != null && stages.length > 1)
            numbers.push({ field, display, stages, progress });
    }

    function accent(target: Element | null, tone: string, units = SCORE_ACCENT_UNITS): void {
        if (target !== null)
            accents.push({ target, tone, units });
    }

    if (isRoundPointEvent(event))
    {
        for (const { playerId, previous, roundPoints } of getRoundPointChanges(before, after))
        {
            const field = root.querySelector(`.player-seat[data-player-id="${playerId}"] [data-score="round"]`);
            const target = field?.closest<HTMLElement>(".seat-contract");
            const amount = target?.querySelector("progress")?.max;
            const progress = target != null && amount !== undefined ? { target, amount, status: target.nextElementSibling?.querySelector(".contract-preview") ?? null } : undefined;
            count(field, [previous, roundPoints], progress);
        }
    }
    else if (event.kind === "roundScored" && after.roundResult !== null)
    {
        const { players, winnerId } = after.roundResult;
        if (winnerId !== null)
        {
            const score = players.find(player => player.playerId === winnerId);
            if (score !== undefined)
                count(root.querySelector('.winner-score [data-score="total"]'), getRoundScoreStages(score));

            for (const target of root.querySelectorAll('.winner-avatar, .winner-score, .results-winner h1, .standing-player[data-winner="true"]'))
                accent(target, "--gold", VICTORY_ANIMATION_UNITS);
            return { numbers, accents };
        }

        for (const score of players)
        {
            const card = root.querySelector(`.player-result[data-player-id="${score.playerId}"]`);
            if (card === null)
                continue;

            const total = card.querySelector(".player-result-total");
            const stages = getRoundScoreStages(score);
            count(total?.querySelector('[data-score="total"]'), stages);
            if (stages.length > 1)
                accent(total, score.totalPoints > score.previousPoints ? "--table-green" : score.totalPoints < score.previousPoints ? "--table-red" : "--table-accent");

            const contract = card.querySelector(".player-result-contract");
            accent(contract, event.resigned ? "--table-accent" : event.contractDone ? "--table-green" : "--table-red");

            const previous = before.players.find(player => player.playerId === score.playerId);
            const current = after.players.find(player => player.playerId === score.playerId);
            const { boltsChanged, barrelAttemptUsed } = getScoreCounterChanges(previous, current);
            if (boltsChanged)
                accent(card.querySelector(".result-bolts"), score.boltDelta === 0 ? "--gold" : "--table-red", COUNTER_CHANGE_UNITS);

            if (score.boltDelta !== 0)
                accent(card.querySelector(".result-bolt-penalty"), "--table-red");

            const barrel = getBarrelStatus(score, winnerId);
            if (barrel === "enteredBarrel" || barrel === "simultaneousEntry" || barrel === "fellOffBarrel")
                accent(card.querySelector(".barrel-status"), barrel === "enteredBarrel" ? "--gold" : "--table-red");

            if (barrel === "staysOnBarrel" && barrelAttemptUsed)
                accent(card.querySelector(".result-barrel-attempts"), "--gold", COUNTER_CHANGE_UNITS);
        }
    }
    else if (event.kind === "bidChallenged" && !event.confirmed)
        accent(root.querySelector(".challenge-result"), "--table-green");
    else
    {
        const penalty = event.kind === "deckCut" ? event.dealerChange?.penalty : event.kind === "dangerZonePenalty" ? event : undefined;
        const playerId = event.kind === "bidChallenged" ? event.bidderId : penalty?.playerId;
        const previous = before.players.find(player => player.playerId === playerId);
        const current = after.players.find(player => player.playerId === playerId);
        if (previous !== undefined && current !== undefined)
        {
            const field = root.querySelector(`.player-seat[data-player-id="${playerId}"] .seat-score`);
            const stages = getPenaltyScoreStages(previous.totalPoints, current.totalPoints, penalty?.points ?? bluffPenalty);
            if (stages.length > 1)
            {
                count(field?.querySelector('[data-score="total"]'), stages);
                accent(field, "--table-red", PENALTY_ACCENT_UNITS);
            }
        }
    }

    return { numbers, accents };
}

// ##############
// Presentation lifecycle.
// Жизненный цикл показа.
// ##############

export function useScoreAnimations(tableRef: RefObject<HTMLElement | null>, sessionId: string, paused: boolean) {
    const { preferences: { appearance, gameplay: { botSpeed }, general: { language }, accessibility: { textSize } }, motion: { gameAnimations } } = usePreferences();
    const pending = useRef<ScorePresentation | null>(null);
    const running = useRef<{ readonly key: string; readonly start: () => void; readonly cancel: () => void } | null>(null);

    const cancelScores = useCallback((): void => {
        pending.current = null;
        running.current?.cancel();
        running.current = null;
    }, []);

    useLayoutEffect(() => {
        const viewport = window.visualViewport;
        window.addEventListener("resize", cancelScores);
        viewport?.addEventListener("resize", cancelScores);
        viewport?.addEventListener("scroll", cancelScores);
        document.addEventListener("visibilitychange", cancelScores);
        return () => {
            window.removeEventListener("resize", cancelScores);
            viewport?.removeEventListener("resize", cancelScores);
            viewport?.removeEventListener("scroll", cancelScores);
            document.removeEventListener("visibilitychange", cancelScores);
            cancelScores();
        };
    }, [cancelScores]);

    useLayoutEffect(() => cancelScores, [sessionId, paused, botSpeed, appearance, gameAnimations, language, textSize, cancelScores]);

    const captureScores = useCallback((batch: GameEventBatch, before: TableObservation, after: TableObservation): void => {
        if (batch.sessionId !== sessionId)
            return;

        cancelScores();
        if (!gameAnimations || paused || document.hidden)
            return;

        for (const [index, event] of batch.events.entries())
        {
            if (isRoundPointEvent(event) || event.kind === "roundScored" || event.kind === "bidChallenged" || event.kind === "dangerZonePenalty" || (event.kind === "deckCut" && event.dealerChange?.penalty != null))
            {
                const bluffPenalty = event.kind === "bidChallenged" ? batch.notices?.find(item => item.kind === "bluff")?.value : undefined;
                pending.current = { event, bluffPenalty, key: `${batch.sessionId}:${batch.sequence}:${index}`, before, after };
                return;
            }
        }
    }, [sessionId, gameAnimations, paused, cancelScores]);

    const showScores = useCallback((observation: TableObservation): void => {
        const presentation = pending.current;
        cancelScores();
        const root = tableRef.current;
        if (root === null || presentation?.after !== observation || !gameAnimations || paused || document.hidden)
            return;

        const { key, event } = presentation;
        const { numbers, accents } = getScoreTargets(root, presentation);
        if (numbers.length === 0 && accents.length === 0)
            return;

        let frame = 0;
        let started = false;
        let active = true;
        const animations: Animation[] = [];

        function writeNumber({ display, progress }: ScoreNumber, points: number): void {
            if (display.textContent === String(points))
                return;

            display.textContent = String(points);
            if (progress === undefined)
                return;

            const { fraction, reached } = getContractFill(points, progress.amount);
            progress.target.style.setProperty("--progress-preview", String(fraction));
            progress.target.dataset.progressPreview = reached ? "reached" : "counting";
            if (progress.status !== null)
                progress.status.textContent = getContractStatus(language, progress.amount - points);
        }

        function restoreNumbers(): void {
            for (const { field, display, progress } of numbers)
            {
                field.removeAttribute("data-score-counting");
                display.textContent = "";
                progress?.target.removeAttribute("data-progress-preview");
                progress?.target.style.removeProperty("--progress-preview");
                if (progress?.status != null)
                    progress.status.textContent = "";
            }
        }

        function cancel(): void {
            if (!active)
                return;

            active = false;
            window.cancelAnimationFrame(frame);
            restoreNumbers();
            animations.forEach(animation => animation.cancel());
            accents.forEach(({ target }) => target.removeAttribute("data-score-accent"));
        }

        function start(): void {
            if (!active || started)
                return;

            started = true;
            for (const { target, tone, units } of accents)
            {
                if (typeof target.animate !== "function")
                    continue;

                try {
                    const animation = target.animate([{ boxShadow: `inset 0 0 0 2px color-mix(in srgb, var(${tone}) 55%, transparent)` }, { boxShadow: "inset 0 0 0 2px transparent" }], { duration: getAnimationDuration(units, botSpeed), easing: "ease-out", composite: "add" });
                    animations.push(animation);
                    target.setAttribute("data-score-accent", key);
                    const clear = (): void => {
                        if (active)
                            target.removeAttribute("data-score-accent");
                    };
                    void animation.finished.then(clear, clear);
                } catch { target.removeAttribute("data-score-accent"); }
            }

            if (numbers.length === 0)
                return;

            const startTime = performance.now();
            const duration = getAnimationDuration(SCORE_CHANGE_UNITS, botSpeed);
            function tick(now: number): void {
                if (!active)
                    return;

                const progress = (now - startTime) / duration;
                if (!root?.isConnected || progress >= 1)
                {
                    restoreNumbers();
                    return;
                }

                try {
                    for (const number of numbers)
                        writeNumber(number, interpolateScore(number.stages, progress));

                    frame = window.requestAnimationFrame(tick);
                } catch { cancel(); }
            }
            frame = window.requestAnimationFrame(tick);
        }

        // (!) Keep recovery available even if the first frame fails.
        // (!) Сохраняем возможность восстановить счёт и при сбое первого кадра.
        running.current = { key, start, cancel };
        for (const number of numbers)
        {
            writeNumber(number, number.stages[0]);
            number.field.setAttribute("data-score-counting", key);
        }

        if (event.kind !== "deckCut" || root.querySelector("[data-cut-motion]") === null)
            start();
    }, [tableRef, gameAnimations, paused, botSpeed, language, cancelScores]);

    const revealCutScore = useCallback((key: string, revealed: boolean): void => {
        if (running.current?.key !== key)
            return;

        if (revealed)
        {
            try { running.current.start(); } catch { cancelScores(); }
        }
        else
            cancelScores();
    }, [cancelScores]);

    return { captureScores, showScores, cancelScores, revealCutScore };
}
