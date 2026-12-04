import { getBotSession } from "./bot-session.ts";
import { acknowledgeBot, handleBotTurn } from "./bot-turn.ts";
import { messages } from "./i18n.ts";
import { GAME_PHASES, BID_STEP, getActivePlayers, getMaxBid, canRaiseBid, canPassBid, raiseBid, passBid, challengeBid } from "thousand-game";
import { passTerminal } from "./hotseat.ts";
import { ask, askChoice } from "./input.ts";
import { clearScreen, renderHDR, renderTXT, renderMNU, renderRoundInfo, renderHand, renderBiddingInfo, formatPlayer } from "./render.ts";

import type { GameState } from "thousand-game";
import type { CLIInput } from "./input.ts";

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
async function handleChallengeWindow(input: CLIInput, game: GameState): Promise<boolean> {
    const bidding = game.bidding;

    if (bidding === null)
        throw new Error(messages.missingBidding);

    // (!) Challenge is available only in an open window.
    if (!bidding.challengeOpen)
        return true;

    const bidderId = bidding.highestBidderId;

    // (!) Passed players can challenge a bid too.
    // > Only the bidder and inactive dealer are excluded.
    const challengers = getActivePlayers(game).filter(player => player.id !== bidderId);

    const session = getBotSession(game);

    for (const challenger of challengers) {
        let confirmed: boolean;
        const isBot = session !== undefined && session.getBotId(challenger.id) !== undefined;

        if (session !== undefined && isBot)
        {
            const decision = session.decide(challenger.id, "challenge");
            if (decision.kind === "skip")
                continue;
            if (decision.kind !== "challengeBid")
                throw new Error("Unexpected challenge decision.");
            const result = session.apply(challenger.id, decision);
            if (result.kind !== "challenge")
                throw new Error("Missing challenge result.");
            confirmed = result.confirmed;
        }
        else
        {
            clearScreen();
            renderHDR();
            renderRoundInfo(game);
            renderBiddingInfo(game);

            renderTXT(messages.challengeOpportunity(formatPlayer(challenger.id, game)));
            if (session !== undefined)
                renderHand(challenger, game);
            renderTXT("");

            renderMNU(messages.challenge, [
                messages.challengeOption(bidding.currentBid),
                messages.skipChallenge,
                messages.quitGame
            ]);

            const choice = await askChoice(input, messages.selectOption, ["1", "2", "0"]);

            if (choice === "0")
                return false;

            // > Another opponent may still challenge.
            if (choice === "2")
                continue;

            // (!) The engine checks the bidder's actual hand.
            confirmed = challengeBid(game, challenger.id);
            if (confirmed) session?.resetMemory();
        }

        clearScreen();
        renderHDR();

        renderTXT(session === undefined
            ? messages.challenged(formatPlayer(challenger.id, game), bidderId + 1)
            : messages.challengedNamed(formatPlayer(challenger.id, game), formatPlayer(bidderId, game)));
        renderTXT("");

        if (confirmed) {
            renderTXT(messages.confirmedBluff);
            renderTXT(messages.penalized(formatPlayer(bidderId, game)));
            renderTXT(messages.cancelled);
            renderTXT(messages.dealerChanged);
        }
        else {
            renderTXT(messages.justified);
            renderTXT(messages.biddingContinues);
        }

        renderTXT("");
        renderRoundInfo(game);

        if (isBot)
            return acknowledgeBot(input);
        await ask(input, messages.continuePrompt);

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
export async function handleBidding(input: CLIInput, game: GameState): Promise<boolean> {
    // (!) Challenges must be processed before the next bid or pass.
    if (!await handleChallengeWindow(input, game))
        return false;

    // (!) A confirmed bluff returns the game to CUTTING.
    if (game.phase !== GAME_PHASES.BIDDING)
        return true;

    const bidding = game.bidding;
    const playerId = game.currentPlayerId;

    if (bidding === null || playerId === null)
        throw new Error(messages.missingBidding);

    const player = getActivePlayers(game).find(player => player.id === playerId);

    if (player === undefined)
        throw new Error(messages.missingBidder);

    const session = getBotSession(game);
    if (session !== undefined && session.getBotId(playerId) !== undefined)
        return handleBotTurn(input, game, session, playerId);

    // (!) Hot Seat mode.
    await passTerminal(input, game, playerId, renderBiddingInfo);

    // (!) Private bidding information.
    clearScreen();
    renderHDR();
    renderRoundInfo(game);
    renderBiddingInfo(game);
    renderHand(player, game);

    const nextBid = bidding.currentBid + BID_STEP;
    const maxBid = getMaxBid(player.hand, game.rules);

    renderTXT(messages.maxBid(maxBid));
    renderTXT("");

    const options: string[] = [];
    const choices: string[] = [];

    // (!) All bidding actions must be validated by the engine.
    if (canRaiseBid(game, playerId, nextBid)) {
        const bluff = nextBid > maxBid ? messages.bluff : "";

        options.push(messages.raise(nextBid, bluff));
        choices.push("1");
    }

    if (canPassBid(game, playerId)) {
        options.push(messages.pass);
        choices.push("2");
    }

    options.push(messages.quitGame);
    choices.push("0");

    renderMNU(messages.yourBid, options);

    const choice = await askChoice(input, messages.selectOption, choices);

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
        renderTXT(messages.raised(formatPlayer(playerId, game), nextBid));
    else
        renderTXT(messages.passed(formatPlayer(playerId, game)));

    renderTXT("");

    await ask(input, messages.continuePrompt);

    return true;
}
