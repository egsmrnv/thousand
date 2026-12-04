import { getBotSession } from "./bot-session.ts";
import { messages } from "./i18n.ts";
import { getActivePlayers, canTakeTalon, takeTalon, getVisibleTalon, canRequestTalonRedeal, requestTalonRedeal, canExchangeCards, exchangeCards } from "thousand-game";
import { passTerminal } from "./hotseat.ts";
import { ask, askChoice } from "./input.ts";
import { clearScreen, renderHDR, renderTXT, renderMNU, renderRoundInfo, renderBiddingWinner, renderHand, renderTalon, renderCardChoices, formatPlayer } from "./render.ts";

import type { GameState, CardTransfer } from "thousand-game";
import type { CLIInput } from "./input.ts";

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
export async function handleExchange(input: CLIInput, game: GameState): Promise<boolean> {
    const bidding = game.bidding;
    const playerId = game.currentPlayerId;

    if (bidding === null || playerId === null)
        throw new Error(messages.missingExchange);

    const player = getActivePlayers(game).find(player => player.id === playerId);

    if (player === undefined)
        throw new Error(messages.missingAuctionWinner);

    await passTerminal(input, game, playerId, renderBiddingWinner);

    // (!) Select the talon without revealing its cards.
    if (game.exchange === null) {
        clearScreen();
        renderHDR();

        const options: string[] = [];
        const choices: string[] = [];

        if (canTakeTalon(game, playerId, 0))
        {
            options.push(messages.takeFirst);
            choices.push("1");
        }

        if (canTakeTalon(game, playerId, 1))
        {
            options.push(messages.takeSecond);
            choices.push("2");
        }

        options.push(messages.quitGame);
        choices.push("0");

        renderMNU(messages.selectTalon, options);

        const choice = await askChoice(input, messages.talonPrompt, choices);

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
        renderTXT(messages.publicTalon);
        renderTalon(visibleTalon);

        await ask(input, messages.continuePrompt);
        await passTerminal(input, game, playerId);
    }

    // (!) Private information of the winning bidder.
    clearScreen();
    renderHDR();
    renderRoundInfo(game);

    renderTalon(visibleTalon);
    renderHand(player, game);

    if (game.rules.enableDrums)
        renderTXT(messages.drums(player.drumsRemaining));

    const options = [messages.startExchange];
    const choices = ["1"];

    // (!) A weak-talon redeal is checked before exchanging cards.
    if (canRequestTalonRedeal(game, playerId))
    {
        options.push(messages.redeal);
        choices.push("2");
    }

    options.push(messages.quitGame);
    choices.push("0");

    renderMNU(messages.talonReview, options);

    const choice = await askChoice(input, messages.selectOption, choices);

    clearScreen();

    if (choice === "0")
        return false;

    if (choice === "2")
    {
        requestTalonRedeal(game, playerId);
        getBotSession(game)?.resetMemory();

        renderHDR();
        renderTXT(messages.talonRedeal(formatPlayer(playerId, game)));

        await ask(input, messages.continuePrompt);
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

        renderTXT(messages.exchange);
        renderTXT(getBotSession(game) === undefined
            ? messages.transferCard(opponent.id + 1)
            : messages.transferCardNamed(formatPlayer(opponent.id, game)));
        renderTXT("");

        renderCardChoices(availableCards);

        const cardChoices = availableCards.map((_, index) => String(index + 1));

        renderTXT(messages.quitGame);

        const selected = await askChoice(input, messages.cardPrompt, [...cardChoices, "0"]);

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
        throw new Error(messages.invalidExchange);

    exchangeCards(game, playerId, transfers);

    // (!) Hide all private card selections.
    clearScreen();
    renderHDR();

    renderTXT(messages.exchangeDone);
    renderTXT("");

    await ask(input, messages.continuePrompt);

    return true;
}