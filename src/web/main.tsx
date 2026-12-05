import { useRef, useState } from "react";
import type { CSSProperties, ReactElement } from "react";
import { createRoot } from "react-dom/client";
import { PlayingCard, suits } from "./PlayingCard.tsx";
import type { CardFace } from "./PlayingCard.tsx";
import { DesignSettings, readDesign, storeDesign } from "./DesignSettings.tsx";
import "./table.css";

// Static layout sample while the browser client is under construction.
// Образец раскладки для вёрстки браузерного клиента.
const hand: CardFace[] = [
    { rank: "9", suit: suits.spade }, { rank: "J", suit: suits.spade },
    { rank: "Q", suit: suits.heart }, { rank: "K", suit: suits.heart },
    { rank: "10", suit: suits.clubs }, { rank: "K", suit: suits.diamonds },
    { rank: "A", suit: suits.diamonds }
];

function HiddenHand({ seat }: { seat: "left" | "right" }): ReactElement {
    return <div className={`hidden-hand ${seat}`} role="img" aria-label="Закрытая рука соперника, семь карт">
        {hand.map((_, i) => <span key={i} aria-hidden="true" className="card-back"
            style={{ "--offset": i - 3 } as CSSProperties} />)}
    </div>;
}

function GameTable(): ReactElement {
    const [design, setDesign] = useState(readDesign);
    const [cards, setCards] = useState(hand);
    const [center, setCenter] = useState<CardFace>({ rank: "A", suit: suits.heart });
    const [pending, setPending] = useState<CardFace | null>(null);
    const pointerType = useRef("");

    function chooseCard(card: CardFace, touch: boolean): void {
        if (touch && pending !== card) {
            setPending(card);
            return;
        }
        setCenter(card);
        setCards(current => current.filter(item => item !== card));
        setPending(null);
    }

    return <main className="game-table" data-table-theme={design.theme} data-felt={design.felt}
        aria-label="Игровой стол" onPointerDown={event => {
            if (event.target instanceof Element && !event.target.closest(".hand-slot")) setPending(null);
        }}>
        <div className="layout" data-theme={design.deck === "auto" ? design.theme : design.deck}>
            <HiddenHand seat="left" />
            <HiddenHand seat="right" />
            <section className="center-stack" aria-label="Колода в центре">
                <span className="card-back" aria-hidden="true" />
                <span className="card-back" aria-hidden="true" />
                <PlayingCard {...center} style={design.style} />
            </section>
            <section className="player-hand" aria-label="Ваша рука">
                {cards.map(card => <button type="button" className="hand-slot" key={`${card.rank}-${card.suit.name}`}
                    aria-label={`${card.rank} · ${card.suit.name}`} aria-pressed={pending === card}
                    onPointerDown={event => { pointerType.current = event.pointerType; }}
                    onClick={event => chooseCard(card, event.detail > 0 && pointerType.current === "touch")}>
                    <PlayingCard {...card} style={design.style} compact />
                </button>)}
            </section>
        </div>
        <DesignSettings design={design} onChange={next => {
            setDesign(next);
            storeDesign(next);
        }} />
    </main>;
}

createRoot(document.getElementById("root")!).render(<GameTable />);
