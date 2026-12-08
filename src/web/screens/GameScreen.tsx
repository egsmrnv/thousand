import { useLayoutEffect, useRef, useState } from "react";
import type { KeyboardEvent, MouseEvent, ReactElement } from "react";

import { GAME_PHASES, getCardId } from "thousand-game";
import type { Card } from "thousand-game";

import { GameTable } from "../GameTable.tsx";
import { useGame } from "../game/useGame.ts";

import type { GameConfiguration, TableObservation } from "../game/types.ts";
import type { Design } from "../DesignSettings.tsx";

import { getHandInteraction, getTablePlayers } from "../game/table-model.ts";

import { BiddingControls } from "../components/BiddingControls.tsx";
import { KeyHint } from "../components/KeyHint.tsx";
import { ExchangeControls } from "../components/ExchangeControls.tsx";
import { ContractControls } from "../components/ContractControls.tsx";
import { TrickControls } from "../components/TrickControls.tsx";
import { ScoringControls } from "../components/ScoringControls.tsx";

import { GameResults } from "./GameResults.tsx";

import { useTranslation } from "../locale-context.ts";
import { getPhaseName } from "../i18n.ts";

// ##############
// Card selection state.
// Состояние выбора карты.
// ##############

type CardSelection = {
    readonly observation: TableObservation;
    readonly cardId: number;
};

// ##############
// Game screen properties.
// Свойства игрового экрана.
// ##############

type GameScreenProps = {
    readonly configuration: GameConfiguration;

    readonly design: Design;
    readonly onDesignChange: (design: Design) => void;

    readonly onExit: () => void;
    readonly onReplay: () => void;
};

// ##############
// Game screen.
// Игровой экран.
// ##############

export function GameScreen({ configuration, design, onDesignChange, onExit, onReplay }: GameScreenProps): ReactElement {
    const { language, t } = useTranslation();

    const game = useGame(configuration, design.botSpeed);
    const { observation, error, automaticAction } = game;
    const [cutCount, setCutCount] = useState(12);
    const [selection, setSelection] = useState<CardSelection | null>(null);
    const tableRef = useRef<HTMLElement>(null);
    const resultsRef = useRef<HTMLHeadingElement>(null);

    const handInteraction = getHandInteraction(observation);

    const selectedCardId = selection?.observation === observation ? selection.cardId : null;
    const selectedCard = observation.hand.find(card => getCardId(card) === selectedCardId) ?? null;
    const canPlaySelected = handInteraction.canPlay && selectedCard !== null && (handInteraction.legalCardIds?.has(getCardId(selectedCard)) ?? true);
    const canDeclareSelected = canPlaySelected && selectedCardId !== null && handInteraction.marriageCardIds?.has(selectedCardId);

    const phaseName = getPhaseName(observation.phase, language);
    const maxCutCount = observation.actions.maxCutCount;

    const players = getTablePlayers(observation, game.getBotId, language);
    const isHumanReviewing = observation.handReviewPlayerId === observation.playerId;
    const humanPlayer = players.find(player => player.isHuman);

    useLayoutEffect(() => {
        if (resultsRef.current !== null)
        {
            resultsRef.current.focus();
            return;
        }

        // (!) A phase change can remove the focused control.
        // (!) Смена фазы может убрать элемент, на котором был фокус.
        const focused = document.activeElement;
        if (focused !== document.body && focused !== null && !focused.matches(":disabled"))
            return;

        const table = tableRef.current;
        const action = table?.querySelector<HTMLElement>(".cut-controls select, .contract-amount button[aria-keyshortcuts=Enter]")
            ?? table?.querySelector<HTMLElement>(".center-actions button:not(:disabled), .game-controls button:not(:disabled), .game-controls select:not(:disabled), .next-round-button");
        const card = handInteraction.canPlay ? table?.querySelector<HTMLElement>(".hand-slot:not(:disabled)") : null;
        (action ?? card)?.focus();
    }, [observation, handInteraction.canPlay]);

    // ##############
    // Automatic action presentation.
    // Отображение автоматического действия.
    // ##############

    const currentPlayer = players.find(player => player.isCurrent);

    // ##############
    // Card selection.
    // Выбор карты.
    // ##############

    function selectCard(card: Card, keepSelected: boolean = false): void {
        const cardId = getCardId(card);

        if (handInteraction.canPlay)
            setSelection(selectedCardId === cardId && !keepSelected ? null : { observation, cardId });
    }

    function confirmCard(declareMarriage: boolean): void {
        if (selectedCard !== null && canPlaySelected && (!declareMarriage || canDeclareSelected))
            game.play(selectedCard, declareMarriage);
    }

    function handleTableKey(event: KeyboardEvent<HTMLElement>): void {
        if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey)
            return;

        if (event.repeat && event.key === " " && event.target instanceof HTMLButtonElement)
            event.preventDefault();

        if (event.currentTarget.querySelector(":popover-open") !== null || selectedCard === null || (event.target instanceof HTMLElement && event.target.matches("input, select, textarea, [contenteditable]")))
            return;

        const inHand = event.target instanceof HTMLElement && event.target.closest(".hand-zone") !== null;

        if (event.key === "Escape" || (event.key === "ArrowDown" && inHand))
        {
            event.preventDefault();

            if (!event.repeat)
            {
                if (inHand && event.target instanceof HTMLElement && event.target.closest(".card-actions") !== null)
                    event.currentTarget.querySelector<HTMLButtonElement>(".hand-slot[aria-pressed=true]")?.focus();

                setSelection(null);
            }
        }
    }

    // ##############
    // Game session termination.
    // Завершение игровой сессии.
    // ##############

    function exitGame(event: MouseEvent<HTMLButtonElement>): void {
        const active = observation.phase !== GAME_PHASES.WAITING && observation.phase !== GAME_PHASES.FINISHED;
        // Keyboard activation and shortcut clicks have a click count of zero.
        // При активации с клавиатуры или через шорткат счётчик кликов равен нулю.
        if ((!active && event.detail > 0) || window.confirm(t(active ? "confirmExit" : "confirmReturnToMenu")))
            onExit();
    }

    function handleCutKey(event: KeyboardEvent<HTMLDivElement>): void {
        if (maxCutCount === null || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey || event.nativeEvent.isComposing || event.currentTarget.closest("main")?.querySelector(":popover-open"))
            return;

        if (event.key === "ArrowUp" || event.key === "ArrowDown")
        {
            event.preventDefault();
            const step = event.key === "ArrowUp" ? 1 : -1;
            setCutCount(current => Math.max(1, Math.min(maxCutCount, Math.min(current, maxCutCount) + step)));
        }
        else if (event.key === "Enter")
        {
            event.preventDefault();
            if (!event.repeat)
                game.cut(Math.min(cutCount, maxCutCount));
        }
    }

    function getAutomaticStatus(): string | null {
        const name = currentPlayer?.name ?? t("opponent");

        switch (automaticAction) {
            case "cut":
                return t("botCut", { name });

            case "deal":
                return t("dealingCards");

            case "handReview":
                return t("botReviewHand", { name });

            case "challenge":
                return t("botChallenge", { name });

            case "bid":
                return t("botBid", { name });

            case "exchange":
                return t(observation.selectedTalonIndex === null ? "botTakeTalon" : "botExchange", { name });

            case "contract":
                return t("botContract", { name });

            case "resignation":
                return t("botResignation", { name });

            case "play":
                return t("botPlay", { name });

            case "continueTrick":
                return t("collectingTrick");

            case "score":
                return t("recordingScore");

            default:
                return null;
        }
    }

    // ##############
    // Completed game.
    // Завершённая партия.
    // ##############

    if (observation.phase === GAME_PHASES.FINISHED)
        return (<GameResults headingRef={resultsRef} observation={observation} players={players} design={design} onDesignChange={onDesignChange} onReplay={onReplay} onExit={exitGame}/>);

    const toolbar = (
        <>
            <button type="button" aria-keyshortcuts="Q" onClick={exitGame}>{t("exit")}{design.showKeyHints && <KeyHint keyName="Q"/>}</button>
            <div className="table-phase">{t("roundNumber", { number: observation.roundNumber })} · {phaseName}{observation.phase === GAME_PHASES.PLAYING && observation.contract !== null && (<> · {t("contract")} {observation.contract.amount}</>)}</div>
            {handInteraction.dangerZone && (<strong className="danger-zone-label"><span aria-hidden="true">⚠</span> {t("dangerActive")}</strong>)}
        </>
    );

    const centerStatus = (
        <>
            <TrickControls observation={observation} players={players} style={design.style}/>
            {automaticAction !== null && (
                <div className="automatic-status" role="status">
                    <span className="thinking-indicator" aria-hidden="true"><i/><i/><i/></span>
                    <span>{getAutomaticStatus()}</span>
                </div>
            )}
            {error !== null && (<div className="game-error" role="alert">{t("gameError")}</div>)}
        </>
    );

    const centerActions = (
        <div className="center-actions">
            {observation.phase === GAME_PHASES.WAITING && (<button type="button" className="primary-table-action" aria-keyshortcuts="Enter" onClick={game.start}>{t("startGame")}{design.showKeyHints && <KeyHint keyName="Enter" stacked/>}</button>)}

            {maxCutCount !== null && (
                <div className="cut-controls" onKeyDown={handleCutKey}>
                    <select aria-label={t("cutCount")} aria-keyshortcuts="ArrowUp ArrowDown Enter" value={Math.min(cutCount, maxCutCount)} onChange={event => setCutCount(Number(event.target.value))}>
                        {Array.from({ length: maxCutCount }, (_, index) => index + 1).map(count => (<option key={count} value={count}>{count}</option>))}
                    </select>
                    <button type="button" className="primary-table-action" aria-keyshortcuts="Enter" onClick={() => game.cut(Math.min(cutCount, maxCutCount))}>{t("cutDeck")}{design.showKeyHints && <KeyHint keyName="Enter" stacked/>}</button>
                </div>
            )}

            {isHumanReviewing && (
                <>
                    <span className="review-caption">{t("reviewHand")}</span>
                    <button type="button" className="primary-table-action" aria-keyshortcuts="Enter" onClick={() => game.reviewHand(false)}>{t("continue")}{design.showKeyHints && <KeyHint keyName="Enter"/>}</button>
                    {observation.actions.canRequestRedeal && (<button type="button" onClick={() => game.reviewHand(true)}>{t("redeal")}</button>)}
                    {observation.rules.allowRedeal && observation.rules.enableBananas && (<span className="banana-status"><span aria-hidden="true">🍌</span> {t("bananasRemaining")} · {humanPlayer?.bananasRemaining ?? 0}</span>)}
                </>
            )}
        </div>
    );

    const secondaryActions = (
        <div className="game-controls">
            <BiddingControls observation={observation} players={players} onRaise={game.raise} onPass={game.pass} onChallenge={game.challenge}/>

            {observation.phase === GAME_PHASES.EXCHANGING && (<ExchangeControls observation={observation} players={players} showKeyHints={design.showKeyHints} onTake={game.take} onRedeal={game.redealTalon} onExchange={game.exchange}/>)}

            {(observation.phase === GAME_PHASES.CONTRACT || observation.resignationPlayerId === observation.playerId || (observation.contract?.resigned && observation.roundResult === null)) && (<ContractControls observation={observation} players={players} showKeyHints={design.showKeyHints} onOrder={game.order} onResignation={game.reviewResignation}/>)}
        </div>
    );

    const cardActions = canPlaySelected && (
        <div className="card-actions">
            <button type="button" className="primary-table-action" aria-keyshortcuts="Enter" onClick={() => confirmCard(false)}>{t("playCard")}{design.showKeyHints && <KeyHint keyName="Enter" stacked/>}</button>
            {canDeclareSelected && (<button type="button" aria-keyshortcuts="M" onClick={() => confirmCard(true)}>{t("declareMarriage")}{design.showKeyHints && <KeyHint keyName="M"/>}</button>)}
        </div>
    );

    const roundResults = observation.roundResult !== null && (
        <div className="game-controls round-controls">
            <ScoringControls observation={observation} players={players} onNextRound={game.start}/>
        </div>
    );

    return (<GameTable observation={observation} players={players} tableRef={tableRef} handInteraction={handInteraction} design={design} onDesignChange={onDesignChange} selectedCardId={selectedCardId} onSelectCard={selectCard} onConfirmCard={confirmCard} onKeyDown={handleTableKey} toolbar={toolbar} centerStatus={centerStatus} centerActions={centerActions} secondaryActions={secondaryActions} cardActions={cardActions} roundResults={roundResults}/>);
}
