import type { KeyboardEvent, ReactElement, ReactNode, Ref } from "react";

import type { Card } from "thousand-game";

import { DesignSettings } from "./DesignSettings.tsx";
import type { Design } from "./DesignSettings.tsx";

import { PlayerSeat } from "./components/PlayerSeat.tsx";
import { HiddenHand, PlayerHand } from "./components/CardComponents.tsx";
import { TableCards } from "./components/TableCards.tsx";

import type { getHandInteraction, TablePlayer } from "./game/table-model.ts";
import type { TableObservation } from "./game/types.ts";

import { useTranslation } from "./locale-context.ts";

import "./table.css";

// ##############
// Game table properties.
// Свойства игрового стола.
// ##############

type GameTableProps = {
    readonly observation: TableObservation;
    readonly players: readonly TablePlayer[];
    readonly tableRef: Ref<HTMLElement>;
    readonly handInteraction: ReturnType<typeof getHandInteraction>;

    readonly design: Design;
    readonly onDesignChange: (design: Design) => void;

    readonly selectedCardId: number | null;
    readonly onSelectCard: (card: Card, keepSelected?: boolean) => void;
    readonly onConfirmCard: (declareMarriage: boolean) => void;
    readonly onKeyDown: (event: KeyboardEvent<HTMLElement>) => void;
    readonly toolbar: ReactNode;
    readonly centerStatus: ReactNode;
    readonly centerActions: ReactNode;
    readonly secondaryActions: ReactNode;
    readonly cardActions: ReactNode;
    readonly roundResults: ReactNode;
};

// ##############
// Game table.
// Игровой стол.
// ##############

export function GameTable({ observation, players, tableRef, handInteraction, design, onDesignChange, selectedCardId, onSelectCard, onConfirmCard, onKeyDown, toolbar, centerStatus, centerActions, secondaryActions, cardActions, roundResults }: GameTableProps): ReactElement {
    const { t } = useTranslation();

    return (
        <main ref={tableRef} className="game-table play-screen" data-table-theme={design.theme} data-felt={design.felt} aria-label={t("gameTable")} onKeyDown={onKeyDown}>
            <header className="table-toolbar">
                {toolbar}
                <div className="table-tools">
                    <button type="button" popoverTarget="keyboard-help" aria-label={t("keyboardHelp")} aria-keyshortcuts="H" title={t("keyboardHelp")}>?</button>
                    <DesignSettings design={design} onChange={onDesignChange}/>
                </div>
            </header>
            <section popover="auto" id="keyboard-help" className="design-settings keyboard-help" aria-labelledby="keyboard-help-title">
                <header>
                    <h2 id="keyboard-help-title">{t("keyboardHelp")}</h2>
                    <button type="button" popoverTarget="keyboard-help" popoverTargetAction="hide" aria-label={t("closeSettings")}>×</button>
                </header>
                <p>{t("keyboardNavigation")}</p>
                <p>{t("keyboardHand")}</p>
                <p>{t("keyboardShortcuts")}</p>
                <p>{t("keyboardMenu")}</p>
                <p>{t("keyboardEscape")}</p>
            </section>
            <div className="layout table-layout" data-results={observation.roundResult !== null} data-theme={design.deck === "auto" ? design.theme : design.deck} data-player-count={players.length}>
                {players.map(player => (<PlayerSeat key={player.playerId} player={player}>{!player.isHuman && player.handSize > 0 && (<HiddenHand count={player.handSize}/>)}</PlayerSeat>))}
                <div className="table-middle">
                    {centerStatus}
                    {centerActions}
                    <TableCards observation={observation} players={players} style={design.style}/>
                    {secondaryActions}
                </div>
                <PlayerHand cards={observation.hand} style={design.style} selectedCardId={selectedCardId} legalCardIds={handInteraction.legalCardIds} canPlay={handInteraction.canPlay} onSelect={onSelectCard} onConfirm={onConfirmCard}>{cardActions}</PlayerHand>
            </div>
            {roundResults}
        </main>
    );
}
