import { SUITS, RANKS, getCardsPoints } from "thousand-game";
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
    console.log("            THOUSAND");
    console.log("         Console Edition");
    console.log("================================");
    console.log("");
}

export function renderTXT(txt: string): void {
    console.log(txt);
}

export function renderERR(txt: string): void {
    console.error(`Error: ${txt}`);
}

export function renderMNU(title: string, options: readonly string[]): void {
    renderTXT(title);
    renderTXT("--------------------------------");

    for (const option of options)
        renderTXT(option);

    renderTXT("");
}

export function renderGameInfo(game: GameState): void {
    renderTXT("Game initialized.");
    renderTXT("--------------------------------");

    renderTXT(`Players: ${game.players.length}`);
    renderTXT(`Round: ${game.roundNumber}`);
    renderTXT(`Dealer ID: ${game.dealerId}`);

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

const RANK_LABELS = {
    [RANKS.ACE]: "A",
    [RANKS.TEN]: "10",
    [RANKS.KING]: "K",
    [RANKS.QUEEN]: "Q",
    [RANKS.JACK]: "J",
    [RANKS.NINE]: "9"
};

/**
 * Формирует текстовое обозначение карты.
 * Formats a card for display.
 */
export function formatCard(card: Card): string {
    return `${RANK_LABELS[card.rank]}${SUIT_LABELS[card.suit]}`;
}

/**
 * Формирует имя игрока по его идентификатору.
 * Formats a player name from the player ID.
 */
export function formatPlayer(playerId: number): string {
    return `Player ${playerId + 1}`;
}

/**
 * Отображает общую информацию о раздаче.
 * Displays public round information.
 */
export function renderRoundInfo(game: GameState): void {
    renderTXT(`ROUND ${game.roundNumber}`);
    renderTXT("--------------------------------");

    for (const player of game.players) {
        const dealer = player.id === game.dealerId ? " [Dealer]" : "";

        renderTXT(`${formatPlayer(player.id)}: ${player.totalPoints}${dealer}`);
    }

    renderTXT("");
}

export function renderHand(player: PlayerState): void {
    renderTXT(`${formatPlayer(player.id)} — YOUR HAND`);
    renderTXT("--------------------------------");

    const cards = player.hand.map(card => formatCard(card));

    renderTXT(cards.join("  "));
    renderTXT(`Card points: ${getCardsPoints(player.hand)}`);
    renderTXT("");
}

/**
 * Отображает результат снятия колоды.
 * Displays the deck cut result.
 */
export function renderCutResult(result: CutResult): void {
    renderTXT(`Revealed card: ${formatCard(result.revealedCard)}`);

    switch (result.outcome) {
        case 0:
            renderTXT("Successful cut.");
            break;

        case 1:
            renderTXT("The deck was shuffled. Cut again.");
            break;

        case 2:
            renderTXT("The dealer has changed.");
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
        throw new Error("Bidding is not initialized.");

    renderTXT("BIDDING");
    renderTXT("--------------------------------");

    renderTXT(`Current bid: ${bidding.currentBid}`);
    renderTXT(`Highest bidder: ${formatPlayer(bidding.highestBidderId)}`);

    if (game.currentPlayerId !== null)
        renderTXT(`Current player: ${formatPlayer(game.currentPlayerId)}`);

    const passedPlayers = bidding.passedPlayerIds.map(formatPlayer);

    renderTXT(`Passed: ${passedPlayers.join(", ") || "None"}`);
    renderTXT("");
}

/**
 * Отображает победителя торгов.
 */
export function renderBiddingWinner(game: GameState): void {
    const bidding = game.bidding;

    if (bidding === null)
        throw new Error("Bidding is not initialized.");

    renderTXT("BIDDING COMPLETED");
    renderTXT("--------------------------------");
    renderTXT(`Winner: ${formatPlayer(bidding.highestBidderId)}`);
    renderTXT(`Winning bid: ${bidding.currentBid}`);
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
    renderTXT("TALON");
    renderTXT("--------------------------------");

    if (cards.length === 0)
        renderTXT("Hidden.");
    else {
        renderTXT(cards.map(formatCard).join("  "));
        renderTXT(`Card points: ${getCardsPoints(cards)}`);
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
        throw new Error("Contract is not initialized.");

    renderTXT("CONTRACT");
    renderTXT("--------------------------------");
    renderTXT(`Contract player: ${formatPlayer(contract.playerId)}`);
    renderTXT(`Contract amount: ${contract.amount}`);
    renderTXT(`Resigned: ${contract.resigned ? "Yes" : "No"}`);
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
    return suit === null ? "None" : SUIT_LABELS[suit];
}

/**
 * Отображает текущий козырь и его владельца.
 * Displays the current trump suit and its owner.
 */
export function renderTrump(game: GameState): void {
    renderTXT(`Trump: ${formatSuit(game.trump.suit)}`);

    if (game.trump.playerId !== null)
        renderTXT(`Trump owner: ${formatPlayer(game.trump.playerId)}`);

    renderTXT("");
}

/**
 * Отображает текущую взятку.
 * Displays the current trick.
 */
export function renderCurrentTrick(game: GameState): void {
    const completedTricks = game.players.reduce((sum, player) => sum + player.tricksWon, 0);

    renderTXT(`TRICK ${completedTricks + 1}`);
    renderTXT("--------------------------------");

    if (game.currentTrick.length === 0)
        renderTXT("No cards played yet.");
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
    renderTXT("TRICK COMPLETED");
    renderTXT("--------------------------------");

    for (const play of result.cards)
        renderTXT(`${formatPlayer(play.playerId)}: ${formatCard(play.card)}`);

    renderTXT("");
    renderTXT(`Winner: ${formatPlayer(result.winnerId)}`);
    renderTXT(`Trick points: ${getCardsPoints(result.cards.map(play => play.card))}`);

    // (!) Two-player game:
    // > Reveal the remaining talon only after the final trick.
    if (result.remainingTalon.length > 0)
    {
        renderTXT("");
        renderTXT("REMAINING TALON");

        renderTalon(result.remainingTalon);
    }

    renderTXT(`Total awarded points: ${result.points}`);
    renderTXT("");
}
