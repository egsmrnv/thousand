import type { CSSProperties, ReactElement, ReactNode } from "react";

import { GAME_PHASES, getCardId } from "thousand-game";

import type { BotId, PlayerObservation } from "../bots/index.ts";

import { PlayingCard } from "./PlayingCard.tsx";
import { DesignSettings } from "./DesignSettings.tsx";
import type { Design } from "./DesignSettings.tsx";

import { PlayerSeat } from "./components/PlayerSeat.tsx";
import { getTablePlayers } from "./game/table-model.ts";
import { toCardFace } from "./game/card-adapter.ts";

import "./table.css";

// ##############
// Hidden opponent hand.
// Закрытая рука соперника.
// ##############

function HiddenHand({ count } : { count: number; }): ReactElement {
    return (
        <div className="hidden-hand" role="img" aria-label={`Закрытые карты: ${count}`}>
            {Array.from({ length: count }, (_, index) => (<span key={index} className="card-back" aria-hidden="true" style={{ "--offset": index - (count - 1) / 2 } as CSSProperties}/>))}
        </div>
    );
}

// ##############
// Game table properties.
// Свойства игрового стола.
// ##############

type GameTableProps = {
    readonly observation: PlayerObservation;
    readonly getBotId: (playerId: number) => BotId | undefined;

    readonly design: Design;
    readonly onDesignChange: (design: Design) => void;

    readonly children?: ReactNode;
};

// ##############
// Game table.
// Игровой стол.
// ##############

export function GameTable({ observation, getBotId, design, onDesignChange, children }: GameTableProps): ReactElement {
    const players = getTablePlayers(observation, getBotId);
    const cards = observation.hand;
    const isCuttingOrBeforeDeal = observation.phase === GAME_PHASES.CUTTING || (observation.phase === GAME_PHASES.DEALING && observation.players.every(player => player.handSize === 0));
    const centerCard = isCuttingOrBeforeDeal ? observation.cutting.revealedCard : observation.currentTrick.at(-1)?.card ?? null;

    return (
        <main className="game-table" data-table-theme={design.theme} data-felt={design.felt} aria-label="Игровой стол">
            <div className="layout table-layout" data-theme={design.deck === "auto" ? design.theme : design.deck} data-player-count={players.length}>
                {players.map(player => (
                    <PlayerSeat key={player.playerId} player={player}>
                        {!player.isHuman && player.handSize > 0 && (<HiddenHand count={player.handSize}/>)}
                    </PlayerSeat>
                ))}

                <section className="center-stack" aria-label="Карты в центре стола">
                    {observation.phase !== GAME_PHASES.WAITING && (
                        <>
                            <span className="card-back" aria-hidden="true" />
                            <span className="card-back" aria-hidden="true" />
                            {centerCard !== null ? (<PlayingCard {...toCardFace(centerCard)} style={design.style} />) : (<span className="card-back" aria-hidden="true" />)}
                        </>
                    )}
                </section>
                <section className="player-hand" aria-label="Ваша рука" style={{ "--card-count": Math.max(7, cards.length) } as CSSProperties}>
                    {cards.map(card => (<div className="hand-slot" key={getCardId(card)}><PlayingCard {...toCardFace(card)} style={design.style} compact/></div>))}
                </section>
            </div>
            {children}
            <DesignSettings design={design} onChange={onDesignChange} />
        </main>
    );
}