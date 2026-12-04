import { getBotSession } from "./bot-session.ts";
import { acknowledgeBot, handleBotTurn } from "./bot-turn.ts";
import { messages } from "./i18n.ts";
import { GAME_PHASES, startRound, cutDeck, dealRound, getActivePlayers, canRequestRedeal, requestRedeal, startBidding } from "thousand-game";
import { passTerminal } from "./hotseat.ts";
import { ask, askChoice } from "./input.ts";
import { clearScreen, renderHDR, renderTXT, renderMNU, renderRoundInfo, renderHand, renderCutResult, formatPlayer } from "./render.ts";

import { handleBidding } from "./bidding.ts";
import { handleExchange } from "./exchange.ts";
import { handleContract } from "./contract.ts";
import { handlePlaying } from "./tricks.ts";
import { handleScoring, handleFinished } from "./scoring.ts";

import type { GameState } from "thousand-game";
import type { CLIInput } from "./input.ts";

// ##############
// Game controller.
// ##############

/**
 * Обрабатывает фазу снятия колоды.
 * Handles the deck cutting phase.
 *
 * @returns Whether to continue the game. / Продолжать ли партию. (true / false)
 */
async function handleCutting(input: CLIInput, game: GameState): Promise<boolean> {
    clearScreen();
    renderHDR();
    renderRoundInfo(game);

    const cutterId = game.currentPlayerId;

    if (cutterId === null)
        throw new Error(messages.missingCutter);

    renderTXT(messages.cutting);
    renderTXT(messages.cutter(formatPlayer(cutterId, game)));
    renderTXT(messages.jacks(game.cutting.jackCount));
    renderTXT(messages.nines(game.cutting.nineCount));
    renderTXT("");

    // (!) The deck must remain hidden.
    const choices = Array.from({ length: game.deck.length - 1 }, (_, index) => String(index + 1));

    renderTXT(messages.quitGame);

    const choice = await askChoice(input, messages.cutPrompt(game.deck.length - 1), [...choices, "0"]);

    if (choice === "0")
        return false;

    const result = cutDeck(game, Number(choice));

    renderTXT("");
    renderCutResult(result);

    await ask(input, messages.continuePrompt);

    return true;
}

/**
 * Обрабатывает раздачу и пересдачу по руке.
 * Handles card dealing and hand-based redeals.
 *
 * @returns Whether to continue the game. / Продолжать ли партию. (true / false)
 */
async function handleDealing(input: CLIInput, game: GameState): Promise<boolean> {
    dealRound(game);

    const activePlayers = getActivePlayers(game);

    // (!) Hot Seat mode.
    // > Each active player reviews only their own hand.
    for (const player of activePlayers) {
        const session = getBotSession(game);
        if (session !== undefined && session.getBotId(player.id) !== undefined)
        {
            const decision = session.decide(player.id, "handReview");
            if (decision.kind === "skip")
                continue;
            if (decision.kind !== "requestRedeal")
                throw new Error("Unexpected hand review decision.");

            session.apply(player.id, decision);
            clearScreen();
            renderHDR();
            renderTXT(messages.handRedeal(formatPlayer(player.id, game)));
            return acknowledgeBot(input);
        }

        await passTerminal(input, game, player.id);

        clearScreen();
        renderHDR();
        renderHand(player, game);

        if (game.rules.enableDrums)
            renderTXT(messages.drums(player.drumsRemaining));

        const options = [messages.continueOption];
        const choices = ["1"];

        // (!) Check redeal eligibility through the engine.
        if (canRequestRedeal(game, player.id)) {
            options.push(messages.redeal);
            choices.push("2");
        }

        options.push(messages.quitGame);
        choices.push("0");

        renderMNU(messages.handReview, options);

        const choice = await askChoice(
            input,
            messages.selectOption,
            choices
        );

        // (!) Hide the current player's hand.
        clearScreen();

        if (choice === "0")
            return false;

        if (choice === "2") {
            requestRedeal(game, player.id);
            session?.resetMemory();

            renderHDR();
            renderTXT(messages.handRedeal(formatPlayer(player.id, game)));

            await ask(input, messages.continuePrompt);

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
export async function runGame(input: CLIInput, game: GameState): Promise<void> {
    while (true) {
        const session = getBotSession(game);

        // (!) A restart can preserve roundNumber. Reset on every cutting entry.
        if (game.phase === GAME_PHASES.CUTTING)
            session?.resetMemory();

        const playerId = game.currentPlayerId;
        if (session !== undefined && playerId !== null && session.getBotId(playerId) !== undefined &&
            (game.phase === GAME_PHASES.CUTTING || game.phase === GAME_PHASES.EXCHANGING ||
             game.phase === GAME_PHASES.CONTRACT || game.phase === GAME_PHASES.PLAYING))
        {
            if (!await handleBotTurn(input, game, session, playerId))
                return;
            continue;
        }

        // (!) Bidding has its own challenge window before the current turn.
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
                if (!await handlePlaying(input, game))
                    return;
                break;

            case GAME_PHASES.SCORING:
                if (!await handleScoring(input, game))
                    return;
                break;

            case GAME_PHASES.FINISHED:
                await handleFinished(input, game);
                return;

            default:
                throw new Error(messages.unknownPhase);
        }
    }
}
