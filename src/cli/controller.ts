import { setupBotGame } from "./bot-setup.ts";
import { language, messages, setLanguage } from "./i18n.ts";
import { createGameRules } from "thousand-game";
import { askChoice } from "./input.ts";
import { clearScreen, renderHDR, renderTXT, renderMNU } from "./render.ts";
import { setupGame, configureRules } from "./setup.ts";
import type { CLIInput } from "./input.ts";
import { runGame } from "./game.ts";

// ##############
// CLI application controller.
// Контроллер консольного приложения.
// ##############

export async function runCLI(input: CLIInput): Promise<void> {
    let rules = createGameRules();

    // (!) Main application loop.
    while (true) {
        clearScreen();
        renderHDR();

        renderMNU(messages.mainMenu, [
            messages.newGameOption,
            messages.settingsOption,
            messages.languageOption,
            messages.botGameOption,
            messages.exitOption
        ]);

        const choice = await askChoice(input, messages.selectOption, ["1", "2", "3", "4", "0"]);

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

            case "3":
                setLanguage(language === "en" ? "ru" : "en");
                break;

            case "4": {
                const game = await setupBotGame(input, rules);
                if (game !== null)
                    await runGame(input, game);
                break;
            }

            case "0":
                renderTXT(messages.goodbye);
                return;
        }
    }
}
