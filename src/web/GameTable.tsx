import type { CSSProperties, ReactElement, ReactNode } from "react";

import { GAME_PHASES, getCardId } from "thousand-game";
import type { PlayerObservation } from "../bots/index.ts";

import { PlayingCard } from "./PlayingCard.tsx";
import { DesignSettings } from "./DesignSettings.tsx";
import type { Design } from "./DesignSettings.tsx";

import { toCardFace } from "./game/card-adapter.ts";

import "./table.css";

// ##############
// Hidden opponent hand.
// Закрытая рука соперника.
// ##############

function HiddenHand({ seat, count }: { seat: "left" | "right" | "top"; count: number; }): ReactElement {
    return (
        <div className={`hidden-hand ${seat}`} role="img" aria-label={`Закрытая рука соперника: ${count} карт`}>
            {Array.from({ length: count }, (_, index) => (<span key={index} aria-hidden="true" className="card-back" style={{ "--offset": index - (count - 1) / 2 } as CSSProperties} />))}
        </div>
    );
}

// ##############
// Game table properties.
// Свойства игрового стола.
// ##############

type GameTableProps = {
    readonly observation: PlayerObservation;
    readonly design: Design;
    readonly onDesignChange: (design: Design) => void;
    readonly children?: ReactNode;
};

// ##############
// Game table.
// Игровой стол.
// ##############
export function GameTable({ observation, design, onDesignChange, children }: GameTableProps): ReactElement {
    const opponents = observation.players.filter(player => player.playerId !== observation.playerId);
    const cards = observation.hand;

    const isCuttingOrBeforeDeal = observation.phase === GAME_PHASES.CUTTING || (observation.phase === GAME_PHASES.DEALING && observation.players.every(player => player.handSize === 0));
    const centerCard = isCuttingOrBeforeDeal ? observation.cutting.revealedCard : observation.currentTrick.at(-1)?.card ?? null;

    return (
        <main className="game-table" data-table-theme={design.theme} data-felt={design.felt} aria-label="Игровой стол">
            <div className="layout" data-theme={ design.deck === "auto" ? design.theme : design.deck } data-player-count={observation.players.length}>
                {opponents.map((player, index) => { 
                    const seats = opponents.length === 1 ? (["top"] as const) : opponents.length === 2 ? (["left", "right"] as const) : (["left", "top", "right"] as const);
                    return (<HiddenHand key={player.playerId} seat={seats[index]} count={player.handSize}/>); })}
                <section className="center-stack" aria-label="Карты в центре стола">
                    {observation.phase !== GAME_PHASES.WAITING && (
                        <>
                            <span className="card-back" aria-hidden="true"/>
                            <span className="card-back" aria-hidden="true"/>
                            {centerCard !== null ? (<PlayingCard {...toCardFace(centerCard)} style={design.style} />) : (<span className="card-back" aria-hidden="true" />)}
                        </>
                    )}
                </section>
                <section className="player-hand" aria-label="Ваша рука" style={{ "--card-count": Math.max(7, cards.length) } as CSSProperties}>
                    {cards.map(card => (
                        <div className="hand-slot" key={getCardId(card)}>
                            <PlayingCard {...toCardFace(card)} style={design.style} compact />
                        </div>
                    ))}
                </section>
            </div>
            {children}
            <DesignSettings design={design} onChange={onDesignChange} />
        </main>
    );
}