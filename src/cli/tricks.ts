
import { RANKS, MARRIAGE_ACE_POINTS, getActivePlayers, getPlayerLegalMoves, canDeclareMarriageOnPlay, getMarriagePoints, playCard } from "thousand-game";
import { ask, askChoice } from "./input.ts";
import { clearScreen, renderHDR, renderTXT, renderMNU, renderRoundInfo, renderContract, renderHand, renderTrump, renderCurrentTrick, renderTrickResult, renderCardChoices, formatPlayer, formatCard, formatSuit } from "./render.ts";

import type { GameState, Card } from "thousand-game";
import type { Interface } from "node:readline/promises";

// ##############
// CLI card play and trick operations.
// Розыгрыш карт и взяток в CLI.
// ##############

/**
 * Отображает объявление марьяжа.
 * Displays the marriage declaration.
 */
function renderMarriageDeclaration(playerId: number, card: Card): void {
    if (card.rank === RANKS.ACE)
    {
        renderTXT(`${formatPlayer(playerId)} declared an Ace marriage.`);
        renderTXT(`Marriage bonus: +${MARRIAGE_ACE_POINTS}`);
    }
    else
    {
        renderTXT(`${formatPlayer(playerId)} declared a ${formatSuit(card.suit)} marriage.`);
        renderTXT(`Marriage bonus: +${getMarriagePoints(card.suit)}`);
    }

    renderTXT("");
}

/**
 * Обрабатывает один ход игрока.
 * Handles a single move.
 *
 * @returns Whether to continue the game. / Продолжать ли партию. (true / false)
 */
export async function handlePlaying(input: Interface, game: GameState): Promise<boolean> {
    const playerId = game.currentPlayerId;

    if (playerId === null || game.contract === null)
        throw new Error("Playing phase is not initialized.");

    const player = getActivePlayers(game).find(player => player.id === playerId);

    if (player === undefined)
        throw new Error("Current player not found.");

    // (!) Hot Seat mode.
    clearScreen();
    renderHDR();
    renderRoundInfo(game);
    renderContract(game);
    renderTrump(game);
    renderCurrentTrick(game);

    renderTXT(`Pass the terminal to ${formatPlayer(playerId)}.`);

    await ask(input, "Press Enter when ready...");

    // (!) DangerZone is available only with penalties enabled.
    const dangerZone = game.rules.enablePenalties && game.rules.enableDangerZone;

    const legalMoves = getPlayerLegalMoves(game, playerId);

    if (legalMoves.length === 0)
        throw new Error("No legal moves available.");

    // (!) In DangerZone all owned cards can be selected.
    // > Otherwise only legal moves are available.
    const availableCards = dangerZone ? player.hand : legalMoves;

    let selectedCard: Card;
    let declareMarriage: boolean;

    // ##############
    // Card selection and confirmation.
    // Выбор и подтверждение карты.
    // ##############

    while (true) {
        clearScreen();
        renderHDR();
        renderRoundInfo(game);
        renderContract(game);
        renderTrump(game);
        renderCurrentTrick(game);
        renderHand(player);

        renderTXT(`Round points: ${player.roundPoints}`);
        renderTXT(`Tricks won: ${player.tricksWon}`);
        renderTXT("");

        if (dangerZone)
        {
            renderTXT("(!) DANGER ZONE");
            renderTXT("Illegal card plays will be penalized.");
            renderTXT("");
        }

        renderTXT(dangerZone ? "SELECT CARD" : "AVAILABLE MOVES");
        renderCardChoices(availableCards);

        const choices = availableCards.map(
            (_, index) => String(index + 1)
        );

        renderTXT("0. Quit game");

        const choice = await askChoice(
            input,
            "Select card: ",
            [...choices, "0"]
        );

        if (choice === "0")
        {
            clearScreen();
            return false;
        }

        selectedCard = availableCards[Number(choice) - 1];

        // (!) Selecting a card does not execute the move.
        renderTXT("");
        renderTXT(`Selected card: ${formatCard(selectedCard)}`);

        const options = ["1. Play card"];
        const actions = ["1"];

        // (!) Check marriage declaration before playing the card.
        if (canDeclareMarriageOnPlay(game, playerId, selectedCard))
        {
            options.push("2. Play card and declare marriage");
            actions.push("2");
        }

        options.push("3. Select another card");
        actions.push("3");

        options.push("0. Quit game");
        actions.push("0");

        renderMNU("CARD ACTION", options);

        const action = await askChoice(
            input,
            "Select option: ",
            actions
        );

        if (action === "0")
        {
            clearScreen();
            return false;
        }

        // (!) Cancel the selection without changing game state.
        if (action === "3")
            continue;

        declareMarriage = action === "2";

        break;
    }

    // ##############
    // Execute the selected move.
    // Выполнение выбранного хода.
    // ##############

    const previousPoints = player.totalPoints;

    // (!) Hide all private information before executing the move.
    clearScreen();

    const result = playCard(
        game,
        playerId,
        selectedCard,
        declareMarriage
    );

    renderHDR();

    // (!) DANGER ZONE
    // > The engine has already applied the penalty
    // > and cancelled the round.
    if (result.outcome === 1)
    {
        renderTXT("DANGER ZONE — ILLEGAL MOVE");
        renderTXT("--------------------------------");

        renderTXT(`${formatPlayer(playerId)} attempted to play ${formatCard(selectedCard)}.`);
        renderTXT(`Previous score: ${previousPoints}`);
        renderTXT(`Current score: ${player.totalPoints}`);
        renderTXT("");
        renderTXT("The round was cancelled.");
        renderTXT("The dealer has changed.");
        renderTXT("");

        renderRoundInfo(game);

        await ask(input, "Press Enter to continue...");

        return true;
    }

    // ##############
    // Public move result.
    // Публичный результат хода.
    // ##############

    renderTXT(`${formatPlayer(playerId)} played ${formatCard(selectedCard)}.`);
    renderTXT("");

    if (declareMarriage)
        renderMarriageDeclaration(playerId, selectedCard);

    renderTrump(game);

    if (result.completedTrick !== null)
        renderTrickResult(result.completedTrick);
    else
        renderCurrentTrick(game);

    if (game.currentPlayerId !== null)
        renderTXT(`Next player: ${formatPlayer(game.currentPlayerId)}`);
    else
        renderTXT("The round is completed.");

    renderTXT("");

    await ask(input, "Press Enter to continue...");

    return true;
}