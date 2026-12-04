import { messages } from "./i18n.ts";
import { SUITS, getCardsPoints } from "thousand-game";
import type { Card, Suit, GameState, PlayerState, CutResult, TrickResult } from "thousand-game";

// ##############
// CLI rendering operations.
// Операции отображения консольного клиента.
// ##############

export function clearScreen(): void {
    console.clear();
}

/**
 * Заголовок приложения.
 * App header display.
 */
export function renderHDR(): void {
    console.log("================================");
    console.log(messages.title);
    console.log(messages.edition);
    console.log("================================");
    console.log("");
}

export function renderTXT(txt: string): void {
    console.log(txt);
}

export function renderERR(txt: string): void {
    console.error(messages.error(txt));
}

export function renderMNU(title: string, options: readonly string[]): void {
    renderTXT(title);
    renderTXT("--------------------------------");

    for (const option of options)
        renderTXT(option);

    renderTXT("");
}

// ##############
// Game state render.
// ##############

const SUIT_LABELS = {
    [SUITS.HEARTS]: "♥",
    [SUITS.DIAMONDS]: "♦",
    [SUITS.CLUBS]: "♣",
    [SUITS.SPADES]: "♠"
};

/**
 * Формирует текстовое обозначение карты.
 * Formats a card for display.
 */
export function formatCard(card: Card): string {
    return `${messages.ranks[card.rank]}${SUIT_LABELS[card.suit]}`;
}

/**
 * Формирует имя игрока по его идентификатору.
 * Formats a player name from the player ID.
 */
export function formatPlayer(playerId: number): string {
    return messages.player(playerId + 1);
}

/**
 * Отображает общую информацию о раздаче.
 * Displays public round information.
 */
export function renderRoundInfo(game: GameState): void {
    renderTXT(messages.round(game.roundNumber));
    renderTXT("--------------------------------");

    for (const player of game.players) {
        const dealer = player.id === game.dealerId ? messages.dealerTag : "";

        renderTXT(`${formatPlayer(player.id)}: ${player.totalPoints}${dealer}`);
    }

    renderTXT("");
}

export function renderHand(player: PlayerState): void {
    renderTXT(messages.yourHand(formatPlayer(player.id)));
    renderTXT("--------------------------------");

    const cards = player.hand.map(card => formatCard(card));

    renderTXT(cards.join("  "));
    renderTXT(messages.cardPoints(getCardsPoints(player.hand)));
    renderTXT("");
}

/**
 * Отображает результат снятия колоды.
 * Displays the deck cut result.
 */
export function renderCutResult(result: CutResult): void {
    renderTXT(messages.revealed(formatCard(result.revealedCard)));

    switch (result.outcome) {
        case 0:
            renderTXT(messages.cutDone);
            break;

        case 1:
            renderTXT(messages.cutAgain);
            break;

        case 2:
            renderTXT(messages.dealerChanged);
            break;
    }

    renderTXT("");
}


// ##############
// Bidding render.
// Отображение торговли.
// ##############

/**
 * Отображает текущее состояние торгов.
 */
export function renderBiddingInfo(game: GameState): void {
    const bidding = game.bidding;

    if (bidding === null)
        throw new Error(messages.missingBidding);

    renderTXT(messages.bidding);
    renderTXT("--------------------------------");

    renderTXT(messages.currentBid(bidding.currentBid));
    renderTXT(messages.highestBidder(formatPlayer(bidding.highestBidderId)));

    if (game.currentPlayerId !== null)
        renderTXT(messages.currentPlayer(formatPlayer(game.currentPlayerId)));

    const passedPlayers = bidding.passedPlayerIds.map(formatPlayer);

    renderTXT(messages.passedPlayers(passedPlayers.join(", ") || messages.none));
    renderTXT("");
}

/**
 * Отображает победителя торгов.
 */
export function renderBiddingWinner(game: GameState): void {
    const bidding = game.bidding;

    if (bidding === null)
        throw new Error(messages.missingBidding);

    renderTXT(messages.biddingDone);
    renderTXT("--------------------------------");
    renderTXT(messages.winner(formatPlayer(bidding.highestBidderId)));
    renderTXT(messages.winningBid(bidding.currentBid));
    renderTXT("");
}


// ##############
// Talon and card exchange render.
// Отображение прикупа и обмена картами.
// ##############

/**
 * Отображает доступные карты прикупа.
 * Displays visible talon cards.
 */
export function renderTalon(cards: readonly Card[]): void {
    renderTXT(messages.talon);
    renderTXT("--------------------------------");

    if (cards.length === 0)
        renderTXT(messages.hidden);
    else {
        renderTXT(cards.map(formatCard).join("  "));
        renderTXT(messages.cardPoints(getCardsPoints(cards)));
    }

    renderTXT("");
}

/**
 * Отображает пронумерованный список карт.
 * Displays a numbered list of cards.
 */
export function renderCardChoices(cards: readonly Card[]): void {
    cards.forEach((card, index) => { renderTXT(`${index + 1}. ${formatCard(card)}`); });

    renderTXT("");
}

export function renderContract(game: GameState): void {
    const contract = game.contract;

    if (contract === null)
        throw new Error(messages.missingContract);

    renderTXT(messages.contract);
    renderTXT("--------------------------------");
    renderTXT(messages.contractPlayer(formatPlayer(contract.playerId)));
    renderTXT(messages.contractAmount(contract.amount));
    renderTXT(messages.resignedStatus(contract.resigned ? messages.yes : messages.no));
    renderTXT("");
}


// ##############
// Trick and marriage render.
// Отображение взяток и марьяжей.
// ##############

/**
 * Формирует текстовое обозначение масти.
 * Formats a suit for display.
 */
export function formatSuit(suit: Suit | null): string {
    return suit === null ? messages.none : SUIT_LABELS[suit];
}

/**
 * Отображает текущий козырь и его владельца.
 * Displays the current trump suit and its owner.
 */
export function renderTrump(game: GameState): void {
    renderTXT(messages.trump(formatSuit(game.trump.suit)));

    if (game.trump.playerId !== null)
        renderTXT(messages.trumpOwner(formatPlayer(game.trump.playerId)));

    renderTXT("");
}

/**
 * Отображает текущую взятку.
 * Displays the current trick.
 */
export function renderCurrentTrick(game: GameState): void {
    const completedTricks = game.players.reduce((sum, player) => sum + player.tricksWon, 0);

    renderTXT(messages.trick(completedTricks + 1));
    renderTXT("--------------------------------");

    if (game.currentTrick.length === 0)
        renderTXT(messages.emptyTrick);
    else
    {
        for (const play of game.currentTrick)
            renderTXT(`${formatPlayer(play.playerId)}: ${formatCard(play.card)}`);
    }

    renderTXT("");
}

/**
 * Отображает результат завершённой взятки.
 * Displays the completed trick result.
 */
export function renderTrickResult(result: TrickResult): void {
    renderTXT(messages.trickDone);
    renderTXT("--------------------------------");

    for (const play of result.cards)
        renderTXT(`${formatPlayer(play.playerId)}: ${formatCard(play.card)}`);

    renderTXT("");
    renderTXT(messages.winner(formatPlayer(result.winnerId)));
    renderTXT(messages.trickPoints(getCardsPoints(result.cards.map(play => play.card))));

    // (!) Two-player game:
    // > Reveal the remaining talon only after the final trick.
    if (result.remainingTalon.length > 0)
    {
        renderTXT("");
        renderTXT(messages.remainingTalon);

        renderTalon(result.remainingTalon);
    }

    renderTXT(messages.awarded(result.points));
    renderTXT("");
}
