
import { createGame } from "thousand-game";
import { ask } from "./input.ts";
import { clearScreen, renderHDR, renderTXT } from "./render.ts";
import type { Interface } from "node:readline/promises";

// ##############
// CLI application controller.
// Контроллер консольного приложения.
// ##############

export async function runCLI(input: Interface): Promise<void> {
    clearScreen();
    renderHDR();

    const name = await ask(input, "Player name: ");

    renderTXT(`Welcome, ${name || "Player"}!`);

    // (!) Temporary engine connection test.
    // > Full game setup will be implemented separately.
    const game = createGame(3);

    renderTXT("");
    renderTXT("Game engine initialized.");
    renderTXT(`Players: ${game.players.length}`);
    renderTXT(`Round: ${game.roundNumber}`);
    renderTXT(`Dealer ID: ${game.dealerId}`);
}
