import { useState, useLayoutEffect, useRef, useCallback } from "react";
import type { CardTransfer, Card } from "thousand-game";

import { getAutomaticAction, getAutomaticDelay, runAutomaticAction } from "./automation.ts";
import { createGameEventDelivery } from "./events.ts";

import type { GameController, GameUpdate, TableObservation } from "./types.ts";
import type { GameEventBatch } from "./events.ts";

import type { BotSpeed } from "./automation.ts";
import { usePreferences } from "../preferences/context.ts";

type PresentEvents = (batch: GameEventBatch, before: TableObservation, after: TableObservation, ownTransfers?: readonly CardTransfer[]) => void;

// ##############
// React game session.
// Игровая сессия React.
// ##############

/**
 * Connects the local game controller to React.
 * Связывает локальный игровой контроллер с React.
 *
 * (!) The complete GameState remains inside the controller.
 * (!) Полное состояние партии остаётся внутри контроллера.
 */
export function useGame(controller: GameController, botSpeed: BotSpeed = "normal", paused = false, onEvents?: PresentEvents) {
    const { motion: { gameAnimations } } = usePreferences();
    const [observation, setObservation] = useState(() => controller.getObservation());
    const [error, setError] = useState<string | null>(null);
    const [deliverEvents] = useState(() => createGameEventDelivery(controller.sessionId, controller.getEventCursor()));

    const observationRef = useRef<TableObservation | null>(observation);
    const consumer = useRef(onEvents);
    const active = useRef(false);

    // ##############
    // Observation synchronization.
    // Синхронизация наблюдения.
    // ##############

    useLayoutEffect(() => {
        consumer.current = onEvents;
    }, [onEvents]);

    useLayoutEffect(() => {
        active.current = true;
        return () => { active.current = false; };
    }, [controller]);

    /**
     * Executes a command and updates the observation.
     * Выполняет команду и обновляет наблюдение.
     *
     * (!) Ignore commands from outdated observations.
     * (!) Игнорируем команды из устаревших наблюдений.
     */
    const execute = useCallback((expected: TableObservation, command: () => GameUpdate | void, ownTransfers?: readonly CardTransfer[]): void => {
        if (!active.current || observationRef.current !== expected)
            return;

        observationRef.current = null;
        let update: GameUpdate | undefined;
        let failure: string | null = null;
        try
        {
            const result = command();
            if (result)
                update = result;
        }
        catch (cause)
        {
            failure = cause instanceof Error ? cause.message : String(cause);
        }

        try
        {
            const next = update?.observation ?? controller.getObservation();
            observationRef.current = next;
            // (!) Capture presentation origins before React can replace the old DOM.
            // (!) Считываем исходные позиции до того, как React обновит DOM.
            if (update !== undefined)
                deliverEvents(update.batch, batch => consumer.current?.(batch, expected, next, ownTransfers));
            setObservation(next);
            setError(failure);
        }
        catch (cause)
        {
            setError(cause instanceof Error ? cause.message : String(cause));
            return;
        }
    }, [controller, deliverEvents]);

    // ##############
    // Automatic game progression.
    // Автоматическое продвижение партии.
    // ##############

    const automaticAction = error === null ? getAutomaticAction(observation) : null;

    useLayoutEffect(() => {
        if (paused || automaticAction === null)
            return;

        const timer = window.setTimeout(() => {
            execute(observation, () => runAutomaticAction(controller, automaticAction));
        }, getAutomaticDelay(automaticAction, observation, botSpeed, gameAnimations));

        // (!) Cancel pending actions when the observation, speed or motion policy changes,
        // the game is paused or the game screen is unmounted.
        // (!) Отменяем ожидающие действия при смене наблюдения, скорости или режима движения,
        // паузе или выходе из игрового экрана.
        return () => window.clearTimeout(timer);
    }, [controller, observation, automaticAction, execute, botSpeed, gameAnimations, paused]);

    // ##############
    // Public React game API.
    // Публичный игровой API React.
    // ##############

    return {
        observation,
        getBotId: controller.getBotId,
        error,
        automaticAction,
        start: () => execute(observation, () => controller.start()),
        cut: (count: number) => execute(observation, () => controller.cut(count)),
        reviewHand: (redeal: boolean) => execute(observation, () => controller.reviewHand(redeal)),
        raise: (amount: number) => execute(observation, () => controller.raise(amount)),
        pass: () => execute(observation, () => controller.pass()),
        challenge: (check: boolean) => execute(observation, () => controller.challenge(check)),
        take: (index: 0 | 1) => execute(observation, () => controller.take(index)),
        redealTalon: () => execute(observation, () => controller.redealTalon()),
        exchange: (transfers: readonly CardTransfer[]) => execute(observation, () => controller.exchange(transfers), transfers),
        order: (amount: number) => execute(observation, () => controller.order(amount)),
        reviewResignation: (resign: boolean) => execute(observation, () => controller.reviewResignation(resign)),
        play: (card: Card, declareMarriage: boolean = false) => execute(observation, () => controller.play(card, declareMarriage))
    };
}
