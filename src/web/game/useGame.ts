import { useState } from "react";
import type { CardTransfer, Card } from "thousand-game";
import { createGameController } from "./controller.ts";
import type { GameConfiguration } from "./types.ts";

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
export function useGame(configuration: GameConfiguration) {
    const [controller] = useState(() => createGameController(configuration));
    const [observation, setObservation] = useState(() => controller.getObservation());
    const [error, setError] = useState<string | null>(null);

    // ##############
    // Observation synchronization.
    // Синхронизация наблюдения.
    // ##############

    function refresh(): void {
        setObservation(controller.getObservation());
    }

    /**
     * Executes a command and updates the observation.
     * Выполняет команду и обновляет наблюдение.
     */
    function execute(command: () => void): void {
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
    }

    // ##############
    // Public React game API.
    // Публичный игровой API React.
    // ##############
    return {
        observation,
        getBotId: controller.getBotId,
        error,
        start: () => execute(() => controller.start()),
        cut: (count: number) => execute(() => controller.cut(count)),
        cutBot: () => execute(() => controller.cutBot()),
        deal: () => execute(() => controller.deal()),
        reviewHand: (redeal: boolean) => execute(() => controller.reviewHand(redeal)),
        reviewBot: () => execute(() => controller.reviewBot()),
        raise: (amount: number) => execute(() => controller.raise(amount)),
        pass: () => execute(() => controller.pass()),
        bidBot: () => execute(() => controller.bidBot()),
        challenge: (check: boolean) => execute(() => controller.challenge(check)),
        challengeBot: () => execute(() => controller.challengeBot()),
        take: (index: 0 | 1) => execute(() => controller.take(index)),
        redealTalon: () => execute(() => controller.redealTalon()),
        exchange: (transfers: readonly CardTransfer[]) => execute(() => controller.exchange(transfers)),
        exchangeBot: () => execute(() => controller.exchangeBot()),
        order: (amount: number) => execute(() => controller.order(amount)),
        orderBot: () => execute(() => controller.orderBot()),
        reviewResignation: (resign: boolean) => execute(() => controller.reviewResignation(resign)),
        reviewBotResignation: () => execute(() => controller.reviewBotResignation()),
        play: (card: Card, declareMarriage: boolean = false) => execute(() => controller.play(card, declareMarriage)),
        playBot: () => execute(() => controller.playBot()),
        continueTrick: () => execute(() => controller.continueTrick())
    };
}