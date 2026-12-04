import { messages } from "./i18n.ts";
import { BID_STEP, getActivePlayers, getMinContract, getMaxContract, canDeclareContract, declareContract, canResignContract, resignContract } from "thousand-game";
import { passTerminal } from "./hotseat.ts";
import { ask, askChoice } from "./input.ts";
import { clearScreen, renderHDR, renderTXT, renderMNU, renderRoundInfo, renderHand, renderContract } from "./render.ts";

import type { GameState } from "thousand-game";
import type { CLIInput } from "./input.ts";

// ##############
// CLI contract operations.
// Окончательный заказ и роспись в CLI.
// ##############

/**
 * Обрабатывает объявление окончательного заказа и возможность росписи.
 *
 * Handles final contract declaration and contract resignation.
 *
 * @returns Whether to continue the game. / Продолжать ли партию. (true / false)
 */
export async function handleContract(input: CLIInput, game: GameState): Promise<boolean> {
    const playerId = game.currentPlayerId;
    const bidding = game.bidding;

    if (playerId === null || bidding === null)
        throw new Error(messages.missingContractPhase);

    const player = getActivePlayers(game).find(player => player.id === playerId);

    if (player === undefined)
        throw new Error(messages.missingDeclarer);

    const minContract = getMinContract(game, playerId);
    const maxContract = getMaxContract(game, playerId);

    if (minContract === null || maxContract === null)
        throw new Error(messages.invalidContractRange);

    // (!) Hot Seat mode.
    await passTerminal(input, game, playerId);

    clearScreen();
    renderHDR();
    renderRoundInfo(game);
    renderHand(player, game);

    renderTXT(messages.finalContract);
    renderTXT("--------------------------------");
    renderTXT(messages.winningBid(bidding.currentBid));
    renderTXT(messages.minContract(minContract));
    renderTXT(messages.maxContract(maxContract));
    renderTXT("");

    const choices: string[] = [];

    // (!) Build the list of valid contract amounts.
    for (let amount = minContract; amount <= maxContract; amount += BID_STEP)
        if (canDeclareContract(game, playerId, amount))
            choices.push(String(amount));

    renderTXT(messages.availableContracts(choices.join(", ")));
    renderTXT("");
    renderTXT(messages.quitGame);

    const choice = await askChoice(input, messages.contractPrompt, [...choices, "0"]);
    clearScreen();

    if (choice === "0")
        return false;

    // (!) The engine validates and declares the contract.
    declareContract(game, playerId, Number(choice));

    renderHDR();
    renderContract(game);

    // ##############
    // Contract resignation.
    // Роспись контракта.
    // ##############

    // (!) Resignation is available only after declaring
    // > the contract and before playing the first card.
    const options = [messages.startPlaying];
    const actions = ["1"];

    if (canResignContract(game, playerId))
    {
        options.push(messages.resign);
        actions.push("2");
    }

    options.push(messages.quitGame);
    actions.push("0");

    renderMNU(messages.contractAction, options);

    const action = await askChoice(
        input,
        messages.selectOption,
        actions
    );

    if (action === "0")
        return false;

    if (action === "2")
    {
        resignContract(game, playerId);

        clearScreen();
        renderHDR();
        renderContract(game);

        renderTXT(messages.contractResigned);
        renderTXT(messages.noTricks);

        await ask(input, messages.continuePrompt);
    }

    return true;
}
