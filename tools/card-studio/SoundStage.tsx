import { useLayoutEffect, useRef } from "react";
import type { CSSProperties, ReactElement } from "react";
import { RANKS, SUITS } from "thousand-game";
import type { Card } from "thousand-game";

import { Icon, PlayingCard } from "../../src/web/PlayingCard.tsx";
import type { CardStyle } from "../../src/web/PlayingCard.tsx";
import { captureDealSource, showDealing } from "../../src/web/animations/dealing-motion.ts";
import { showDeckEffects } from "../../src/web/animations/deck-motion.ts";
import type { InterfaceSound } from "../../src/web/audio/game-sounds.ts";
import { CardBack } from "../../src/web/components/CardComponents.tsx";
import { toCardFace } from "../../src/web/game/card-adapter.ts";
import { translate } from "../../src/web/i18n.ts";
import type { Language } from "../../src/web/i18n.ts";
import { CARD_COLLECTION_UNITS, CARD_EXCHANGE_UNITS, CARD_PLAY_UNITS, CARD_REVIEW_UNITS, TALON_REVIEW_UNITS, TALON_TRANSFER_INTERVAL_UNITS, TALON_TRANSFER_UNITS, getAnimationDuration, getTrickAnimationUnits } from "../../src/web/timing.ts";
import type { BotSpeed } from "../../src/web/timing.ts";
import type { Demo } from "./sound-demos.ts";

const hand: readonly Card[] = [
    { rank: RANKS.NINE, suit: SUITS.SPADES }, { rank: RANKS.JACK, suit: SUITS.DIAMONDS },
    { rank: RANKS.QUEEN, suit: SUITS.HEARTS }, { rank: RANKS.KING, suit: SUITS.HEARTS },
    { rank: RANKS.TEN, suit: SUITS.SPADES }, { rank: RANKS.ACE, suit: SUITS.CLUBS },
    { rank: RANKS.ACE, suit: SUITS.DIAMONDS }, { rank: RANKS.KING, suit: SUITS.CLUBS },
    { rank: RANKS.TEN, suit: SUITS.HEARTS }, { rank: RANKS.JACK, suit: SUITS.SPADES }
];

type SoundStageProps = {
    readonly demo: Demo;
    readonly style: CardStyle;
    readonly language: Language;
    readonly speed: BotSpeed;
    readonly animate: boolean;
    readonly title: string;
    readonly onTick: (name: InterfaceSound, index: number) => void;
    readonly activeCard: number;
};

export function SoundStage({ demo, style, language, speed, animate, title, onTick, activeCard }: SoundStageProps): ReactElement {
    const table = useRef<HTMLDivElement>(null);
    const layer = useRef<HTMLDivElement>(null);
    const { id, events } = demo;
    const cut = events.find(event => event.kind === "deckCut");
    const shuffle = events.find(event => event.kind === "deckShuffled");
    const deal = events.find(event => event.kind === "cardsDealt");
    const play = events.find(event => event.kind === "cardPlayed");
    const marriage = events.find(event => event.kind === "marriageDeclared");
    const trick = events.find(event => event.kind === "trickCompleted");
    const remaining = events.find(event => event.kind === "remainingTalonRevealed");

    useLayoutEffect(() => {
        if (!animate || !table.current || !layer.current)
            return;

        const pile = table.current.querySelector(".deck-pile");
        if (pile && (cut || shuffle))
            return showDeckEffects(layer.current, pile, cut && { event: cut, key: id }, shuffle && { event: shuffle, key: id }, speed, () => {});

        if (deal) {
            const source = captureDealSource(table.current);
            if (source)
                return showDealing(layer.current, table.current, deal, id, source, 0, speed, () => {}) ?? undefined;
        }
    }, [animate, cut, shuffle, deal, id, speed]);

    const ms = (units: number) => `${getAnimationDuration(units, speed)}ms`;
    const timing = {
        "--play": ms(CARD_PLAY_UNITS), "--review": ms(CARD_REVIEW_UNITS), "--collect": ms(CARD_COLLECTION_UNITS),
        "--reveal": ms(getTrickAnimationUnits(false)), "--exchange": ms(CARD_EXCHANGE_UNITS), "--take": ms(TALON_TRANSFER_UNITS)
    } as CSSProperties;
    const face = (card: Card) => <PlayingCard {...toCardFace(card, language)} style={style}/>;
    const backs = (count: number) => Array.from({ length: count }, (_, index) => <CardBack key={index} style={{ "--layer": index } as CSSProperties}/>);
    const cards = marriage?.marriage.kind === "ace" ? Object.values(SUITS).map(suit => ({ rank: RANKS.ACE, suit })) : marriage ? [hand[2], hand[3]] : play ? [play.card] : [];

    return <div className="table sound-stage" ref={table} style={timing} data-moving={animate} data-scene={id}>
        <div className="stage-title" aria-live="polite">{title}</div>
        {(shuffle || cut || deal) && <div className="cut-display" aria-hidden="true">
            <div className="deck-pile">{backs(4)}</div>
            {cut && <div className="revealed-card">{face(cut.revealedCard)}</div>}
        </div>}
        {deal && <div aria-hidden="true">
            {deal.recipients.map(({ playerId, count }) => playerId === 0
                ? <div className="player-hand" key={playerId}>{hand.slice(0, count).map((card, index) => <div key={index} className="hand-slot">{face(card)}</div>)}</div>
                : <div key={playerId} className="player-seat" data-player-id={playerId}><div className="hidden-hand">{backs(count)}</div></div>)}
            <div className="stage-talons">{deal.talonCounts.map((count, index) => count > 0 && <div key={index} data-talon-index={index}><div className="talon-cards">{backs(count)}</div></div>)}</div>
        </div>}
        {id === "talon" && <div className="stage-row take-cards" aria-hidden="true">
            {hand.slice(1, 4).map((card, index) => <div key={index} style={{ animationDelay: ms(TALON_REVIEW_UNITS + index * TALON_TRANSFER_INTERVAL_UNITS) }}>{face(card)}</div>)}
        </div>}
        {id === "exchange" && <div className="stage-row give-cards" aria-hidden="true"><div>{face(hand[0])}</div><div>{face(hand[1])}</div></div>}
        {play && !trick && <div className="stage-row played" data-side={play.playerId} aria-hidden="true">
            {cards.map((card, index) => <div key={index} className={card.rank === play.card.rank && card.suit === play.card.suit ? "lead" : "partner"}>{face(card)}</div>)}
            {marriage && <strong>+{marriage.marriage.points} {marriage.marriage.kind === "suit" && <Icon name="heart" style={style}/>}</strong>}
        </div>}
        {trick && <div className="stage-row taken" aria-hidden="true">{trick.cards.map(({ card, playerId }) => <div key={playerId}>{face(card)}</div>)}</div>}
        {remaining && <div className="stage-row remainder" aria-hidden="true">{remaining.cards.map((card, index) => <div key={index}>{face(card)}</div>)}</div>}
        {trick && <strong className="stage-points" style={{ animationDelay: `${demo.duration}ms` }}>{translate(language, "trickPoints", { points: trick.points + (remaining?.points ?? 0) })}</strong>}
        {events[0]?.kind === "roundScored" && <div className="stage-result">
            <div className="stage-row">{hand.slice(2, 5).map((card, index) => <div key={index}>{face(card)}</div>)}</div>
            <strong>{translate(language, events[0].winnerId === null ? events[0].contractDone ? "contractDone" : "contractFailed" : "gameOver")}</strong>
        </div>}
        {id === "hover-base" && <button className="stage-button" onPointerEnter={event => { if (event.pointerType !== "touch") onTick("hover-base", 0); }} onClick={() => onTick("hover", 0)}>{translate(language, "playCard")}</button>}
        {(id === "hover-card" || id === "hover") && <div className="stage-row test-hand">
            {hand.slice(0, 6).map((card, index) => <button key={index} aria-pressed={id === "hover" && activeCard === index} data-lift={activeCard === index} onPointerEnter={event => { if (event.pointerType !== "touch" && !event.buttons) onTick("hover-card", index); }} onFocus={event => { if (event.target.matches(":focus-visible")) onTick("hover-card", index); }} onClick={() => onTick("hover", index)}>{face(card)}</button>)}
        </div>}
        <div className="stage-effects" ref={layer} aria-hidden="true"/>
    </div>;
}
