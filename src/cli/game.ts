
import { GAME_PHASES, startRound, cutDeck, dealRound, getActivePlayers, canRequestRedeal, requestRedeal, startBidding } from "thousand-game";
import { ask, askChoice } from "./input.ts";
import { clearScreen, renderHDR, renderTXT, renderMNU, renderRoundInfo, renderHand, renderCutResult, formatPlayer, renderContract } from "./render.ts";
import { handleBidding } from "./bidding.ts";
import { handleExchange } from "./exchange.ts";
import { handleContract } from "./contract.ts";

import type { GameState } from "thousand-game";
import type { Interface } from "node:readline/promises";

// ##############
// Game controller.
// ##############

/**
 * Обрабатывает фазу снятия колоды.
 * Handles the deck cutting phase.
 *
 * @returns Whether to continue the game. / Продолжать ли партию. (true / false)
 */
async function handleCutting(input: Interface, game: GameState): Promise<boolean> {
    clearScreen();
    renderHDR();
    renderRoundInfo(game);

    const cutterId = game.currentPlayerId;

    if (cutterId === null)
        throw new Error("Cutter not found.");

    renderTXT("DECK CUTTING");
    renderTXT(`Cutter: ${formatPlayer(cutterId)}`);
    renderTXT(`Jacks: ${game.cutting.jackCount}`);
    renderTXT(`Nines: ${game.cutting.nineCount}`);
    renderTXT("");

    // (!) The deck must remain hidden.
    const choices = Array.from({ length: game.deck.length - 1 }, (_, index) => String(index + 1));

    renderTXT("q. Quit game");

    const choice = await askChoice(input, `Cut cards (1-${game.deck.length - 1}): `, [...choices, "q"]);

    if (choice === "q")
        return false;

    const result = cutDeck(game, Number(choice));

    renderTXT("");
    renderCutResult(result);

    await ask(input, "Press Enter to continue...");

    return true;
}

/**
 * Обрабатывает раздачу и пересдачу по руке.
 * Handles card dealing and hand-based redeals.
 *
 * @returns Whether to continue the game. / Продолжать ли партию. (true / false)
 */
async function handleDealing(input: Interface, game: GameState): Promise<boolean> {
    dealRound(game);

    const activePlayers = getActivePlayers(game);

    // (!) Hot Seat mode.
    // > Each active player reviews only their own hand.
    for (const player of activePlayers) {
        clearScreen();
        renderHDR();
        renderRoundInfo(game);

        renderTXT(`Pass the terminal to ${formatPlayer(player.id)}.`);

        await ask(input, "Press Enter when ready...");

        clearScreen();
        renderHDR();
        renderHand(player);

        if (game.rules.enableDrums)
            renderTXT(`Drums remaining: ${player.drumsRemaining}`);

        const options = ["1. Continue"];
        const choices = ["1"];

        // (!) Check redeal eligibility through the engine.
        if (canRequestRedeal(game, player.id)) {
            options.push("2. Request redeal");
            choices.push("2");
        }

        options.push("0. Quit game");
        choices.push("0");

        renderMNU("HAND REVIEW", options);

        const choice = await askChoice(
            input,
            "Select option: ",
            choices
        );

        // (!) Hide the current player's hand.
        clearScreen();

        if (choice === "0")
            return false;

        if (choice === "2") {
            requestRedeal(game, player.id);

            renderHDR();
            renderTXT(`${formatPlayer(player.id)} requested a redeal.`);

            await ask(input, "Press Enter to continue...");

            return true;
        }
    }

    // (!) All active players have reviewed their hands.
    // > No redeal was requested.
    startBidding(game);

    return true;
}


/**
 * Запускает игровой цикл.
 * Runs the game loop.
 */
export async function runGame(input: Interface, game: GameState): Promise<void> {
    while (true) {
        switch (game.phase) {
            case GAME_PHASES.WAITING:
                startRound(game);
                break;

            case GAME_PHASES.CUTTING:
                if (!await handleCutting(input, game))
                    return;

                break;

            case GAME_PHASES.DEALING:
                if (!await handleDealing(input, game))
                    return;

                break;

            case GAME_PHASES.BIDDING:
                if (!await handleBidding(input, game))
                    return;

                break;

            case GAME_PHASES.EXCHANGING:
                if (!await handleExchange(input, game))
                    return;

                break;

            case GAME_PHASES.CONTRACT:
                if (!await handleContract(input, game))
                    return;

                break;

            case GAME_PHASES.PLAYING:
                clearScreen();
                renderHDR();
                renderRoundInfo(game);
                renderContract(game);

                renderTXT("Ready to play the first trick.");

                // (!) Temporary development checkpoint.
                // > Playing tricks will be implemented separately.
                await ask(input, "Press Enter to return to main menu...");

                return;

            case GAME_PHASES.SCORING:
                clearScreen();
                renderHDR();
                renderRoundInfo(game);
                renderContract(game);

                renderTXT("The round is ready for scoring.");

                // (!) Temporary development checkpoint.
                // > Round scoring will be implemented separately.
                await ask(input, "Press Enter to return to main menu...");

                return;

            default:
                throw new Error("This game phase is not implemented in CLI yet.");
        }
    }
}