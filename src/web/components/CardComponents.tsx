import type { CSSProperties, ReactElement } from "react";

import { getCardId } from "thousand-game";
import type { Card } from "thousand-game";

import { PlayingCard } from "../PlayingCard.tsx";
import type { CardStyle } from "../PlayingCard.tsx";

import { toCardFace } from "../game/card-adapter.ts";

import { useTranslation } from "../locale-context.ts";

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

export function DeckPile({ count, revealedCard, style }: { readonly count: number; readonly revealedCard: Card | null; readonly style: CardStyle; }): ReactElement | null {
    const { language, t } = useTranslation();

    if (count === 0 && revealedCard === null)
        return null;
    
    return (
        <section className="table-card-group" aria-label={t("cardCount", { label: t("deck"), count })}>
            <div className="deck-pile">{Array.from({ length: Math.min(count, 3) }, (_, index) => (<CardBack key={index} style={{ "--layer": index } as CSSProperties}/>))}</div>
            {revealedCard !== null && (
                <div className="revealed-card">
                    <PlayingCard {...toCardFace(revealedCard, language)} style={style}/>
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

export function TalonPile({ count, label, cards, style }: { readonly count: number; readonly label: string; readonly cards?: readonly Card[]; readonly style: CardStyle; }): ReactElement | null {
    const { language, t } = useTranslation();

    if (count === 0)
        return null;

    return (
        <section className="table-card-group" aria-label={t("cardCount", { label, count })} >
            <div className="talon-cards">{cards === undefined ? Array.from({ length: count }, (_, index) => (<CardBack key={index} />)): cards.map(card => (<PlayingCard key={getCardId(card)} {...toCardFace(card, language)} style={style}/>))}</div>
            <span className="card-group-label">{label}</span>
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

    readonly selectedCardId: number | null;
    readonly legalCardIds: ReadonlySet<number> | null;
    readonly canSelect: boolean;

    readonly onSelect: (card: Card) => void;
};

// ##############
// Player hand.
// Рука игрока.
// ##############

export function PlayerHand({ cards, style, selectedCardId, legalCardIds, canSelect, onSelect }: PlayerHandProps): ReactElement {
    const { language, t } = useTranslation();
    return (
        <section className="player-hand" aria-label={t("yourHand")} style={{ "--card-count": Math.max(7, cards.length) } as CSSProperties}>
            {cards.map(card => {
                const cardId = getCardId(card);
                const face = toCardFace(card, language);
                const isLegal = legalCardIds === null || legalCardIds.has(cardId);

                return (
                    <button type="button" className="hand-slot" key={cardId} aria-label={`${face.rank} · ${face.suit.name}`} aria-pressed={selectedCardId === cardId} data-legal={isLegal} disabled={!canSelect || !isLegal} onClick={() => onSelect(card)}>
                        <PlayingCard {...face} style={style} compact/>
                    </button>
                );
            })}
        </section>
    );
}