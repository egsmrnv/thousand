import type { GameState } from "thousand-game";
import type { CLIInput } from "./input.ts";
import { askChoice } from "./input.ts";
import { clearScreen, renderHDR, renderTXT, renderRoundInfo, formatPlayer } from "./render.ts";

export async function passTerminal(
    input: CLIInput,
    game: GameState,
    playerId: number,
    renderPublicInfo?: (game: GameState) => void
): Promise<void> {
    clearScreen();
    renderHDR();
    renderRoundInfo(game);
    renderPublicInfo?.(game);
    renderTXT(`Pass the terminal to ${formatPlayer(playerId)}.`);
    await askChoice(input, "Press Enter when ready...", [""]);
}
