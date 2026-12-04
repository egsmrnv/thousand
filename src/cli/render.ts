import type { GameState } from "thousand-game";

// ##############
// CLI rendering operations.
// Операции отображения консольного клиента.
// ##############

export function clearScreen(): void {
    console.clear();
}

/**
 * Заголовок приложения.
 * App header display.
 */
export function renderHDR(): void {
    console.log("================================");
    console.log("            THOUSAND");
    console.log("         Console Edition");
    console.log("================================");
    console.log("");
}

export function renderTXT(txt: string): void {
    console.log(txt);
}

export function renderERR(txt: string): void {
    console.error(`Error: ${txt}`);
}

export function renderMNU(title: string, options: readonly string[]): void {
    renderTXT(title);
    renderTXT("--------------------------------");

    for (const option of options)
        renderTXT(option);

    renderTXT("");
}

export function renderGameInfo(game: GameState): void {
    renderTXT("Game initialized.");
    renderTXT("--------------------------------");

    renderTXT(`Players: ${game.players.length}`);
    renderTXT(`Round: ${game.roundNumber}`);
    renderTXT(`Dealer ID: ${game.dealerId}`);

    renderTXT("");
}