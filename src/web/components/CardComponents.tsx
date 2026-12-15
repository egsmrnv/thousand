import { useState } from "react";
import type { CSSProperties, KeyboardEvent, ReactElement, ReactNode } from "react";

import { RANKS, findMarriages, getCardId } from "thousand-game";
import type { Card } from "thousand-game";

import { Icon, PlayingCard } from "../PlayingCard.tsx";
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
// Marriage badge.
// Плашка марьяжа.
// ##############

export function MarriageBadge({ label }: { readonly label: string }): ReactElement {
    return (<span className="hand-marriage"><Icon name="gameMarriage"/><span>{label}</span></span>);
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

export function DeckPile({ count }: { readonly count: number; }): ReactElement | null {
    const { t } = useTranslation();

    if (count === 0)
        return null;
    
    return (
        <section className="table-card-group" aria-label={t("cardCount", { label: t("deck"), count })}>
            <div className="deck-pile">{Array.from({ length: Math.min(count, 3) }, (_, index) => (<CardBack key={index} style={{ "--layer": index } as CSSProperties}/>))}</div>
            <span className="card-group-label">{t("deck")} · {count}</span>
        </section>
    );
}

// ##############
// Talon pile.
// Прикуп.
// ##############

export function TalonPile({ count, label, cards, style, compact, index, selected = false, remaining = false }: { readonly count: number; readonly label: string; readonly cards?: readonly Card[]; readonly style: CardStyle; readonly compact: boolean; readonly index?: number; readonly selected?: boolean; readonly remaining?: boolean; }): ReactElement | null {
    const { language, t } = useTranslation();

    if (count === 0)
        return null;

    return (
        <section className="table-card-group" aria-label={t("cardCount", { label, count })} data-talon-index={index} data-selected-talon={selected || undefined} data-remaining-talon={remaining ? cards?.map(getCardId).join(" ") : undefined}>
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

    readonly actionCardId: number | null;
    readonly legalCardIds: ReadonlySet<number> | null;
    readonly canPlay: boolean;
    readonly canDeclareSelected: boolean;
    readonly assignedRecipients: ReadonlyMap<number, Pick<TablePlayer, "name" | "symbol">>;
    readonly talonCardIds?: ReadonlySet<number>;
    readonly onSelect: (card: Card, keepSelected?: boolean) => void;
    readonly onSelectAssigned?: (card: Card, keepSelected?: boolean) => void;
    readonly onConfirm: (declareMarriage: boolean) => void;
    readonly onTransfer?: () => void;
    readonly children?: ReactNode;
};

// ##############
// Player hand.
// Рука игрока.
// ##############

export function PlayerHand({ cards, style, compact, highlightMarriages, actionCardId, legalCardIds, canPlay, canDeclareSelected, assignedRecipients, talonCardIds, onSelect, onSelectAssigned, onConfirm, onTransfer, children }: PlayerHandProps): ReactElement | null {
    const { language, t } = useTranslation();
    const { preferences: { accessibility } } = usePreferences();
    const [focusedCardId, setFocusedCardId] = useState<number | null>(null);
    const selectedIndex = cards.findIndex(card => getCardId(card) === actionCardId);
    const isExchanging = onTransfer !== undefined;
    const interactiveCards = cards.filter(card => isInteractive(getCardId(card)));
    const focusedCard = interactiveCards.find(card => getCardId(card) === focusedCardId) ?? interactiveCards.find(card => !assignedRecipients.has(getCardId(card)));
    const tabCardId = focusedCard === undefined ? null : getCardId(focusedCard);

    if (cards.length === 0)
        return null;

    // An assigned card no longer contributes to the projected hand.
    // Назначенная карта больше не участвует в марьяжах будущей руки.
    const marriageSuits = highlightMarriages ? findMarriages(cards.filter(card => !assignedRecipients.has(getCardId(card)))) : [];

    function isInteractive(cardId: number): boolean {
        return isExchanging || (canPlay && (legalCardIds?.has(cardId) ?? true));
    }

    function activateCard(card: Card, keepSelected: boolean = false): void {
        if (assignedRecipients.has(getCardId(card)))
            onSelectAssigned?.(card, keepSelected);
        else
            onSelect(card, keepSelected);
    }

    function handleCardKey(event: KeyboardEvent<HTMLButtonElement>, card: Card): void {
        const horizontal = event.key === "ArrowLeft" || event.key === "ArrowRight";
        if (event.altKey || event.ctrlKey || event.metaKey || (event.shiftKey && !horizontal) || event.nativeEvent.isComposing)
            return;

        const cardId = getCardId(card);
        if (horizontal)
        {
            event.preventDefault();

            const selector = event.shiftKey ? ".hand-slot:not(:disabled, [data-assigned='true'])" : ".hand-slot:not(:disabled)";
            const buttons = Array.from(event.currentTarget.parentElement?.querySelectorAll<HTMLButtonElement>(selector) ?? []);
            if (event.shiftKey)
            {
                const edge = event.key === "ArrowLeft" ? buttons[0] : buttons.at(-1);
                edge?.focus();
                if (edge !== undefined && actionCardId !== null)
                {
                    const edgeCard = cards.find(card => String(getCardId(card)) === edge.dataset.cardId);
                    if (edgeCard !== undefined)
                        onSelect(edgeCard, true);
                }
                return;
            }

            const index = buttons.indexOf(event.currentTarget);
            const offset = event.key === "ArrowLeft" ? -1 : 1;
            buttons[(index + offset + buttons.length) % buttons.length]?.focus();
        }
        else if (event.key === "ArrowUp")
        {
            event.preventDefault();

            if (!event.repeat)
                activateCard(card, true);
        }
        else if (event.key === "Enter" && cardId === actionCardId && !assignedRecipients.has(cardId))
        {
            event.preventDefault();

            if (!event.repeat) {
                if (onTransfer !== undefined) onTransfer();
                else if (canPlay) onConfirm(canDeclareSelected);
            }
        }
    }

    function handleHandKey(event: KeyboardEvent<HTMLElement>): void {
        if (!canDeclareSelected || !accessibility.enableLetterShortcuts || event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || event.nativeEvent.isComposing)
            return;

        const key = event.key.toLowerCase();
        if (event.code !== "KeyP" && key !== "p" && key !== "з")
            return;

        event.preventDefault();
        if (!event.repeat)
            onConfirm(false);
    }

    return (
        <section className="hand-zone" aria-label={t("yourHand")} data-playing={canPlay} data-exchanging={isExchanging} onKeyDown={handleHandKey}>
            <div className="hand-rail" style={{ "--card-count": cards.length, "--selected-index": Math.max(0, selectedIndex) } as CSSProperties}>
                <div className="player-hand">
                    {cards.map(card => {
                        const cardId = getCardId(card);
                        const face = toCardFace(card, language);
                        const isLegal = legalCardIds === null || legalCardIds.has(cardId);
                        const recipient = assignedRecipients.get(cardId);
                        const isTalon = talonCardIds?.has(cardId) ?? false;
                        const isMarriage = recipient === undefined && (card.rank === RANKS.KING || card.rank === RANKS.QUEEN) && marriageSuits.includes(card.suit);
                        const description = recipient !== undefined ? t("exchangeCardAssigned", { name: recipient.name }) : [isTalon ? t("talon") : "", isMarriage ? t("marriageCardHint") : ""].filter(Boolean).join(" ");

                        return (
                            <button type="button" className="hand-slot" key={cardId} aria-label={`${face.rank} · ${face.suit.name}`} aria-description={description || undefined} aria-pressed={actionCardId === cardId} data-card-id={cardId} data-assigned={recipient !== undefined || undefined} data-talon={isTalon || undefined} data-marriage={isMarriage || undefined} data-legal={isLegal} disabled={!isInteractive(cardId)} tabIndex={cardId === tabCardId ? 0 : -1} onFocus={() => setFocusedCardId(cardId)} onKeyDown={event => handleCardKey(event, card)} onClick={() => activateCard(card)}>
                                <PlayingCard {...face} style={style} compact={compact}/>
                                {recipient !== undefined ? (<span className="hand-assignment" aria-hidden="true">{recipient.symbol} {recipient.name}</span>) : (isTalon || isMarriage) && (
                                    <span className="hand-card-indicators" aria-hidden="true">
                                        {isMarriage && (<MarriageBadge label={t("marriage")}/>)}
                                        {isTalon && (<span className="hand-talon"><Icon name="gameDealer"/><span>{t("talon")}</span></span>)}
                                    </span>
                                )}
                            </button>
                        );
                    })}
                </div>
                <div className="hand-action-row">{children}</div>
            </div>
        </section>
    );
}
