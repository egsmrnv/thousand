import { useState } from "react";
import type { CSSProperties, KeyboardEvent, ReactElement, ReactNode } from "react";

import { RANKS, findMarriages, getCardId } from "thousand-game";
import type { Card } from "thousand-game";

import { PlayingCard } from "../PlayingCard.tsx";
import type { CardStyle } from "../PlayingCard.tsx";

import { toCardFace } from "../game/card-adapter.ts";
import type { TablePlayer } from "../game/table-model.ts";

import { useTranslation } from "../locale-context.ts";
import { usePreferences } from "../preferences/context.ts";

// ##############
// Card back.
// Рубашка карты.
// ##############

export function CardBack({ style }: { readonly style?: CSSProperties; }): ReactElement {
    return (<span className="card-back" style={style} aria-hidden="true" />);
}

// ##############
// Hidden hand.
// Закрытая рука.
// ##############

export function HiddenHand({ count }: { readonly count: number; }): ReactElement {
    const { t } = useTranslation();
    return (<div className="hidden-hand" role="img" aria-label={t("hiddenCards", { count })}>{Array.from({ length: count }, (_, index) => (<CardBack key={index} style={{ "--offset": index - (count - 1) / 2 } as CSSProperties}/>))}</div>);
}

// ##############
// Deck pile.
// Колода.
// ##############

export function DeckPile({ count, revealedCard, style, compact }: { readonly count: number; readonly revealedCard: Card | null; readonly style: CardStyle; readonly compact: boolean; }): ReactElement | null {
    const { language, t } = useTranslation();

    if (count === 0 && revealedCard === null)
        return null;
    
    return (
        <section className="table-card-group" aria-label={t("cardCount", { label: t("deck"), count })}>
            <div className="deck-pile">{Array.from({ length: Math.min(count, 3) }, (_, index) => (<CardBack key={index} style={{ "--layer": index } as CSSProperties}/>))}</div>
            {revealedCard !== null && (
                <div className="revealed-card">
                    <PlayingCard {...toCardFace(revealedCard, language)} style={style} compact={compact}/>
                </div>
            )}
            <span className="card-group-label">{t("deck")} · {count}</span>
        </section>
    );
}

// ##############
// Talon pile.
// Прикуп.
// ##############

export function TalonPile({ count, label, cards, style, compact }: { readonly count: number; readonly label: string; readonly cards?: readonly Card[]; readonly style: CardStyle; readonly compact: boolean; }): ReactElement | null {
    const { language, t } = useTranslation();

    if (count === 0)
        return null;

    return (
        <section className="table-card-group" aria-label={t("cardCount", { label, count })} >
            <div className="talon-cards">{cards === undefined ? Array.from({ length: count }, (_, index) => (<CardBack key={index} />)): cards.map(card => (<PlayingCard key={getCardId(card)} {...toCardFace(card, language)} style={style} compact={compact}/>))}</div>
            <span className="card-group-label">{label} · {count}</span>
        </section>
    );
}

// ##############
// Player hand properties.
// Свойства руки игрока.
// ##############

type PlayerHandProps = {
    readonly cards: readonly Card[];
    readonly style: CardStyle;
    readonly compact: boolean;
    readonly highlightMarriages: boolean;

    readonly selectedCardId: number | null;
    readonly legalCardIds: ReadonlySet<number> | null;
    readonly canPlay: boolean;
    readonly assignedRecipients: ReadonlyMap<number, Pick<TablePlayer, "name" | "symbol">>;
    readonly onSelect: (card: Card, keepSelected?: boolean) => void;
    readonly onConfirm: (declareMarriage: boolean) => void;
    readonly onTransfer?: () => void;
    readonly children?: ReactNode;
};

// ##############
// Player hand.
// Рука игрока.
// ##############

export function PlayerHand({ cards, style, compact, highlightMarriages, selectedCardId, legalCardIds, canPlay, assignedRecipients, onSelect, onConfirm, onTransfer, children }: PlayerHandProps): ReactElement | null {
    const { language, t } = useTranslation();
    const { preferences: { accessibility } } = usePreferences();
    const [focusedCardId, setFocusedCardId] = useState<number | null>(null);
    const selectedIndex = cards.findIndex(card => getCardId(card) === selectedCardId);
    const isExchanging = onTransfer !== undefined;
    const selectableCards = canPlay || isExchanging ? cards.filter(card => isSelectable(getCardId(card))) : [];
    const focusedCard = selectableCards.find(card => getCardId(card) === focusedCardId) ?? selectableCards[0];
    const tabCardId = focusedCard === undefined ? null : getCardId(focusedCard);

    if (cards.length === 0)
        return null;

    const marriageSuits = highlightMarriages ? findMarriages(cards) : [];

    function isSelectable(cardId: number): boolean {
        return isExchanging ? !assignedRecipients.has(cardId) : canPlay && (legalCardIds?.has(cardId) ?? true);
    }

    function handleCardKey(event: KeyboardEvent<HTMLButtonElement>, card: Card): void {
        if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || event.nativeEvent.isComposing)
            return;

        if (event.key === "ArrowLeft" || event.key === "ArrowRight")
        {
            event.preventDefault();

            const buttons = Array.from(event.currentTarget.parentElement?.querySelectorAll<HTMLButtonElement>("button.hand-slot:not(:disabled)") ?? []);
            const index = buttons.indexOf(event.currentTarget);
            const offset = event.key === "ArrowLeft" ? -1 : 1;
            buttons[(index + offset + buttons.length) % buttons.length]?.focus();
        }
        else if (event.key === "ArrowUp")
        {
            event.preventDefault();

            if (!event.repeat)
                onSelect(card, true);
        }
        else if (event.key === "Enter" && getCardId(card) === selectedCardId)
        {
            event.preventDefault();

            if (!event.repeat) {
                if (onTransfer !== undefined) onTransfer();
                else if (canPlay) onConfirm(false);
            }
        }
        else if (accessibility.enableLetterShortcuts && (event.code === "KeyM" || event.key.toLowerCase() === "m") && canPlay && selectedCardId !== null)
        {
            event.preventDefault();

            if (!event.repeat)
                onConfirm(true);
        }
    }

    return (
        <section className="hand-zone" aria-label={t("yourHand")} data-playing={canPlay} data-exchanging={isExchanging}>
            <div className="hand-rail" style={{ "--card-count": cards.length, "--selected-index": Math.max(0, selectedIndex) } as CSSProperties}>
                <div className="player-hand">
                    {cards.map(card => {
                        const cardId = getCardId(card);
                        const face = toCardFace(card, language);
                        const isLegal = legalCardIds === null || legalCardIds.has(cardId);
                        const recipient = assignedRecipients.get(cardId);
                        const isMarriage = (card.rank === RANKS.KING || card.rank === RANKS.QUEEN) && marriageSuits.includes(card.suit);

                        return (
                            <button type="button" className="hand-slot" key={cardId} aria-label={`${face.rank} · ${face.suit.name}`} aria-description={recipient !== undefined ? t("exchangeCardAssigned", { name: recipient.name }) : isMarriage ? t("marriageCardHint") : undefined} aria-pressed={recipient === undefined && selectedCardId === cardId} data-card-id={cardId} data-assigned={recipient !== undefined || undefined} data-marriage={isMarriage || undefined} data-legal={isLegal} disabled={!isSelectable(cardId)} tabIndex={cardId === tabCardId ? 0 : -1} onFocus={() => setFocusedCardId(cardId)} onKeyDown={event => handleCardKey(event, card)} onClick={() => onSelect(card)}>
                                <PlayingCard {...face} style={style} compact={compact}/>
                                {recipient !== undefined && (<span className="hand-assignment" aria-hidden="true">{recipient.symbol} {recipient.name}</span>)}
                            </button>
                        );
                    })}
                </div>
                <div className="hand-action-row">{children}</div>
            </div>
        </section>
    );
}
