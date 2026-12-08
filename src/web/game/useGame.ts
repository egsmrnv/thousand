import { useState, useLayoutEffect, useRef, useCallback } from "react";
import type { CardTransfer, Card } from "thousand-game";

import { createGameController } from "./controller.ts";
import { getAutomaticAction, getAutomaticDelay, runAutomaticAction } from "./automation.ts";

import type { GameConfiguration, TableObservation } from "./types.ts";

import type { BotSpeed } from "./automation.ts";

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
export function useGame(configuration: GameConfiguration, botSpeed: BotSpeed = "normal") {
    const [controller] = useState(() => createGameController(configuration));
    const [observation, setObservation] = useState(() => controller.getObservation());
    const [error, setError] = useState<string | null>(null);

    const observationRef = useRef(observation);

    // ##############
    // Observation synchronization.
    // Синхронизация наблюдения.
    // ##############

    const refresh = useCallback((): void => {
        const next = controller.getObservation();

        observationRef.current = next;
        setObservation(next);
    }, [controller]);

    /**
     * Executes a command and updates the observation.
     * Выполняет команду и обновляет наблюдение.
     *
     * (!) Ignore commands from outdated observations.
     * (!) Игнорируем команды из устаревших наблюдений.
     */
    const execute = useCallback((expected: TableObservation, command: () => void): void => {
        if (observationRef.current !== expected)
            return;

        try
        {
            command();
            setError(null);
        }
        catch (cause)
        {
            setError(cause instanceof Error ? cause.message : String(cause));
        }
        finally
        {
            refresh();
        }
    }, [refresh]);

    // ##############
    // Automatic game progression.
    // Автоматическое продвижение партии.
    // ##############

    const automaticAction = error === null ? getAutomaticAction(observation) : null;

    useLayoutEffect(() => {
        if (automaticAction === null)
            return;

        const timer = window.setTimeout(() => {
            execute(observation, () => runAutomaticAction(controller, automaticAction));
        }, getAutomaticDelay(automaticAction, observation, botSpeed));

        // (!) Cancel pending actions when the observation or speed changes
        // or the game screen is unmounted.
        // (!) Отменяем ожидающие действия при изменении наблюдения, скорости
        // или выходе из игрового экрана.
        return () => window.clearTimeout(timer);
    }, [controller, observation, automaticAction, execute, botSpeed]);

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
        exchange: (transfers: readonly CardTransfer[]) => execute(observation, () => controller.exchange(transfers)),
        order: (amount: number) => execute(observation, () => controller.order(amount)),
        reviewResignation: (resign: boolean) => execute(observation, () => controller.reviewResignation(resign)),
        play: (card: Card, declareMarriage: boolean = false) => execute(observation, () => controller.play(card, declareMarriage))
    };
}