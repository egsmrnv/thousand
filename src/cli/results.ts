import { messages } from "./i18n.ts";
import { BARREL_SCORE, BARREL_ATTEMPTS } from "thousand-game";
import type { GameState, RoundResult, FinalPlayerRoundScore } from "thousand-game";
import { renderTXT, formatPlayer, renderContract } from "./render.ts";

// ##############
// Round and game results render.
// Отображение результатов раздачи и партии.
// ##############

/**
 * Форматирует положительное или отрицательное изменение счёта.
 * Formats a positive or negative score adjustment.
 */
function formatDelta(points: number): string {
    return points > 0 ? `+${points}` : String(points);
}

/**
 * Отображает результат игрока.
 * Displays a player's result.
 */
function renderPlayerResult(game: GameState, score: FinalPlayerRoundScore, winnerId: number | null): void {
    renderTXT(formatPlayer(score.playerId, game));
    renderTXT("--------------------------------");

    if (!score.isActive)
        renderTXT(messages.inactiveDealer);

    renderTXT(messages.previousScore(score.previousPoints));
    renderTXT(messages.baseDelta(formatDelta(score.baseDelta)));

    // (!) Detect score resets from the calculated result.
    const resetAfterBase = score.pointsAfterBase - (score.previousPoints + score.baseDelta);

    if (resetAfterBase !== 0)
        renderTXT(messages.scoreReset(formatDelta(resetAfterBase)));

    // (!) Bolt penalty and accumulated bolts.
    if (game.rules.enableBolts)
    {
        renderTXT(messages.bolts(score.bolts));

        if (score.boltDelta !== 0)
            renderTXT(messages.boltPenalty(formatDelta(score.boltDelta)));
    }

    // > Restore the intermediate score before barrel resolution.
    const pointsBeforeBarrel = score.totalPoints - score.barrelDelta;
    const resetAfterBolt = pointsBeforeBarrel - (score.pointsAfterBase + score.boltDelta);

    if (resetAfterBolt !== 0)
        renderTXT(messages.scoreReset(formatDelta(resetAfterBolt)));

    // ##############
    // Barrel events.
    // События бочки.
    // ##############

    if (score.playerId === winnerId)
        renderTXT(messages.gameWon);

    else if (winnerId === null)
    {
        if (score.wasOnBarrel)
        {
            if (score.totalPoints === BARREL_SCORE)
                renderTXT(messages.staysOnBarrel);
            else
                renderTXT(messages.fellOffBarrel);
        }
        else if (score.totalPoints === BARREL_SCORE)
            renderTXT(messages.enteredBarrel);

        else if (pointsBeforeBarrel >= BARREL_SCORE)
            renderTXT(messages.simultaneousEntry);

        if (score.totalPoints === BARREL_SCORE)
        {
            const remainingAttempts =
                BARREL_ATTEMPTS - score.barrelAttemptsUsed;

            renderTXT(messages.barrelAttempts(remainingAttempts));
        }
    }

    if (score.barrelDelta !== 0)
        renderTXT(messages.barrelDelta(formatDelta(score.barrelDelta)));

    const totalDelta = score.totalPoints - score.previousPoints;

    renderTXT("");
    renderTXT(messages.totalDelta(formatDelta(totalDelta)));
    renderTXT(messages.finalScore(score.totalPoints));
    renderTXT("");
}

/**
 * Отображает итоговые результаты раздачи.
 * Displays the final round results.
 */
export function renderRoundResult(game: GameState, result: RoundResult): void {
    renderTXT(messages.roundResults(result.roundNumber));
    renderTXT("================================");

    renderContract(game);

    if (result.resigned)
        renderTXT(messages.resignedResult);
    else if (result.contractDone)
        renderTXT(messages.fulfilled);
    else
        renderTXT(messages.failed);

    renderTXT("");

    for (const score of result.players)
        renderPlayerResult(game, score, result.winnerId);
}

/**
 * Отображает победителя и окончательный счёт партии.
 * Displays the winner and final game scores.
 */
export function renderGameWinner(game: GameState): void {
    const winnerId = game.winnerId;

    if (winnerId === null)
        throw new Error(messages.missingWinner);

    renderTXT("================================");
    renderTXT(messages.gameOver);
    renderTXT("================================");
    renderTXT("");

    renderTXT(messages.winner(formatPlayer(winnerId, game)));
    renderTXT(messages.roundsPlayed(game.roundNumber));
    renderTXT("");

    renderTXT(messages.finalScores);
    renderTXT("--------------------------------");

    for (const player of game.players)
    {
        const winner = player.id === winnerId ? messages.winnerTag : "";

        renderTXT(
            `${formatPlayer(player.id, game)}: ${player.totalPoints}${winner}`
        );
    }

    renderTXT("");
}