import { getBotSession } from "./bot-session.ts";
import { messages } from "./i18n.ts";
import { RANKS, MARRIAGE_ACE_POINTS, getActivePlayers, getPlayerLegalMoves, canDeclareMarriageOnPlay, getMarriagePoints, playCard } from "thousand-game";
import { passTerminal } from "./hotseat.ts";
import { ask, askChoice } from "./input.ts";
import { clearScreen, renderHDR, renderTXT, renderMNU, renderRoundInfo, renderContract, renderHand, renderTrump, renderCurrentTrick, renderTrickResult, renderCardChoices, formatPlayer, formatCard, formatSuit } from "./render.ts";

import type { GameState, Card } from "thousand-game";
import type { CLIInput } from "./input.ts";

// ##############
// CLI card play and trick operations.
// Розыгрыш карт и взяток в CLI.
// ##############

/**
 * Отображает объявление марьяжа.
 * Displays the marriage declaration.
 */
export function renderMarriageDeclaration(playerId: number, card: Card, game?: GameState): void {
    if (card.rank === RANKS.ACE)
    {
        renderTXT(messages.aceMarriage(formatPlayer(playerId, game)));
        renderTXT(messages.marriageBonus(MARRIAGE_ACE_POINTS));
    }
    else
    {
        renderTXT(messages.suitMarriage(formatPlayer(playerId, game), formatSuit(card.suit)));
        renderTXT(messages.marriageBonus(getMarriagePoints(card.suit)));
    }

    renderTXT("");
}

function renderPlayingInfo(game: GameState): void {
    renderContract(game);
    renderTrump(game);
    renderCurrentTrick(game);
}

/**
 * Обрабатывает один ход игрока.
 * Handles a single move.
 *
 * @returns Whether to continue the game. / Продолжать ли партию. (true / false)
 */
export async function handlePlaying(input: CLIInput, game: GameState): Promise<boolean> {
    const playerId = game.currentPlayerId;

    if (playerId === null || game.contract === null)
        throw new Error(messages.missingPlay);

    const player = getActivePlayers(game).find(player => player.id === playerId);

    if (player === undefined)
        throw new Error(messages.missingPlayer);

    // (!) Hot Seat mode.
    await passTerminal(input, game, playerId, renderPlayingInfo);

    // (!) DangerZone is available only with penalties enabled.
    const dangerZone = game.rules.enablePenalties && game.rules.enableDangerZone;

    const legalMoves = getPlayerLegalMoves(game, playerId);

    if (legalMoves.length === 0)
        throw new Error(messages.missingMoves);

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
        renderPlayingInfo(game);
        renderHand(player, game);

        renderTXT(messages.roundPoints(player.roundPoints));
        renderTXT(messages.tricksWon(player.tricksWon));
        renderTXT("");

        if (dangerZone)
        {
            renderTXT(messages.dangerZone);
            renderTXT(messages.dangerWarning);
            renderTXT("");
        }

        renderTXT(dangerZone ? messages.selectCard : messages.legalMoves);
        renderCardChoices(availableCards);

        const choices = availableCards.map(
            (_, index) => String(index + 1)
        );

        renderTXT(messages.quitGame);

        const choice = await askChoice(
            input,
            messages.cardPrompt,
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
        renderTXT(messages.selectedCard(formatCard(selectedCard)));

        const options = [messages.playCard];
        const actions = ["1"];

        // (!) Check marriage declaration before playing the card.
        if (canDeclareMarriageOnPlay(game, playerId, selectedCard))
        {
            options.push(messages.playMarriage);
            actions.push("2");
        }

        options.push(messages.reselect);
        actions.push("3");

        options.push(messages.quitGame);
        actions.push("0");

        renderMNU(messages.cardAction, options);

        const action = await askChoice(
            input,
            messages.selectOption,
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

    // (!) Public completed tricks include human moves as well as bot moves.
    getBotSession(game)?.recordPlay(result);

    renderHDR();

    // (!) DANGER ZONE
    // > The engine has already applied the penalty
    // > and cancelled the round.
    if (result.outcome === 1)
    {
        renderTXT(messages.illegalMove);
        renderTXT("--------------------------------");

        renderTXT(messages.attempted(formatPlayer(playerId, game), formatCard(selectedCard)));
        renderTXT(messages.previousScore(previousPoints));
        renderTXT(messages.currentScore(player.totalPoints));
        renderTXT("");
        renderTXT(messages.cancelled);
        renderTXT(messages.dealerChanged);
        renderTXT("");

        renderRoundInfo(game);

        await ask(input, messages.continuePrompt);

        return true;
    }

    // ##############
    // Public move result.
    // Публичный результат хода.
    // ##############

    renderTXT(messages.played(formatPlayer(playerId, game), formatCard(selectedCard)));
    renderTXT("");

    if (declareMarriage)
        renderMarriageDeclaration(playerId, selectedCard, game);

    renderTrump(game);

    if (result.completedTrick !== null)
        renderTrickResult(result.completedTrick, game);
    else
        renderCurrentTrick(game);

    if (game.currentPlayerId !== null)
        renderTXT(messages.nextPlayer(formatPlayer(game.currentPlayerId, game)));
    else
        renderTXT(messages.roundDone);

    renderTXT("");

    await ask(input, messages.continuePrompt);

    return true;
}