import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { KeyboardEvent, MouseEvent, ReactElement } from "react";

import { GAME_PHASES, MIN_TALON_POINTS, MARRIAGE_ACE_POINTS, RANKS, getCardId, getCardsPoints, getHandRedealReasons, getMarriagePoints } from "thousand-game";
import type { Card, CardTransfer, GamePhase } from "thousand-game";

import { Icon } from "../PlayingCard.tsx";
import { GameRules } from "./GameRules.tsx";
import { GameTable } from "../GameTable.tsx";
import { useCardAnimations } from "../animations/useCardAnimations.ts";
import { useScoreAnimations } from "../animations/score-motion.ts";
import { useGameAudio } from "../audio/useGameAudio.ts";
import type { GameAudioOutput } from "../audio/useGameAudio.ts";
import { useGame } from "../game/useGame.ts";
import { getAutomaticPlayerId } from "../game/automation.ts";

import type { DuelController } from "../../multiplayer/protocol.ts";
import type { DuelCommandState } from "../game/duel.ts";
import type { GameController, TableObservation } from "../game/types.ts";
import { usePreferences } from "../preferences/context.ts";

import { getHandInteraction, getTableDecision, getTablePlayers } from "../game/table-model.ts";

import { BiddingControls } from "../components/BiddingControls.tsx";
import { KeyHint } from "../components/KeyHint.tsx";
import { ExchangeControls } from "../components/ExchangeControls.tsx";
import { ContractControls } from "../components/ContractControls.tsx";
import { ScoringControls } from "../components/ScoringControls.tsx";
import { GameNotices, useGameNotices } from "../components/GameNotices.tsx";
import { ModalDialog } from "../components/ModalDialog.tsx";
import { RoomCountdown } from "../components/RoomCountdown.tsx";
import { ThinkingIndicator } from "../components/ThinkingIndicator.tsx";

import { GameResults } from "./GameResults.tsx";
import { CurrentRoundHistory } from "./HistoryScreens.tsx";

import { useTranslation } from "../locale-context.ts";
import type { MessageKey } from "../i18n.ts";
import { getPhaseName } from "../i18n.ts";

// ##############
// Card selection state.
// Состояние выбора карты.
// ##############

type CardSelection = {
    readonly observation: TableObservation;
    readonly cardId: number;
    readonly kind: "card" | "undo";
};

const EMPTY_TRANSFERS: readonly CardTransfer[] = [];

// ##############
// Game screen properties.
// Свойства игрового экрана.
// ##############

const LESSONS: Record<GamePhase, MessageKey> = {
    [GAME_PHASES.WAITING]: "lessonStart",
    [GAME_PHASES.CUTTING]: "guideCutText",
    [GAME_PHASES.DEALING]: "guideDealText",
    [GAME_PHASES.BIDDING]: "guideBid",
    [GAME_PHASES.EXCHANGING]: "lessonTalon",
    [GAME_PHASES.CONTRACT]: "lessonContract",
    [GAME_PHASES.PLAYING]: "lessonPlay",
    [GAME_PHASES.SCORING]: "guideScoreText",
    [GAME_PHASES.FINISHED]: "lessonEnd"
};

const DECISION_TIPS: Record<NonNullable<ReturnType<typeof getTableDecision>>, MessageKey> = {
    review: "tipReview",
    bid: "tipBid",
    challenge: "tipChallenge",
    take: "tipTake",
    exchange: "tipExchange",
    contract: "tipContract",
    resignation: "guideResignText"
};

type GameScreenProps = {
    readonly gameAudio: GameAudioOutput;
    readonly seenLessons: Set<GamePhase>;
    readonly controller: GameController | DuelController;
    readonly commandState?: DuelCommandState;
    readonly offline?: readonly number[];
    readonly deadline?: number;

    readonly onExit: () => void;
    readonly onReplay?: () => void;
    readonly onFinished?: (observation: TableObservation) => void;
};

// ##############
// Game screen.
// Игровой экран.
// ##############

export function GameScreen({ gameAudio, seenLessons, controller, commandState, offline, deadline, onExit, onReplay, onFinished }: GameScreenProps): ReactElement {
    const { language, t } = useTranslation();

    const { preferences: { gameplay, accessibility } } = usePreferences();
    const [panel, setPanel] = useState<"history" | "rules" | null>(null);
    const [preferencesOpen, setPreferencesOpen] = useState(false);
    const tableRef = useRef<HTMLElement>(null);
    const notices = useGameNotices(controller.humanPlayerId);
    const [lesson, setLesson] = useState<GamePhase | null>(null);
    const paused = panel !== null || preferencesOpen || notices.personal !== undefined;
    const { captureScores, showScores, cancelScores, revealCutScore } = useScoreAnimations(tableRef, controller.sessionId, paused);
    const { captureEvents, showEffects, cancelEffects, presentation, staticTalon } = useCardAnimations(tableRef, controller.sessionId, controller.humanPlayerId, paused);
    const dealing = presentation === "deal";
    const presenting = presentation !== null;
    const playSounds = useGameAudio(controller.sessionId, panel !== null || preferencesOpen, gameAudio);
    const game = useGame(controller, gameplay.botSpeed, paused || lesson !== null, presenting, [captureScores, captureEvents, playSounds], notices.receive);
    const { observation, error } = game;
    const showTakenTalon = !paused && (presentation === "talon" || staticTalon === observation);
    const automaticAction = presenting ? null : game.automaticAction;
    const [cutCount, setCutCount] = useState(12);
    const [selection, setSelection] = useState<CardSelection | null>(null);
    const [exchangeDraft, setExchangeDraft] = useState(EMPTY_TRANSFERS);
    const resultsRef = useRef<HTMLHeadingElement>(null);

    const commandPending = commandState === "sent" || commandState === "awaiting" || commandState === "recovering";
    const hand = getHandInteraction(observation);
    const handInteraction = commandPending ? { ...hand, canPlay: false } : hand;
    const decisionKind = getTableDecision(observation);
    const isExchanging = decisionKind === "exchange";
    const canExchange = isExchanging && !presenting && !commandPending;
    const recipientIds = observation.actions.exchangeRecipients;
    const transfers = isExchanging ? exchangeDraft.filter(({ recipientId, card }) => recipientIds.includes(recipientId) && observation.hand.some(handCard => getCardId(handCard) === getCardId(card))) : EMPTY_TRANSFERS;
    const assignedCardIds = new Set(transfers.map(({ card }) => getCardId(card)));
    const remainingRecipientIds = recipientIds.filter(recipientId => !transfers.some(transfer => transfer.recipientId === recipientId));

    const activeSelection = selection?.observation === observation ? selection : null;
    const selectedCardId = activeSelection?.kind === "card" ? activeSelection.cardId : null;
    const selectedTransfer = activeSelection?.kind === "undo" ? transfers.find(({ card }) => getCardId(card) === activeSelection.cardId) : undefined;
    const actionCardId = selectedTransfer === undefined ? selectedCardId : getCardId(selectedTransfer.card);
    const selectedCard = observation.hand.find(card => getCardId(card) === selectedCardId) ?? null;
    const canTransferSelected = canExchange && selectedCardId !== null && selectedCard !== null && !assignedCardIds.has(selectedCardId);
    const canPlaySelected = handInteraction.canPlay && selectedCard !== null && (handInteraction.legalCardIds?.has(getCardId(selectedCard)) ?? true);
    const canDeclareSelected = canPlaySelected && selectedCardId !== null && handInteraction.marriageCardIds?.has(selectedCardId) === true;
    const marriageBonus = canDeclareSelected ? (selectedCard.rank === RANKS.ACE ? MARRIAGE_ACE_POINTS : getMarriagePoints(selectedCard.suit)) : null;

    const phaseName = getPhaseName(observation.phase, language);
    const maxCutCount = observation.actions.maxCutCount;

    const players = getTablePlayers(observation, game.getBotId, language, offline);
    const seatLabel = "send" in controller ? t("player", { number: observation.playerId + 1 }) : null;
    const isHumanReviewing = observation.handReviewPlayerId === observation.playerId;
    const humanPlayer = players.find(player => player.isHuman);

    const needsInput = !commandPending && (decisionKind !== null || handInteraction.canPlay || isHumanReviewing || maxCutCount !== null);
    const tabTitle = seatLabel && [needsInput && t("duelYourTurn"), seatLabel, "Thousand"].filter(Boolean).join(" · ");
    useEffect(() => {
        if (tabTitle)
            document.title = tabTitle;
    }, [tabTitle]);

    useLayoutEffect(() => {
        if (gameplay.training && !paused && !presenting && !seenLessons.has(observation.phase))
            setLesson(observation.phase);
    }, [gameplay.training, paused, presenting, observation.phase, seenLessons]);

    function finishLesson(): void {
        seenLessons.add(observation.phase);
        setLesson(null);
    }

    useEffect(() => {
        if (observation.phase === GAME_PHASES.FINISHED)
            onFinished?.(observation);
    }, [observation, onFinished]);

    useLayoutEffect(() => {
        setExchangeDraft(EMPTY_TRANSFERS);
    }, [controller, isExchanging, observation.dealAttempt]);

    useLayoutEffect(() => {
        if (!paused && lesson === null)
            resultsRef.current?.focus();
    }, [observation.phase, paused, lesson]);

    useLayoutEffect(() => {
        if (resultsRef.current !== null)
            return;

        // (!) A phase change can remove the focused control.
        // (!) Смена фазы может убрать элемент, на котором был фокус.
        const focused = document.activeElement;
        if (focused !== document.body && focused !== document.documentElement && focused !== null && !focused.matches(":disabled") && (focused !== tableRef.current || handInteraction.canPlay || canExchange))
            return;

        const table = tableRef.current;
        if (table?.querySelector("dialog[open]"))
            return;

        const action = table?.querySelector<HTMLElement>(".cut-controls select")
            ?? table?.querySelector<HTMLElement>(".center-actions:not([inert]) button:not(:disabled), .next-round-button");
        (action ?? table)?.focus({ preventScroll: true });
    }, [observation, presenting, handInteraction.canPlay, canExchange, exchangeDraft, paused, lesson]);

    useLayoutEffect(() => {
        if (error !== null)
        {
            cancelEffects();
            cancelScores();
            return;
        }

        try { showEffects(observation.dealAttempt, revealCutScore); }
        catch { cancelEffects(); }
        try { showScores(observation); }
        catch { cancelScores(); }
    }, [observation, error, showEffects, cancelEffects, showScores, cancelScores, revealCutScore]);

    // ##############
    // Automatic action presentation.
    // Отображение автоматического действия.
    // ##############

    // ##############
    // Card selection.
    // Выбор карты.
    // ##############

    function selectCard(card: Card, keepSelected: boolean = false): void {
        const cardId = getCardId(card);

        if (handInteraction.canPlay || (canExchange && !assignedCardIds.has(cardId)))
            setSelection(selectedCardId === cardId && !keepSelected ? null : { observation, cardId, kind: "card" });
    }

    function selectAssignedCard(card: Card, keepSelected: boolean = false): void {
        const cardId = getCardId(card);
        if (canExchange && assignedCardIds.has(cardId))
            setSelection(actionCardId === cardId && !keepSelected ? null : { observation, cardId, kind: "undo" });
    }

    function confirmCard(declareMarriage: boolean): void {
        if (selectedCard !== null && canPlaySelected && (!declareMarriage || canDeclareSelected))
            game.play(selectedCard, declareMarriage);
    }

    function assignCard(recipientId: number): void {
        if (!canTransferSelected || selectedCard === null || !remainingRecipientIds.includes(recipientId))
            return;

        const next = [...transfers, { recipientId, card: selectedCard }];
        setSelection(null);
        // Keep only intermediate assignments so a rejected final command can be corrected.
        // Храним только промежуточные назначения, чтобы после отказа можно было исправить обмен.
        if (next.length === recipientIds.length)
            game.exchange(next);
        else
            setExchangeDraft(next);
    }

    function assignCardAtRandom(): void {
        if (remainingRecipientIds.length === 0)
            return;

        const index = remainingRecipientIds.length === 1 ? 0 : Math.floor(crypto.getRandomValues(new Uint32Array(1))[0] / 2 ** 32 * remainingRecipientIds.length);
        assignCard(remainingRecipientIds[index]);
    }

    function undoTransfer(recipientId: number): void {
        if (canExchange)
        {
            if (selectedTransfer?.recipientId === recipientId)
                setSelection(null);

            setExchangeDraft(transfers.filter(transfer => transfer.recipientId !== recipientId));
        }
    }

    function handleTableKey(event: KeyboardEvent<HTMLElement>): void {
        if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey || event.nativeEvent.isComposing)
            return;

        if (event.repeat && event.key === " " && event.target instanceof HTMLButtonElement)
            event.preventDefault();

        const target = event.target instanceof Element ? event.target : null;
        if (event.currentTarget.querySelector("dialog[open]") !== null || target?.closest("input, select, textarea, [contenteditable], [role=combobox], [role=spinbutton]"))
            return;

        const inHand = target !== null && target.closest(".hand-zone") !== null;
        if (event.key === "ArrowUp" && !inHand && (handInteraction.canPlay || canExchange))
        {
            const first = event.currentTarget.querySelector<HTMLButtonElement>(".hand-slot:not(:disabled, [data-assigned='true'])");
            if (first !== null)
            {
                event.preventDefault();
                if (!event.repeat) first.focus();
            }
            return;
        }

        if (actionCardId === null)
            return;

        if (event.key === "Escape" || (event.key === "ArrowDown" && inHand))
        {
            event.preventDefault();

            if (!event.repeat)
            {
                if (target?.closest(".card-actions, .seat-transfer-target"))
                    event.currentTarget.querySelector<HTMLButtonElement>(".hand-slot[aria-pressed=true]")?.focus();

                setSelection(null);
            }
        }
    }

    // ##############
    // Game session navigation.
    // Навигация игровой сессии.
    // ##############

    function exitGame(event: MouseEvent<HTMLButtonElement>): void {
        const active = observation.phase !== GAME_PHASES.WAITING && observation.phase !== GAME_PHASES.FINISHED;
        // Keyboard activation and shortcut clicks have a click count of zero.
        // При активации с клавиатуры или через шорткат счётчик кликов равен нулю.
        if ((!active && event.detail > 0) || window.confirm(t(active ? ("send" in controller ? "confirmLeaveDuel" : "confirmExit") : "confirmReturnToMenu")))
            onExit();
    }

    function handleCutKey(event: KeyboardEvent<HTMLDivElement>): void {
        if (maxCutCount === null || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey || event.nativeEvent.isComposing)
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
        switch (automaticAction) {
            case "cut":
                return t("activityCut");

            case "deal":
                return t("dealingCards");

            case "handReview":
                return t("activityReviewHand");

            case "challenge":
                return t("activityChallenge");

            case "bid":
                return t("activityBid");

            case "exchange":
                return t(observation.selectedTalonIndex === null ? "activityTakeTalon" : "activityExchange");

            case "contract":
                return t("activityContract");

            case "resignation":
                return t("activityResignation");

            case "play":
                return t("activityPlay");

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

    const alerts = (
        <>
            <GameNotices notices={notices} players={players}/>
            {lesson !== null && (
                <ModalDialog id="training-lesson" title={phaseName} open>
                    <p>{t(LESSONS[lesson])}</p>
                    <div className="center-actions"><button type="button" className="primary-table-action" data-modal-initial-focus="" onClick={finishLesson}>{t("gotIt")}</button></div>
                </ModalDialog>
            )}
        </>
    );
    if (observation.phase === GAME_PHASES.FINISHED)
        return (<GameResults getBotId={game.getBotId} overlays={alerts} headingRef={resultsRef} tableRef={tableRef} observation={observation} players={players} allowMarriageHighlights={handInteraction.allowMarriageHighlights} onPreferencesOpenChange={setPreferencesOpen} onReplay={onReplay} onExit={exitGame}/>);

    const toolbar = (
        <>
            <button type="button" className="exit-trigger" aria-label={t("exit")} title={t("exit")} aria-keyshortcuts={accessibility.enableLetterShortcuts ? "Q" : undefined} onClick={exitGame}><Icon name="exit"/><span>{t("exit")}<KeyHint keyName="Q"/></span></button>
            <button type="button" className="round-history-trigger" aria-label={t("roundHistory")} title={t("roundHistory")} aria-haspopup="dialog" aria-controls="round-history" onClick={() => setPanel("history")}><Icon name="history"/><span>{t("roundHistory")}</span></button>
        </>
    );

    const tableStatus = (
        <div className="table-status">
            <div className="table-phase">{seatLabel && <>{seatLabel} · </>}{t("roundNumber", { number: observation.roundNumber })} · {phaseName}</div>
            {deadline !== undefined && <RoomCountdown deadline={deadline}/>}
            {commandPending && <strong role="status">{t("duelCommandPending")}</strong>}
            {commandState === "rejected" && <strong role="alert">{t("duelCommandRejected")}</strong>}
            {handInteraction.dangerZone && (<strong className="danger-zone-label"><span aria-hidden="true">⚠</span> {t("dangerActive")}</strong>)}
        </div>
    );

    const automaticStatus = getAutomaticStatus();
    const automaticPlayerId = getAutomaticPlayerId(automaticAction, observation);
    const status = automaticStatus === null ? null : (
        <div className="automatic-status" role={automaticPlayerId === null ? "status" : undefined}>
            <ThinkingIndicator/>
            <span>{automaticStatus}</span>
        </div>
    );
    const playerActivity = automaticPlayerId === null ? null : { playerId: automaticPlayerId, status };
    const errorMessage = error !== null && (<div className="game-error" role="alert">{t("gameError")}</div>);
    const centerStatus = (
        <>
            {automaticPlayerId === null && status}
            {decisionKind === null && errorMessage}
        </>
    );

    const handRedealReasons = observation.actions.canRequestRedeal ? getHandRedealReasons(observation.hand, observation.players.length) : null;
    const reviewActions = (
        <>
            {handRedealReasons === null ? (
                <button type="button" className="primary-table-action" aria-keyshortcuts="Enter" onClick={() => game.reviewHand(false)}>{t("continue")}<KeyHint keyName="Enter"/></button>
            ) : (
                <div className="redeal-action">
                    <button type="button" className="primary-table-action" data-modal-initial-focus="" aria-keyshortcuts="Enter" aria-describedby="hand-redeal-reasons" onClick={() => game.reviewHand(true)}>{t("redeal")}<KeyHint keyName="Enter"/></button>
                    <small className="redeal-reasons" id="hand-redeal-reasons">
                        {handRedealReasons.lowPoints && (<span>{t("handRedealPoints", { points: handRedealReasons.points, min: handRedealReasons.minPoints })}</span>)}
                        {handRedealReasons.fourNines && (<span>{t("handRedealNines")}</span>)}
                        {handRedealReasons.fourJacks && (<span>{t("handRedealJacks")}</span>)}
                    </small>
                    <button type="button" onClick={() => game.reviewHand(false)}>{t("continueAnyway")}</button>
                </div>
            )}
            {observation.rules.allowRedeal && observation.rules.enableBananas && (<span className="banana-status"><span aria-hidden="true">🍌</span> {t("bananasRemaining")} · {humanPlayer?.bananasRemaining ?? 0}</span>)}
        </>
    );

    function tip(key: MessageKey): ReactElement | null {
        return gameplay.training ? (<aside className="training-tip" aria-label={t("training")}>{t(key)}</aside>) : null;
    }

    const centerActions = (
        <div className="center-actions" inert={dealing || commandPending} data-deal-review={dealing || undefined}>
            {observation.phase === GAME_PHASES.WAITING && (<button type="button" className="primary-table-action" aria-keyshortcuts="Enter" onClick={game.start}>{t("startGame")}<KeyHint keyName="Enter" stacked/></button>)}

            {maxCutCount !== null && tip("tipCut")}
            {handInteraction.canPlay && tip(handInteraction.dangerZone ? "tipDanger" : observation.currentTrick.length ? "tipPlay" : "tipLead")}
            {maxCutCount !== null && (
                <div className="cut-controls" onKeyDown={handleCutKey}>
                    <select aria-label={t("cutCount")} aria-keyshortcuts="ArrowUp ArrowDown Enter" value={Math.min(cutCount, maxCutCount)} onChange={event => setCutCount(Number(event.target.value))}>
                        {Array.from({ length: maxCutCount }, (_, index) => index + 1).map(count => (<option key={count} value={count}>{count}</option>))}
                    </select>
                    <button type="button" className="primary-table-action" aria-keyshortcuts="Enter" onClick={() => game.cut(Math.min(cutCount, maxCutCount))}>{t(observation.lastCut?.outcome === 1 ? "cutAgain" : "cutDeck")}<KeyHint keyName="Enter" stacked/></button>
                </div>
            )}

            {isHumanReviewing && decisionKind !== "review" && (
                <>
                    <span className="review-caption">{t("reviewHand")}</span>
                    {reviewActions}
                </>
            )}
        </div>
    );

    const showTableNotices = observation.phase === GAME_PHASES.BIDDING || observation.lastChallenge !== null || observation.phase === GAME_PHASES.EXCHANGING || observation.phase === GAME_PHASES.CONTRACT || observation.contract?.resigned === true;
    const secondaryActions = showTableNotices && (
        <div className="game-controls table-notices">
            <BiddingControls observation={observation} players={players} onRaise={game.raise} onPass={game.pass} onChallenge={game.challenge}/>

            {observation.phase === GAME_PHASES.EXCHANGING && (<ExchangeControls observation={observation} players={players}/>)}

            {(observation.phase === GAME_PHASES.CONTRACT || (observation.contract?.resigned && observation.roundResult === null)) && (<ContractControls observation={observation} players={players} onOrder={game.order} onResignation={game.reviewResignation}/>)}
        </div>
    );

    function getDecision() {
        switch (decisionKind) {
            case "bid":
            case "challenge":
                return { kind: decisionKind, title: t(decisionKind === "bid" ? "phaseBidding" : "challengePrompt"), content: <BiddingControls observation={observation} players={players} decision={decisionKind} onRaise={game.raise} onPass={game.pass} onChallenge={game.challenge}/> };
            case "take":
                return observation.bidding === null ? null : { kind: decisionKind, title: t("youWonBidding", { amount: observation.bidding.currentBid }), content: <ExchangeControls observation={observation} players={players} onTake={game.take}/> };
            case "contract":
            case "resignation":
                return { kind: decisionKind, title: t(decisionKind === "contract" ? "finalContract" : "resignationDecision"), content: <ContractControls observation={observation} players={players} interactive onOrder={game.order} onResignation={game.reviewResignation}/> };
            case "review":
                return { kind: decisionKind, title: t("reviewHand"), content: <div className="center-actions">{reviewActions}</div> };
            default:
                return null;
        }
    }

    const historyDialog = panel === "history" && (
        <ModalDialog id="round-history" title={t("roundHistory")} className="history-modal" open onDismiss={() => setPanel(null)} closeLabel={t("closeRoundHistory")} closeShortcut={accessibility.enableLetterShortcuts ? "Q" : undefined}>
            <CurrentRoundHistory observation={observation} getBotId={game.getBotId}/>
        </ModalDialog>
    );
    const rulesDialog = panel === "rules" && (<GameRules tableSize={observation.players.length} onBack={() => setPanel(null)}/>);
    const decision = paused || presenting || lesson !== null || commandPending ? null : getDecision();
    const decisionTip = decisionKind === null ? null : tip(DECISION_TIPS[decisionKind]);

    const showRandomHint = canTransferSelected && remainingRecipientIds.length > 1;
    const exchange = canExchange ? {
        remainingRecipientIds,
        transfers,
        onAssign: canTransferSelected ? assignCard : undefined,
        onRandom: assignCardAtRandom,
        onUndo: undoTransfer,
        onSelectAssigned: selectAssignedCard,
        guide: (
            <section className="exchange-guide scroll-panel" aria-label={t("phaseExchanging")}>
                {decisionTip}
                <div role="status">
                    <strong>{t(canTransferSelected ? "exchangeChooseRecipient" : "exchangeChooseCard")}</strong>
                    <span>{t("exchangeRemaining", { count: remainingRecipientIds.length })}</span>
                </div>
                {showRandomHint && (<small id="exchange-random-hint">{t("exchangeRandomHint")}</small>)}
                {errorMessage}
                {transfers.length === 0 && observation.actions.canRequestTalonRedeal && (
                    <div className="redeal-action">
                        <button type="button" className="exchange-redeal primary-table-action" aria-describedby="talon-redeal-reason" onClick={game.redealTalon}>{t("talonRedeal")}</button>
                        <small className="redeal-reasons" id="talon-redeal-reason">{t("talonRedealPoints", { points: getCardsPoints(observation.visibleTalon), min: MIN_TALON_POINTS })}</small>
                    </div>
                )}
            </section>
        )
    } : null;

    const cardActions = commandPending ? null : selectedTransfer !== undefined ? (
        <div className="card-actions">
            <button type="button" className="exchange-undo" onClick={() => {
                tableRef.current?.querySelector<HTMLButtonElement>(".hand-slot[data-assigned='true'][aria-pressed='true']")?.focus({ preventScroll: true });
                undoTransfer(selectedTransfer.recipientId);
            }}>{t("undoTransfer")}</button>
        </div>
    ) : canTransferSelected ? (
        <div className="card-actions">
            <button type="button" className="primary-table-action exchange-transfer" aria-keyshortcuts="Enter" aria-describedby={showRandomHint ? "exchange-random-hint" : undefined} onClick={assignCardAtRandom}>{t("transferCard")}<KeyHint keyName="Enter" stacked/></button>
        </div>
    ) : canPlaySelected && (
        <div className="card-actions">
            <button type="button" className="primary-table-action" aria-keyshortcuts="Enter" onClick={() => confirmCard(canDeclareSelected)}>
                {marriageBonus === null ? t("playCard") : <>{t("playAndDeclareMarriage")} <span className="marriage-action-bonus">(+{marriageBonus})</span></>}
                <KeyHint keyName="Enter" stacked/>
            </button>
            {canDeclareSelected && (<button type="button" aria-keyshortcuts={accessibility.enableLetterShortcuts ? "P" : undefined} onClick={() => confirmCard(false)}>{t("playCardOnly")}<KeyHint keyName="P"/></button>)}
        </div>
    );

    const roundResults = observation.roundResult !== null && (
        <div className="game-controls round-controls scroll-panel" inert={commandPending}>
            <ScoringControls observation={observation} players={players} onNextRound={game.start}/>
        </div>
    );

    return (<GameTable observation={observation} players={players} tableRef={tableRef} handInteraction={handInteraction} dealing={dealing} showTakenTalon={showTakenTalon} actionCardId={actionCardId} canDeclareSelected={canDeclareSelected} onSelectCard={selectCard} onConfirmCard={confirmCard} onKeyDown={handleTableKey} onScrollCapture={cancelEffects} toolbar={toolbar} onOpenRules={() => setPanel("rules")} tableStatus={tableStatus} decision={decision === null ? null : { ...decision, content: <>{errorMessage}{decisionTip}{decision.content}</> }} overlays={<>{historyDialog}{rulesDialog}{alerts}</>} onPreferencesOpenChange={setPreferencesOpen} playerActivity={playerActivity} activityPaused={paused || lesson !== null || presenting || error !== null} centerStatus={centerStatus} centerActions={centerActions} secondaryActions={secondaryActions} cardActions={cardActions} exchange={exchange} roundResults={roundResults}/>);
}
