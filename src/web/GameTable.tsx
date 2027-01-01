import { useContext, useMemo } from "react";
import type { KeyboardEvent, ReactElement, ReactNode, Ref } from "react";

import { getCardId } from "thousand-game";
import type { Card, CardTransfer } from "thousand-game";

import { usePreferences } from "./preferences/context.ts";
import { surfaceStyle } from "./preferences/background-image.ts";
import { RoomBackgroundContext } from "./preferences/RoomBackground.tsx";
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

function HandPrompt({ action, assigned, recipients }: { action: "exchange" | "lead" | "follow"; assigned: number; recipients: number }): ReactElement {
    const { t } = useTranslation();
    const label = action === "lead" ? t("duelYourTurn") : action === "follow" ? t("handFollow") : recipients === 1 ? t("handGiveOne") : t("handGiveTwo", { count: assigned });

    return (
        <div className="hand-prompt" data-action={action} role="status" aria-atomic="true">
            <svg aria-hidden="true" viewBox="0 0 28 24" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8">
                {action === "exchange" && <path d="M14 21v-6L4 5m0 7V5h7m3 10L24 5m-7 0h7v7"/>}
                {action === "lead" && <><rect x="3" y="6" width="12" height="16" rx="2"/><path d="M21 16V2m-5 5 5-5 5 5"/></>}
                {action === "follow" && <><rect x="12" y="5" width="13" height="17" rx="2"/><path d="M9 19H5a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h10"/><path d="m18.5 10 2.5 3.5-2.5 3.5-2.5-3.5Z" fill="currentColor" stroke="none"/></>}
            </svg>
            {label}
        </div>
    );
}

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
    const room = useContext(RoomBackgroundContext);
    const { personalBackground, preferences: { appearance, gameplay, accessibility: { cardLayout, showCardDecorations } } } = usePreferences();
    const shared = room && !room.hidden ? room.preview ?? room.appearance : undefined;
    const background = shared && shared.background !== "personal" ? shared : personalBackground;
    const surface = useMemo(() => surfaceStyle(background), [background]);
    const handAction = exchange ? "exchange" : !handInteraction.canPlay ? null : observation.currentTrick.length ? "follow" : "lead";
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
        <main ref={tableRef} className="game-table play-screen" data-room-background={shared?.background} data-surface={surface && background?.background} style={surface} tabIndex={-1} data-table-theme={appearance.theme} data-felt={appearance.felt} aria-label={t("gameTable")} onKeyDown={onKeyDown} onScrollCapture={onScrollCapture}>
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
                <PlayerHand cards={observation.hand} style={appearance.style} compact={cardLayout === "compact"} highlightMarriages={!dealing && highlightMarriages} actionCardId={actionCardId} legalCardIds={handInteraction.legalCardIds} canPlay={handInteraction.canPlay} canDeclareSelected={canDeclareSelected} assignedRecipients={assignedRecipients} talonCardIds={talonCardIds} onSelect={onSelectCard} onSelectAssigned={exchange?.onSelectAssigned} onConfirm={onConfirmCard} onTransfer={exchange?.onRandom}>
                    {handAction && <HandPrompt action={handAction} assigned={assignedRecipients.size} recipients={observation.actions.exchangeRecipients.length}/>}
                    {cardActions}
                </PlayerHand>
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
