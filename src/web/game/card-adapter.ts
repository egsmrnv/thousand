import { SUITS, RANKS } from "thousand-game";
import type { Card, Suit, Rank } from "thousand-game";

import { suits } from "../PlayingCard.tsx";
import type { CardFace, VisualSuit } from "../PlayingCard.tsx";

// ##############
// Card presentation adapter.
// Адаптер визуального представления карт.
// ##############

const VISUAL_SUITS: Record<Suit, VisualSuit> = {
    [SUITS.HEARTS]: suits.heart,
    [SUITS.DIAMONDS]: suits.diamonds,
    [SUITS.CLUBS]: suits.clubs,
    [SUITS.SPADES]: suits.spade
};

const VISUAL_RANKS: Record<Rank, string> = {
    [RANKS.ACE]: "A",
    [RANKS.TEN]: "10",
    [RANKS.KING]: "K",
    [RANKS.QUEEN]: "Q",
    [RANKS.JACK]: "J",
    [RANKS.NINE]: "9"
};

/**
 * Converts an engine card into its visual representation.
 * Преобразует карту движка в её визуальное представление.
 */
export function toCardFace(card: Card): CardFace {
    return {
        rank: VISUAL_RANKS[card.rank],
        suit: VISUAL_SUITS[card.suit]
    };
}