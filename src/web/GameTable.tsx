import { useState } from "react";
import type { ReactElement, ReactNode } from "react";

import { getCardId } from "thousand-game";
import type { Card } from "thousand-game";

import type { BotId } from "../bots/index.ts";

import { DesignSettings } from "./DesignSettings.tsx";
import type { Design } from "./DesignSettings.tsx";

import { PlayerSeat } from "./components/PlayerSeat.tsx";

import { HiddenHand, PlayerHand } from "./components/CardComponents.tsx";

import { TableCards } from "./components/TableCards.tsx";

import { getTablePlayers } from "./game/table-model.ts";
import type { TableObservation } from "./game/types.ts";

import "./table.css";

// ##############
// Game table properties.
// Свойства игрового стола.
// ##############

type GameTableProps = {
    readonly observation: TableObservation;
    readonly getBotId: (playerId: number) => BotId | undefined;

    readonly design: Design;
    readonly onDesignChange: (design: Design) => void;

    readonly children?: ReactNode;
};

// ##############
// Temporary card selection.
// Временный выбор карты.
// ##############

type CardSelection = {
    readonly observation: TableObservation;
    readonly cardId: number;
};

// ##############
// Game table.
// Игровой стол.
// ##############

export function GameTable({ observation, getBotId, design, onDesignChange, children }: GameTableProps): ReactElement {
    const [selection, setSelection] = useState<CardSelection | null>(null);
    const players = getTablePlayers(observation, getBotId);

    // (!) Ignore selections from an outdated observation.
    // (!) Игнорируем выбор из устаревшего наблюдения.
    const selectedCardId = selection?.observation === observation ? selection.cardId : null;

    function selectCard(card: Card): void {
        const cardId = getCardId(card);
        setSelection(selectedCardId === cardId ? null : { observation, cardId });
    }

    return (
        <main className="game-table" data-table-theme={design.theme} data-felt={design.felt} aria-label="Игровой стол">
            <div className="layout table-layout" data-theme={ design.deck === "auto" ? design.theme : design.deck } data-player-count={players.length}>
                {players.map(player => (<PlayerSeat key={player.playerId} player={player}>{!player.isHuman && player.handSize > 0 && (<HiddenHand count={player.handSize} />)}</PlayerSeat>))}
                <TableCards observation={observation} players={players} style={design.style}/>
                <PlayerHand cards={observation.hand} style={design.style} selectedCardId={selectedCardId} onSelect={selectCard}/>
            </div>
            {children}
            <DesignSettings design={design} onChange={onDesignChange}/>
        </main>
    );
}