
import { BID_STEP, getActivePlayers, getMinContract, getMaxContract, canDeclareContract, declareContract, canResignContract, resignContract } from "thousand-game";
import { ask, askChoice } from "./input.ts";
import { clearScreen, renderHDR, renderTXT, renderMNU, renderRoundInfo, renderHand, renderContract, formatPlayer } from "./render.ts";

import type { GameState } from "thousand-game";
import type { Interface } from "node:readline/promises";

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
export async function handleContract(input: Interface, game: GameState): Promise<boolean> {
    const playerId = game.currentPlayerId;
    const bidding = game.bidding;

    if (playerId === null || bidding === null)
        throw new Error("Contract phase is not initialized.");

    const player = getActivePlayers(game).find(player => player.id === playerId);

    if (player === undefined)
        throw new Error("Contract player not found.");

    const minContract = getMinContract(game, playerId);
    const maxContract = getMaxContract(game, playerId);

    if (minContract === null || maxContract === null)
        throw new Error("Invalid contract range.");

    // (!) Hot Seat mode.
    clearScreen();
    renderHDR();
    renderRoundInfo(game);

    renderTXT(`Pass the terminal to ${formatPlayer(playerId)}.`);

    await ask(input, "Press Enter when ready...");

    clearScreen();
    renderHDR();
    renderRoundInfo(game);
    renderHand(player);

    renderTXT("FINAL CONTRACT");
    renderTXT("--------------------------------");
    renderTXT(`Winning bid: ${bidding.currentBid}`);
    renderTXT(`Minimum contract: ${minContract}`);
    renderTXT(`Maximum contract: ${maxContract}`);
    renderTXT("");

    const choices: string[] = [];

    // (!) Build the list of valid contract amounts.
    for (let amount = minContract; amount <= maxContract; amount += BID_STEP)
        if (canDeclareContract(game, playerId, amount))
            choices.push(String(amount));

    renderTXT(`Available contracts: ${choices.join(", ")}`);
    renderTXT("");
    renderTXT("0. Quit game");

    const choice = await askChoice(input, "Contract amount: ", [...choices, "0"]);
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
    const options = ["1. Start playing"];
    const actions = ["1"];

    if (canResignContract(game, playerId))
    {
        options.push("2. Resign contract");
        actions.push("2");
    }

    options.push("0. Quit game");
    actions.push("0");

    renderMNU("CONTRACT ACTION", options);

    const action = await askChoice(
        input,
        "Select option: ",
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

        renderTXT("The contract was resigned.");
        renderTXT("The round ended without playing tricks.");

        await ask(input, "Press Enter to continue...");
    }

    return true;
}