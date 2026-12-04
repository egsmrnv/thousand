
import { getActivePlayers, canTakeTalon, takeTalon, getVisibleTalon, canRequestTalonRedeal, requestTalonRedeal, canExchangeCards, exchangeCards } from "thousand-game";
import { ask, askChoice } from "./input.ts";
import { clearScreen, renderHDR, renderTXT, renderMNU, renderRoundInfo, renderBiddingWinner, renderHand, renderTalon, renderCardChoices, formatPlayer } from "./render.ts";

import type { GameState, CardTransfer } from "thousand-game";
import type { Interface } from "node:readline/promises";

// ##############
// CLI talon and card exchange operations.
// Получение прикупа и обмен картами в CLI.
// ##############

/**
 * Обрабатывает получение прикупа, пересдачу и передачу карт соперникам.
 *
 * Handles taking the talon, redeals and card transfers to opponents.
 *
 * @returns Whether to continue the game. / Продолжать ли партию. (true / false)
 */
export async function handleExchange(input: Interface, game: GameState): Promise<boolean> {
    const bidding = game.bidding;
    const playerId = game.currentPlayerId;

    if (bidding === null || playerId === null)
        throw new Error("Exchange is not initialized.");

    const player = getActivePlayers(game).find(player => player.id === playerId);

    if (player === undefined)
        throw new Error("Winning bidder not found.");

    clearScreen();
    renderHDR();
    renderRoundInfo(game);
    renderBiddingWinner(game);

    renderTXT(`Pass the terminal to ${formatPlayer(playerId)}.`);

    await ask(input, "Press Enter when ready...");

    // (!) Select the talon without revealing its cards.
    if (game.exchange === null) {
        clearScreen();
        renderHDR();

        const options: string[] = [];
        const choices: string[] = [];

        if (canTakeTalon(game, playerId, 0))
        {
            options.push("1. Take talon 1");
            choices.push("1");
        }

        if (canTakeTalon(game, playerId, 1))
        {
            options.push("2. Take talon 2");
            choices.push("2");
        }

        options.push("0. Quit game");
        choices.push("0");

        renderMNU("SELECT TALON", options);

        const choice = await askChoice(input, "Select talon: ", choices);

        if (choice === "0")
            return false;

        const talonIndex = choice === "1" ? 0 : 1;

        takeTalon(game, playerId, talonIndex);
    }

    // (!) Reveal the selected talon publicly only
    // > if every player is allowed to see it.
    const isPublic = game.players.every(player => getVisibleTalon(game, player.id).length > 0);
    const visibleTalon = getVisibleTalon(game, playerId);

    if (isPublic) {
        clearScreen();
        renderHDR();
        renderTXT("PUBLIC TALON");
        renderTalon(visibleTalon);

        await ask(input, "Press Enter to continue...");
    }

    // (!) Private information of the winning bidder.
    clearScreen();
    renderHDR();
    renderRoundInfo(game);

    renderTalon(visibleTalon);
    renderHand(player);

    if (game.rules.enableDrums)
        renderTXT(`Drums remaining: ${player.drumsRemaining}`);

    const options = ["1. Continue to exchange"];
    const choices = ["1"];

    // (!) A weak-talon redeal is checked before exchanging cards.
    if (canRequestTalonRedeal(game, playerId))
    {
        options.push("2. Request redeal");
        choices.push("2");
    }

    options.push("0. Quit game");
    choices.push("0");

    renderMNU("TALON REVIEW", options);

    const choice = await askChoice(input, "Select option: ", choices);

    clearScreen();

    if (choice === "0")
        return false;

    if (choice === "2")
    {
        requestTalonRedeal(game, playerId);

        renderHDR();
        renderTXT(`${formatPlayer(playerId)} requested a talon redeal.`);

        await ask(input, "Press Enter to continue...");
        return true;
    }

    // ##############
    // Select cards for transfer.
    // Выбор карт для передачи.
    // ##############

    const opponents = getActivePlayers(game).filter(opponent => opponent.id !== playerId);
    const availableCards = [...player.hand];
    const transfers: CardTransfer[] = [];

    for (const opponent of opponents) {
        clearScreen();
        renderHDR();

        renderTXT("CARD EXCHANGE");
        renderTXT(`Select a card for ${formatPlayer(opponent.id)}.`);
        renderTXT("");

        renderCardChoices(availableCards);

        const cardChoices = availableCards.map((_, index) => String(index + 1));

        renderTXT("0. Quit game");

        const selected = await askChoice(input, "Select card: ", [...cardChoices, "0"]);

        if (selected === "0")
        {
            clearScreen();
            return false;
        }

        const cardIndex = Number(selected) - 1;
        const card = availableCards[cardIndex];

        transfers.push({
            recipientId: opponent.id,
            card: card
        });

        // (!) Remove the selected card from the local list only.
        // > The actual hand remains unchanged until exchangeCards().
        availableCards.splice(cardIndex, 1);
    }

    // (!) Validate and apply all transfers as one action.
    if (!canExchangeCards(game, playerId, transfers))
        throw new Error("Invalid card exchange.");

    exchangeCards(game, playerId, transfers);

    // (!) Hide all private card selections.
    clearScreen();
    renderHDR();

    renderTXT("Card exchange completed.");
    renderTXT("");

    await ask(input, "Press Enter to continue...");

    return true;
}