import { messages } from "./i18n.ts";
import { scoreRound, startRound } from "thousand-game";
import { ask, askChoice } from "./input.ts";
import { clearScreen, renderHDR, renderMNU } from "./render.ts";
import { renderRoundResult, renderGameWinner } from "./results.ts";

import type { GameState } from "thousand-game";
import type { CLIInput } from "./input.ts";

// ##############
// CLI scoring and game results.
// Подсчёт и отображение результатов в CLI.
// ##############

/**
 * Обрабатывает завершение раздачи.
 * Handles the round complete.
 *
 * @returns Whether to continue the game. / Продолжать ли партию. (true / false)
 */
export async function handleScoring(input: CLIInput, game: GameState): Promise<boolean> {
    // (!) Record the round results only once.
    const result = game.roundResult ?? scoreRound(game);

    clearScreen();
    renderHDR();
    renderRoundResult(game, result);

    // (!) A winner has been determined.
    // > The engine has already changed the phase to FINISHED.
    if (result.winnerId !== null)
    {
        await ask(input, messages.continuePrompt);
        return true;
    }

    renderMNU(messages.roundCompleted, [messages.nextRound, messages.mainMenuOption]);
    const choice = await askChoice(input, messages.selectOption, ["1", "0"]);

    if (choice === "0")
        return false;

    // (!) Start the next round only after scoring.
    startRound(game);
    return true;
}

/**
 * Обрабатывает завершение партии.
 * Handles the completed game.
 */
export async function handleFinished(input: CLIInput, game: GameState): Promise<void> {
    clearScreen();
    renderHDR();
    renderGameWinner(game);

    await ask(input, messages.returnPrompt);
}
