import type { ReactElement, ReactNode } from "react";

import { GAME_PHASES, getCardId } from "thousand-game";
import type { Card } from "thousand-game";

import type { BotId } from "../bots/index.ts";

import { DesignSettings } from "./DesignSettings.tsx";
import type { Design } from "./DesignSettings.tsx";

import { PlayerSeat } from "./components/PlayerSeat.tsx";
import { HiddenHand, PlayerHand } from "./components/CardComponents.tsx";
import { TableCards } from "./components/TableCards.tsx";

import { getTablePlayers } from "./game/table-model.ts";
import type { TableObservation } from "./game/types.ts";

import { useTranslation } from "./locale-context.ts";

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

    readonly selectedCardId: number | null;
    readonly onSelectCard: (card: Card) => void;

    readonly children?: ReactNode;
};

// ##############
// Game table.
// Игровой стол.
// ##############

export function GameTable({ observation, getBotId, design, onDesignChange, selectedCardId, onSelectCard, children }: GameTableProps): ReactElement {
    const { language, t } = useTranslation();

    const players = getTablePlayers(observation, getBotId, language);
    const isPlaying = observation.phase === GAME_PHASES.PLAYING;
    const isHumanTurn = isPlaying && observation.currentPlayerId === observation.playerId;
    const canPlay = isHumanTurn && observation.resignationPlayerId === null && observation.lastTrick === null;

    const dangerZone = observation.rules.enablePenalties && observation.rules.enableDangerZone;
    const legalCardIds = canPlay && !dangerZone ? new Set(observation.actions.legalMoves.map(getCardId)) : null;

    return (
        <main className="game-table" data-table-theme={design.theme} data-felt={design.felt} aria-label={t("gameTable")}>
            <div className="layout table-layout" data-theme={design.deck === "auto" ? design.theme : design.deck} data-player-count={players.length}>
                {players.map(player => (<PlayerSeat key={player.playerId} player={player}>{!player.isHuman && player.handSize > 0 && (<HiddenHand count={player.handSize}/>)}</PlayerSeat>))}
                <TableCards observation={observation} players={players} style={design.style}/>
                <PlayerHand cards={observation.hand} style={design.style} selectedCardId={selectedCardId} legalCardIds={legalCardIds} canSelect={!isPlaying || canPlay} onSelect={onSelectCard}/>
            </div>
            {children}
            <DesignSettings design={design} onChange={onDesignChange}/>
        </main>
    );
}