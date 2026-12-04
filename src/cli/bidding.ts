import { GAME_PHASES, BID_STEP, getActivePlayers, getMaxBid, canRaiseBid, canPassBid, raiseBid, passBid, challengeBid } from "thousand-game";
import { ask, askChoice } from "./input.ts";
import { clearScreen, renderHDR, renderTXT, renderMNU, renderRoundInfo, renderHand, renderBiddingInfo, formatPlayer } from "./render.ts";

import type { GameState } from "thousand-game";
import type { Interface } from "node:readline/promises";

// ##############
// CLI bidding and challenge operations.
// Торговля и оспаривание ставок в CLI.
// ##############

/**
 * Возможность оспаривания последней ставки.
 * Challenge window for the latest bid.
 *
 * @returns Whether to continue the game. / Продолжать ли партию. (true / false)
 */
async function handleChallengeWindow(input: Interface, game: GameState): Promise<boolean> {
    const bidding = game.bidding;

    if (bidding === null)
        throw new Error("Bidding is not initialized.");

    // (!) Challenge is available only in an open window.
    if (!bidding.challengeOpen)
        return true;

    const bidderId = bidding.highestBidderId;

    // (!) Passed players can challenge a bid too.
    // > Only the bidder and inactive dealer are excluded.
    const challengers = getActivePlayers(game).filter(player => player.id !== bidderId);

    for (const challenger of challengers) {
        clearScreen();
        renderHDR();
        renderRoundInfo(game);
        renderBiddingInfo(game);

        renderTXT(`Challenge opportunity: ${formatPlayer(challenger.id)}`);
        renderTXT("");

        renderMNU("CHALLENGE", [
            `1. Challenge bid ${bidding.currentBid}`,
            "2. No challenge",
            "0. Quit game"
        ]);

        const choice = await askChoice(input, "Select option: ", ["1", "2", "0"]);

        if (choice === "0")
            return false;

        // > Another opponent may still challenge.
        if (choice === "2")
            continue;

        // (!) The engine checks the bidder's actual hand.
        const confirmed = challengeBid(game, challenger.id);

        clearScreen();
        renderHDR();

        renderTXT(`${formatPlayer(challenger.id)} challenged ${formatPlayer(bidderId)}.`);
        renderTXT("");

        if (confirmed) {
            renderTXT("Bluff confirmed.");
            renderTXT(`${formatPlayer(bidderId)} received a penalty.`);
            renderTXT("The round was cancelled.");
            renderTXT("The dealer has changed.");
        }
        else {
            renderTXT("The bid was justified.");
            renderTXT("Bidding continues.");
        }

        renderTXT("");
        renderRoundInfo(game);

        await ask(input, "Press Enter to continue...");

        // (!) The first challenge closes the window.
        return true;
    }

    // (!) No challenge was requested.
    // > The next accepted bidding action closes the window.
    return true;
}

/**
 * Обрабатывает одно действие торговли.
 * Handles a single bidding action.
 *
 * @returns Whether to continue the game. / Продолжать ли партию. (true / false)
 */
export async function handleBidding(input: Interface, game: GameState): Promise<boolean> {
    // (!) Challenges must be processed before the next bid or pass.
    if (!await handleChallengeWindow(input, game))
        return false;

    // (!) A confirmed bluff returns the game to CUTTING.
    if (game.phase !== GAME_PHASES.BIDDING)
        return true;

    const bidding = game.bidding;
    const playerId = game.currentPlayerId;

    if (bidding === null || playerId === null)
        throw new Error("Bidding is not initialized.");

    const player = getActivePlayers(game).find(player => player.id === playerId);

    if (player === undefined)
        throw new Error("Current bidder not found.");

    // (!) Hot Seat mode.
    clearScreen();
    renderHDR();
    renderRoundInfo(game);
    renderBiddingInfo(game);

    renderTXT(`Pass the terminal to ${formatPlayer(playerId)}.`);

    await ask(input, "Press Enter when ready...");

    // (!) Private bidding information.
    clearScreen();
    renderHDR();
    renderRoundInfo(game);
    renderBiddingInfo(game);
    renderHand(player);

    const nextBid = bidding.currentBid + BID_STEP;
    const maxBid = getMaxBid(player.hand, game.rules);

    renderTXT(`Maximum justified bid: ${maxBid}`);
    renderTXT("");

    const options: string[] = [];
    const choices: string[] = [];

    // (!) All bidding actions must be validated by the engine.
    if (canRaiseBid(game, playerId, nextBid)) {
        const bluff = nextBid > maxBid ? " (Bluff)" : "";

        options.push(`1. Raise to ${nextBid}${bluff}`);
        choices.push("1");
    }

    if (canPassBid(game, playerId)) {
        options.push("2. Pass");
        choices.push("2");
    }

    options.push("0. Quit game");
    choices.push("0");

    renderMNU("YOUR BID", options);

    const choice = await askChoice(input, "Select option: ", choices);

    // (!) Hide the current player's hand and justified bid limit.
    clearScreen();

    if (choice === "0")
        return false;

    if (choice === "1")
        raiseBid(game, playerId, nextBid);
    else
        passBid(game, playerId);

    // Public action result.
    renderHDR();

    if (choice === "1")
        renderTXT(`${formatPlayer(playerId)} raised to ${nextBid}.`);
    else
        renderTXT(`${formatPlayer(playerId)} passed.`);

    renderTXT("");

    await ask(input, "Press Enter to continue...");

    return true;
}