import type { KeyboardEvent, ReactElement, ReactNode, Ref } from "react";

import { getCardId } from "thousand-game";
import type { Card, CardTransfer } from "thousand-game";

import { usePreferences } from "./preferences/context.ts";
import { PreferencesPanel } from "./preferences/PreferencesPanel.tsx";

import { Icon } from "./PlayingCard.tsx";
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
    readonly dealing: boolean;
    readonly showTakenTalon: boolean;

    readonly actionCardId: number | null;
    readonly canDeclareSelected: boolean;
    readonly onSelectCard: (card: Card, keepSelected?: boolean) => void;
    readonly onConfirmCard: (declareMarriage: boolean) => void;
    readonly onKeyDown: (event: KeyboardEvent<HTMLElement>) => void;
    readonly onScrollCapture: () => void;
    readonly toolbar: ReactNode;
    readonly onOpenRules: () => void;
    readonly tableStatus: ReactNode;
    readonly decision: { readonly kind: string; readonly title: string; readonly content: ReactNode } | null;
    readonly overlays: ReactNode;
    readonly onPreferencesOpenChange: (open: boolean) => void;
    readonly playerActivity: { readonly playerId: number; readonly status: ReactNode } | null;
    readonly activityPaused: boolean;
    readonly centerStatus: ReactNode;
    readonly centerActions: ReactNode;
    readonly secondaryActions: ReactNode;
    readonly cardActions: ReactNode;
    readonly exchange: {
        readonly remainingRecipientIds: readonly number[];
        readonly transfers: readonly CardTransfer[];
        readonly onAssign?: (recipientId: number) => void;
        readonly onRandom: () => void;
        readonly onUndo: (recipientId: number) => void;
        readonly onSelectAssigned: (card: Card, keepSelected?: boolean) => void;
        readonly guide: ReactNode;
    } | null;
    readonly roundResults: ReactNode;
};

// ##############
// Game table.
// Игровой стол.
// ##############

export function GameTable({ observation, players, tableRef, handInteraction, dealing, showTakenTalon, actionCardId, canDeclareSelected, onSelectCard, onConfirmCard, onKeyDown, onScrollCapture, toolbar, onOpenRules, tableStatus, decision, overlays, onPreferencesOpenChange, playerActivity, activityPaused, centerStatus, centerActions, secondaryActions, cardActions, exchange, roundResults }: GameTableProps): ReactElement {
    const { t } = useTranslation();
    const { preferences: { appearance, gameplay, accessibility: { cardLayout, showCardDecorations } } } = usePreferences();
    const highlightMarriages = gameplay.highlightMarriages && handInteraction.allowMarriageHighlights;
    const talonCardIds = exchange === null ? undefined : new Set(observation.visibleTalon.map(getCardId));
    const assignedRecipients = new Map<number, TablePlayer>();
    for (const { recipientId, card } of exchange?.transfers ?? [])
    {
        const recipient = players.find(player => player.playerId === recipientId);
        if (recipient !== undefined)
            assignedRecipients.set(getCardId(card), recipient);
    }

    return (
        <main ref={tableRef} className="game-table play-screen" tabIndex={-1} data-table-theme={appearance.theme} data-felt={appearance.felt} aria-label={t("gameTable")} onKeyDown={onKeyDown} onScrollCapture={onScrollCapture}>
            <header className="table-toolbar">
                {toolbar}
                {tableStatus}
                <div className="table-tools">
                    <button type="button" className="rules-trigger" aria-label={t("gameRules")} title={t("gameRules")} aria-haspopup="dialog" aria-controls="table-rules" onClick={onOpenRules}><Icon name="rules"/></button>
                    <PreferencesPanel showKeyboardButton allowMarriageHighlights={handInteraction.allowMarriageHighlights} onOpenChange={onPreferencesOpenChange}/>
                </div>
            </header>
            {roundResults || (<div className="layout table-layout" data-training={gameplay.training || undefined} data-theme={appearance.deck === "auto" ? appearance.theme : appearance.deck} data-player-count={players.length} data-card-decorations={showCardDecorations} data-card-back-pattern={appearance.showCardBackPattern} data-exchanging={exchange !== null} data-activity-paused={activityPaused || undefined}>
                {players.map(player => {
                    const { playerId } = player;
                    const remaining = exchange?.remainingRecipientIds.includes(playerId) ?? false;
                    const assigned = exchange !== null && !remaining && observation.actions.exchangeRecipients.includes(playerId);
                    const assign = remaining ? exchange?.onAssign : undefined;
                    return (<PlayerSeat key={playerId} player={player} activity={playerActivity?.playerId === playerId ? playerActivity.status : undefined} awaitingCard={remaining} onReceiveCard={assign && (() => assign(playerId))} onUndoTransfer={assigned ? () => exchange?.onUndo(playerId) : undefined}>{!player.isHuman && player.handSize > 0 && (<HiddenHand count={player.handSize}/>)}</PlayerSeat>);
                })}
                <div className="table-middle scroll-panel">
                    <div className="table-display">
                        {centerStatus}
                        <TableCards observation={observation} players={players} style={appearance.style} compact={cardLayout !== "full"} highlightMarriages={highlightMarriages} showTakenTalon={showTakenTalon}/>
                        {secondaryActions}
                    </div>
                    <div className="table-actions">
                        {centerActions}
                    </div>
                    {exchange?.guide}
                </div>
                <PlayerHand cards={observation.hand} style={appearance.style} compact={cardLayout === "compact"} highlightMarriages={!dealing && highlightMarriages} actionCardId={actionCardId} legalCardIds={handInteraction.legalCardIds} canPlay={handInteraction.canPlay} canDeclareSelected={canDeclareSelected} assignedRecipients={assignedRecipients} talonCardIds={talonCardIds} onSelect={onSelectCard} onSelectAssigned={exchange?.onSelectAssigned} onConfirm={onConfirmCard} onTransfer={exchange?.onRandom}>{cardActions}</PlayerHand>
                <div className="card-play-effects" aria-hidden="true"/>
            </div>)}
            {decision !== null && (
                <ModalDialog key={decision.kind} id="game-decision" className="decision-modal" title={decision.title} open>
                    <div className="game-controls decision-controls">{decision.content}</div>
                </ModalDialog>
            )}
            {overlays}
        </main>
    );
}
