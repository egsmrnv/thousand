import { useState, useLayoutEffect, useRef, useCallback } from "react";
import type { CardTransfer, Card } from "thousand-game";
import type { DuelController, PlayerCommand } from "../../multiplayer/protocol.ts";

import { getAutomaticAction, getAutomaticDelay, runAutomaticAction } from "./automation.ts";
import { createGameEventDelivery } from "./events.ts";

import type { GameController, GameUpdate, TableObservation } from "./types.ts";
import type { GameEventBatch, GameEventConsumer } from "./events.ts";

import type { BotSpeed } from "./automation.ts";
import { usePreferences } from "../preferences/context.ts";

type PresentEvents = (batch: GameEventBatch, before: TableObservation, after: TableObservation, ownTransfers?: readonly CardTransfer[]) => void | Promise<void>;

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
export function useGame(controller: GameController | DuelController, botSpeed: BotSpeed = "normal", paused = false, presenting = false, presenters: readonly PresentEvents[] = [], ...consumers: GameEventConsumer[]) {
    const { motion: { gameAnimations } } = usePreferences();
    const [observation, setObservation] = useState(() => controller.getObservation());
    const [error, setError] = useState<string | null>(null);
    const [deliverEvents] = useState(() => createGameEventDelivery(controller.sessionId, controller.getEventCursor()));

    const observationRef = useRef<TableObservation | null>(observation);
    const listeners = useRef({ presenters, consumers });
    const presentationStart = useRef<number | null>(null);
    const freshBatch = useRef(false);
    const active = useRef(false);

    // ##############
    // Observation synchronization.
    // Синхронизация наблюдения.
    // ##############

    useLayoutEffect(() => {
        listeners.current = { presenters, consumers };
    }, [presenters, consumers]);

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
            freshBatch.current = update !== undefined && !document.hidden;
            // (!) Capture presentation origins before React can replace the old DOM.
            // (!) Считываем исходные позиции до того, как React обновит DOM.
            if (update !== undefined)
            {
                const { presenters, consumers } = listeners.current;
                const visual = presenters.map<GameEventConsumer>(present => batch => present(batch, expected, next, ownTransfers));
                deliverEvents(update.batch, ...visual, ...consumers);
            }
            setObservation(next);
            setError(failure);
        }
        catch (cause)
        {
            setError(cause instanceof Error ? cause.message : String(cause));
            return;
        }
    }, [controller, deliverEvents]);

    const pendingTransfers = useRef<readonly CardTransfer[] | undefined>(undefined);

    useLayoutEffect(() => {
        if ("subscribe" in controller)
            return controller.subscribe(snapshot => {
                const expected = observationRef.current;
                const transfers = pendingTransfers.current;
                pendingTransfers.current = undefined;
                if (expected !== null)
                    execute(expected, () => snapshot.batch ? { observation: snapshot.observation, batch: snapshot.batch } : undefined, transfers);
            });
    }, [controller, execute]);

    function dispatch(command: PlayerCommand, local: (game: GameController) => GameUpdate | void): void {
        if (!active.current || observationRef.current !== observation)
            return;

        const transfers = command.kind === "exchange" ? command.transfers : undefined;
        if ("send" in controller) {
            if (controller.send(command))
                pendingTransfers.current = transfers;
        } else
            execute(observation, () => {
                const update = local(controller);
                controller.record?.(command);
                return update;
            }, transfers);
    }

    // ##############
    // Automatic game progression.
    // Автоматическое продвижение партии.
    // ##############

    const automaticAction = error === null ? getAutomaticAction(observation) : null;

    useLayoutEffect(() => {
        if ("send" in controller || paused || automaticAction === null)
        {
            freshBatch.current = false;
            presentationStart.current = null;
            return;
        }
        if (presenting)
        {
            presentationStart.current = performance.now();
            return;
        }

        // (!) Resuming the same snapshot keeps reading time but does not replay animation delays.
        // (!) При возврате к снимку оставляем время чтения без повторного ожидания анимации.
        const animate = freshBatch.current && gameAnimations;
        freshBatch.current = false;
        const elapsed = presentationStart.current === null ? 0 : performance.now() - presentationStart.current;
        presentationStart.current = null;

        const timer = window.setTimeout(() => {
            execute(observation, () => runAutomaticAction(controller, automaticAction));
        }, getAutomaticDelay(automaticAction, observation, botSpeed, animate, elapsed));

        // (!) Cancel pending actions when the observation, speed or motion policy changes,
        // the game is paused or the game screen is unmounted.
        // (!) Отменяем ожидающие действия при смене наблюдения, скорости или режима движения,
        // паузе или выходе из игрового экрана.
        return () => window.clearTimeout(timer);
    }, [controller, observation, automaticAction, execute, botSpeed, gameAnimations, paused, presenting]);

    // ##############
    // Public React game API.
    // Публичный игровой API React.
    // ##############

    return {
        observation,
        getBotId: controller.getBotId,
        error,
        automaticAction,
        start: () => dispatch({ kind: "start" }, game => game.start()),
        cut: (count: number) => dispatch({ kind: "cut", count }, game => game.cut(count)),
        reviewHand: (redeal: boolean) => dispatch({ kind: "reviewHand", redeal }, game => game.reviewHand(redeal)),
        raise: (amount: number) => dispatch({ kind: "raise", amount }, game => game.raise(amount)),
        pass: () => dispatch({ kind: "pass" }, game => game.pass()),
        challenge: (check: boolean) => dispatch({ kind: "challenge", check }, game => game.challenge(check)),
        take: (index: 0 | 1) => dispatch({ kind: "take", index }, game => game.take(index)),
        redealTalon: () => dispatch({ kind: "redealTalon" }, game => game.redealTalon()),
        exchange: (transfers: readonly CardTransfer[]) => dispatch({ kind: "exchange", transfers }, game => game.exchange(transfers)),
        order: (amount: number) => dispatch({ kind: "order", amount }, game => game.order(amount)),
        reviewResignation: (resign: boolean) => dispatch({ kind: "reviewResignation", resign }, game => game.reviewResignation(resign)),
        play: (card: Card, declareMarriage: boolean = false) => dispatch({ kind: "play", card, declareMarriage }, game => game.play(card, declareMarriage))
    };
}
