
import { createGameRules } from "thousand-game";
import { askChoice } from "./input.ts";
import { clearScreen, renderHDR, renderTXT, renderMNU, renderGameInfo } from "./render.ts";
import { setupGame, configureRules } from "./setup.ts";
import type { Interface } from "node:readline/promises";
import { runGame } from "./game.ts";

// ##############
// CLI application controller.
// Контроллер консольного приложения.
// ##############

export async function runCLI(input: Interface): Promise<void> {
    let rules = createGameRules();

    // (!) Main application loop.
    while (true) {
        clearScreen();
        renderHDR();

        renderMNU("MAIN MENU", [
            "1. New game",
            "2. Game settings",
            "0. Exit"
        ]);

        const choice = await askChoice(input, "Select option: ", ["1", "2", "0"]);

        switch (choice) {
            case "1": {
                const game = await setupGame(input, rules);

                if (game === null)
                    break;

                await runGame(input, game);
                break;
            }

            case "2":
                rules = await configureRules(input, rules);
                break;

            case "0":
                renderTXT("Goodbye!");
                return;
        }
    }
}
