import { getVisibleTalon } from "thousand-game";
import type { GameState } from "thousand-game";
import type { BotSession } from "../bots/index.ts";
import { messages } from "./i18n.ts";
import { askChoice } from "./input.ts";
import type { CLIInput } from "./input.ts";
import { clearScreen, renderHDR, renderTXT, renderRoundInfo, renderCutResult, renderTalon, renderContract, renderTrump, renderCurrentTrick, renderTrickResult, formatCard, formatPlayer } from "./render.ts";
import { renderMarriageDeclaration } from "./tricks.ts";

// ##############
// Public computer turn.
// Публичное отображение хода компьютера.
// ##############

export async function acknowledgeBot(input: CLIInput): Promise<boolean> {
    return await askChoice(input, messages.botContinuePrompt, ["", "0"]) !== "0";
}

/**
 * Исполняет одно решение бота и показывает только публичный результат.
 * Executes a bot decision and displays only its public outcome.
 */
export async function handleBotTurn(input: CLIInput, game: GameState, session: BotSession, playerId: number): Promise<boolean> {
    const decision = session.decide(playerId, "turn");
    if (decision.kind === "skip" || decision.kind === "challengeBid" || decision.kind === "requestRedeal" || decision.kind === "resignContract")
        throw new Error("Unexpected decision for a bot turn.");

    const result = session.apply(playerId, decision);
    const name = formatPlayer(playerId, game);
    clearScreen();
    renderHDR();
    renderRoundInfo(game);

    switch (decision.kind)
    {
        case "cut":
            if (result.kind !== "cut") throw new Error("Missing cut result.");
            renderTXT(messages.botCut(name, decision.count));
            renderCutResult(result.result);
            break;
        case "raiseBid":
            renderTXT(messages.raised(name, decision.amount));
            break;
        case "passBid":
            renderTXT(messages.passed(name));
            break;
        case "takeTalon":
            renderTXT(messages.botTookTalon(name, decision.index + 1));
            // (!) Only publicly visible talon cards are displayed.
            if (game.players.every(player => getVisibleTalon(game, player.id).length > 0))
            {
                renderTXT(messages.publicTalon);
                renderTalon(getVisibleTalon(game, playerId));
            }
            break;
        case "requestTalonRedeal":
            renderTXT(messages.talonRedeal(name));
            break;
        case "exchangeCards":
            // (!) Never print transfers or the bot's hand.
            renderTXT(messages.botExchanged(name));
            break;
        case "declareContract":
        {
            // (!) Offer resignation exactly once, immediately after declaration.
            const resignation = session.decide(playerId, "resignation");
            if (resignation.kind === "resignContract")
            {
                session.apply(playerId, resignation);
                renderContract(game);
                renderTXT(messages.contractResigned);
                renderTXT(messages.noTricks);
            }
            else if (resignation.kind === "skip")
                renderContract(game);
            else
                throw new Error("Unexpected resignation decision.");
            break;
        }
        case "playCard":
            if (result.kind !== "play" || result.result.outcome !== 0)
                throw new Error("Unexpected bot play result.");
            renderTXT(messages.played(name, formatCard(decision.card)));
            if (decision.declareMarriage)
                renderMarriageDeclaration(playerId, decision.card, game);
            renderTrump(game);
            if (result.result.completedTrick !== null)
                renderTrickResult(result.result.completedTrick, game);
            else
                renderCurrentTrick(game);
            if (game.currentPlayerId !== null)
                renderTXT(messages.nextPlayer(formatPlayer(game.currentPlayerId, game)));
            else
                renderTXT(messages.roundDone);
            break;
    }
    return acknowledgeBot(input);
}