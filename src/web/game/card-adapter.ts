import { SUITS, RANKS } from "thousand-game";
import type { Card, Suit, Rank } from "thousand-game";

import { suits } from "../PlayingCard.tsx";
import type { CardFace, VisualSuit } from "../PlayingCard.tsx";

import { DEFAULT_LANGUAGE, translate } from "../i18n.ts";
import type { Language, MessageKey } from "../i18n.ts";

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

const SUIT_KEYS: Record<Suit, MessageKey> = {
    [SUITS.HEARTS]: "hearts",
    [SUITS.DIAMONDS]: "diamonds",
    [SUITS.CLUBS]: "clubs",
    [SUITS.SPADES]: "spades"
};

const VISUAL_RANKS: Record<Rank, string> = {
    [RANKS.ACE]: "A",
    [RANKS.TEN]: "10",
    [RANKS.KING]: "K",
    [RANKS.QUEEN]: "Q",
    [RANKS.JACK]: "J",
    [RANKS.NINE]: "9"
};

export function toVisualSuit(suit: Suit, language: Language = DEFAULT_LANGUAGE): VisualSuit {
    return { ...VISUAL_SUITS[suit], name: translate(language, SUIT_KEYS[suit]) };
}

/**
 * Converts an engine card into its localized visual representation.
 * Преобразует карту движка в локализованное визуальное представление.
 */
export function toCardFace(card: Card, language: Language = DEFAULT_LANGUAGE): CardFace {
    return {
        rank: VISUAL_RANKS[card.rank],
        suit: toVisualSuit(card.suit, language)
    };
}