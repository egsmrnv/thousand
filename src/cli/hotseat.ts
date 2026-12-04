import { getBotSession } from "./bot-session.ts";
import { messages } from "./i18n.ts";
import type { GameState } from "thousand-game";
import type { CLIInput } from "./input.ts";
import { askChoice } from "./input.ts";
import { clearScreen, renderHDR, renderTXT, renderRoundInfo } from "./render.ts";

export async function passTerminal(input: CLIInput, game: GameState, playerId: number, renderPublicInfo?: (game: GameState) => void): Promise<void> {
    clearScreen();
    renderHDR();
    renderRoundInfo(game);
    renderPublicInfo?.(game);
    // (!) A single human needs no terminal handoff.
    const session = getBotSession(game);
    if (session !== undefined)
    {
        if (session.getBotId(playerId) !== undefined)
            throw new Error("A bot must not receive the terminal.");
        return;
    }
    renderTXT(messages.handoff(playerId + 1));
    await askChoice(input, messages.readyPrompt, [""]);
}