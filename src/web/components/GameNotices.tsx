import { useEffect, useState } from "react";
import type { ReactElement } from "react";

import { BOLT_PENALTY_LIMIT, PENALTY_POINTS, SUITS } from "thousand-game";
import { isAlert, isPersonalNotice } from "../game/events.ts";
import type { GameEventBatch, GameNotice } from "../game/events.ts";
import type { TablePlayer } from "../game/table-model.ts";
import type { MessageKey } from "../i18n.ts";
import { useTranslation } from "../locale-context.ts";
import { NOTICE_DURATION } from "../timing.ts";
import { Icon } from "../PlayingCard.tsx";
import { toVisualSuit } from "../game/card-adapter.ts";
import { ModalDialog } from "./ModalDialog.tsx";

const MESSAGES: Record<GameNotice["kind"], MessageKey> = {
    attempt: "logAttempt",
    cut: "logCut",
    cutRetry: "logCutRetry",
    dealerChange: "logDealerChange",
    dealt: "logDealt",
    handRedeal: "logHandRedeal",
    talonRedeal: "logTalonRedeal",
    opening: "logOpening",
    bid: "logBid",
    pass: "logPass",
    challenge: "logChallenge",
    justified: "logJustified",
    talon: "logTalon",
    exchange: "logExchange",
    contract: "logContract",
    resignation: "logResignation",
    marriage: "logMarriage",
    aceMarriage: "logAceMarriage",
    trump: "logTrump",
    trick: "logTrick",
    remainingTalon: "logRemainingTalon",
    enteredBarrel: "logEnteredBarrel",
    staysOnBarrel: "logStaysOnBarrel",
    scoreReset: "logScoreReset",
    victory: "logVictory",
    banana: "noticeBanana",
    bolt: "noticeBolt",
    bolts: "noticeBolts",
    jacks: "noticeJacks",
    nines: "noticeNines",
    foreignTrump: "noticeForeignTrump",
    followSuit: "noticeFollowSuit",
    mustTrump: "noticeMustTrump",
    mustBeat: "noticeMustBeat",
    bluff: "noticeBluff",
    barrel: "noticeBarrel",
    simultaneous: "noticeSimultaneous"
};

function noticeIcon(kind: GameNotice["kind"]): ReactElement | string {
    switch (kind) {
        case "attempt": case "cut": case "cutRetry": case "dealerChange": case "dealt": case "handRedeal": case "talonRedeal": case "talon": case "remainingTalon": case "exchange":
            return <Icon name="gameDealer"/>;
        case "opening": case "bid": case "pass": case "challenge": case "justified": case "bluff":
            return <Icon name="gameBidLeader"/>;
        case "contract": case "resignation": case "trick": case "victory":
            return <Icon name="gameContractor"/>;
        case "marriage": case "aceMarriage": case "trump":
            return <Icon name="gameMarriage"/>;
        case "banana": return "🍌";
        case "bolt": case "bolts": return "🔩";
        default: return "🧾";
    }
}

export function NoticeLine({ item, name, ownAlert = false }: { readonly item: GameNotice; readonly name: string; readonly ownAlert?: boolean }): ReactElement {
    const { language, t } = useTranslation();
    const suit = item.kind === "trump" ? Object.values(SUITS).find(value => value === item.value) : undefined;
    const text = t(MESSAGES[item.kind], { value: item.value, limit: BOLT_PENALTY_LIMIT, suit: suit === undefined ? "" : toVisualSuit(suit, language).name });

    return (<span className="notice-line" data-own-alert={ownAlert || undefined}><span aria-hidden="true">{noticeIcon(item.kind)}</span><span><strong>{name}</strong> · {text}</span></span>);
}

// (!) A fresh batch can require attention. Reading the history never replays it.
// (!) Внимания требует только новое событие. Чтение истории его не повторяет.
export function useGameNotices(playerId: number) {
    const [items, setItems] = useState<readonly GameNotice[]>([]);
    const personal = items.find(item => isPersonalNotice(item, playerId));

    function receive({ notices }: GameEventBatch): void {
        const alerts = notices?.filter(isAlert);
        if (alerts?.length && (!document.hidden || alerts.some(item => isPersonalNotice(item, playerId))))
            setItems(alerts);
    }

    useEffect(() => {
        if (items.length === 0 || personal)
            return;

        const clear = (): void => setItems(current => current === items ? [] : current);
        const timer = window.setTimeout(clear, NOTICE_DURATION);
        document.addEventListener("visibilitychange", clear);
        return () => {
            window.clearTimeout(timer);
            document.removeEventListener("visibilitychange", clear);
        };
    }, [items, personal]);

    return { items, personal, receive, dismiss: () => setItems([]) };
}

export function GameNotices({ notices, players }: { readonly notices: ReturnType<typeof useGameNotices>; readonly players: readonly TablePlayer[] }): ReactElement | null {
    const { t } = useTranslation();
    const { items, personal, dismiss } = notices;
    if (!items.length)
        return null;

    const lines = items.map((item, index) => (<NoticeLine key={index} item={item} name={players.find(player => player.playerId === item.playerId)?.name ?? ""}/>));
    if (!personal)
        return (<div className="game-notices" role="status">{lines}</div>);

    return (
        <ModalDialog id="personal-notice" title={t(personal.kind === "banana" ? "bananaSpent" : "boltReceived")} open>
            {lines}
            <p>{t(personal.kind === "banana" ? "explainBanana" : "explainBolt", { limit: BOLT_PENALTY_LIMIT, points: PENALTY_POINTS })}</p>
            <div className="center-actions"><button type="button" className="primary-table-action" data-modal-initial-focus="" onClick={dismiss}>{t("gotIt")}</button></div>
        </ModalDialog>
    );
}
