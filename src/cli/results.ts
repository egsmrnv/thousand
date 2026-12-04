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
    renderTXT(formatPlayer(score.playerId));
    renderTXT("--------------------------------");

    if (!score.isActive)
        renderTXT("Inactive dealer");

    renderTXT(`Previous score: ${score.previousPoints}`);
    renderTXT(`Base adjustment: ${formatDelta(score.baseDelta)}`);

    // (!) Detect score resets from the calculated result.
    const resetAfterBase = score.pointsAfterBase - (score.previousPoints + score.baseDelta);

    if (resetAfterBase !== 0)
        renderTXT(`Score reset: ${formatDelta(resetAfterBase)}`);

    // (!) Bolt penalty and accumulated bolts.
    if (game.rules.enableBolts)
    {
        renderTXT(`Bolts: ${score.bolts}`);

        if (score.boltDelta !== 0)
            renderTXT(`Bolt penalty: ${formatDelta(score.boltDelta)}`);
    }

    // > Restore the intermediate score before barrel resolution.
    const pointsBeforeBarrel = score.totalPoints - score.barrelDelta;
    const resetAfterBolt = pointsBeforeBarrel - (score.pointsAfterBase + score.boltDelta);

    if (resetAfterBolt !== 0)
        renderTXT(`Score reset: ${formatDelta(resetAfterBolt)}`);

    // ##############
    // Barrel events.
    // События бочки.
    // ##############

    if (score.playerId === winnerId)
        renderTXT("Game won.");

    else if (winnerId === null)
    {
        if (score.wasOnBarrel)
        {
            if (score.totalPoints === BARREL_SCORE)
                renderTXT("Remains on the barrel.");
            else
                renderTXT("Fell off the barrel.");
        }
        else if (score.totalPoints === BARREL_SCORE)
            renderTXT("Entered the barrel.");

        else if (pointsBeforeBarrel >= BARREL_SCORE)
            renderTXT("Simultaneous barrel entry.");

        if (score.totalPoints === BARREL_SCORE)
        {
            const remainingAttempts =
                BARREL_ATTEMPTS - score.barrelAttemptsUsed;

            renderTXT(`Barrel attempts remaining: ${remainingAttempts}`);
        }
    }

    if (score.barrelDelta !== 0)
        renderTXT(`Barrel adjustment: ${formatDelta(score.barrelDelta)}`);

    const totalDelta = score.totalPoints - score.previousPoints;

    renderTXT("");
    renderTXT(`Total change: ${formatDelta(totalDelta)}`);
    renderTXT(`Final score: ${score.totalPoints}`);
    renderTXT("");
}

/**
 * Отображает итоговые результаты раздачи.
 * Displays the final round results.
 */
export function renderRoundResult(game: GameState, result: RoundResult): void {
    renderTXT(`ROUND ${result.roundNumber} RESULTS`);
    renderTXT("================================");

    renderContract(game);

    if (result.resigned)
        renderTXT("Contract resigned.");
    else if (result.contractDone)
        renderTXT("Contract fulfilled.");
    else
        renderTXT("Contract failed.");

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
        throw new Error("Game winner not found.");

    renderTXT("================================");
    renderTXT("           GAME OVER");
    renderTXT("================================");
    renderTXT("");

    renderTXT(`Winner: ${formatPlayer(winnerId)}`);
    renderTXT(`Rounds played: ${game.roundNumber}`);
    renderTXT("");

    renderTXT("FINAL SCORES");
    renderTXT("--------------------------------");

    for (const player of game.players)
    {
        const winner = player.id === winnerId ? " [Winner]" : "";

        renderTXT(
            `${formatPlayer(player.id)}: ${player.totalPoints}${winner}`
        );
    }

    renderTXT("");
}