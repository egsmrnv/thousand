import type { KeyboardEvent, ReactElement, ReactNode, Ref } from "react";

import type { Card } from "thousand-game";

import { usePreferences } from "./preferences/context.ts";
import { PreferencesPanel } from "./preferences/PreferencesPanel.tsx";

import { PlayerSeat } from "./components/PlayerSeat.tsx";
import { HiddenHand, PlayerHand } from "./components/CardComponents.tsx";
import { TableCards } from "./components/TableCards.tsx";
import { ModalDialog } from "./components/ModalDialog.tsx";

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

    readonly selectedCardId: number | null;
    readonly onSelectCard: (card: Card, keepSelected?: boolean) => void;
    readonly onConfirmCard: (declareMarriage: boolean) => void;
    readonly onKeyDown: (event: KeyboardEvent<HTMLElement>) => void;
    readonly toolbar: ReactNode;
    readonly tableStatus: ReactNode;
    readonly decision: { readonly kind: string; readonly title: string; readonly content: ReactNode } | null;
    readonly historyDialog: ReactNode;
    readonly onPreferencesOpenChange: (open: boolean) => void;
    readonly playerActivity: { readonly playerId: number; readonly status: ReactNode } | null;
    readonly centerStatus: ReactNode;
    readonly centerActions: ReactNode;
    readonly secondaryActions: ReactNode;
    readonly cardActions: ReactNode;
    readonly exchange: {
        readonly remainingRecipientIds: readonly number[];
        readonly assignedCardIds: ReadonlySet<number>;
        readonly onAssign?: (recipientId: number) => void;
        readonly onRandom: () => void;
        readonly onUndo: (recipientId: number) => void;
        readonly guide: ReactNode;
    } | null;
    readonly roundResults: ReactNode;
};

// ##############
// Game table.
// Игровой стол.
// ##############

export function GameTable({ observation, players, tableRef, handInteraction, selectedCardId, onSelectCard, onConfirmCard, onKeyDown, toolbar, tableStatus, decision, historyDialog, onPreferencesOpenChange, playerActivity, centerStatus, centerActions, secondaryActions, cardActions, exchange, roundResults }: GameTableProps): ReactElement {
    const { t } = useTranslation();
    const { preferences: { appearance, gameplay, accessibility: { cardLayout, showCardDecorations } } } = usePreferences();
    const tools = (<div className="table-tools"><PreferencesPanel showKeyboardButton allowMarriageHighlights={handInteraction.allowMarriageHighlights} onOpenChange={onPreferencesOpenChange}/></div>);

    return (
        <main ref={tableRef} className="game-table play-screen" data-table-theme={appearance.theme} data-felt={appearance.felt} aria-label={t("gameTable")} onKeyDown={onKeyDown}>
            <header className="table-toolbar">
                {decision === null && toolbar}
                {tableStatus}
                {decision === null && tools}
            </header>
            {roundResults || (<div className="layout table-layout" data-theme={appearance.deck === "auto" ? appearance.theme : appearance.deck} data-player-count={players.length} data-card-decorations={showCardDecorations} data-card-back-pattern={appearance.showCardBackPattern} data-exchanging={exchange !== null}>
                {players.map(player => {
                    const { playerId } = player;
                    const remaining = exchange?.remainingRecipientIds.includes(playerId) ?? false;
                    const assigned = exchange !== null && !remaining && observation.actions.exchangeRecipients.includes(playerId);
                    const assign = remaining ? exchange?.onAssign : undefined;
                    return (<PlayerSeat key={playerId} player={player} activity={playerActivity?.playerId === playerId ? playerActivity.status : undefined} awaitingCard={remaining} onReceiveCard={assign && (() => assign(playerId))} onUndoTransfer={assigned ? () => exchange?.onUndo(playerId) : undefined}>{!player.isHuman && player.handSize > 0 && (<HiddenHand count={player.handSize}/>)}</PlayerSeat>);
                })}
                <div className="table-middle">
                    <div className="table-display">
                        {centerStatus}
                        <TableCards observation={observation} players={players} style={appearance.style} compact={cardLayout !== "full"} showCutter={playerActivity?.playerId !== observation.currentPlayerId}/>
                        {secondaryActions}
                    </div>
                    <div className="table-actions scroll-panel">
                        {centerActions}
                    </div>
                    {exchange?.guide}
                </div>
                <PlayerHand cards={observation.hand} style={appearance.style} compact={cardLayout === "compact"} highlightMarriages={gameplay.highlightMarriages && handInteraction.allowMarriageHighlights} selectedCardId={selectedCardId} legalCardIds={handInteraction.legalCardIds} canPlay={handInteraction.canPlay} assignedCardIds={exchange?.assignedCardIds} onSelect={onSelectCard} onConfirm={onConfirmCard} onTransfer={exchange?.onRandom}>{cardActions}</PlayerHand>
            </div>)}
            {decision !== null && (
                <ModalDialog key={decision.kind} id="game-decision" className="decision-modal" title={decision.title} open>
                    <div className="game-controls decision-controls">{decision.content}</div>
                    <footer className="table-toolbar decision-toolbar">{toolbar}{tools}</footer>
                </ModalDialog>
            )}
            {historyDialog}
        </main>
    );
}
