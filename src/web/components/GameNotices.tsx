import { useEffect, useState } from "react";
import type { ReactElement } from "react";

import { BOLT_PENALTY_LIMIT, PENALTY_POINTS } from "thousand-game";
import type { GameEventBatch, GameNotice } from "../game/events.ts";
import type { TablePlayer } from "../game/table-model.ts";
import type { MessageKey } from "../i18n.ts";
import { useTranslation } from "../locale-context.ts";
import { NOTICE_DURATION } from "../timing.ts";
import { ModalDialog } from "./ModalDialog.tsx";

const MESSAGES: Record<GameNotice["kind"], MessageKey> = {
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

export function NoticeLine({ item, name }: { readonly item: GameNotice; readonly name: string }): ReactElement {
    const { t } = useTranslation();
    const icon = item.kind === "banana" ? "🍌" : item.kind === "bolt" ? "🔩" : "🧾";

    return (<span className="notice-line"><span aria-hidden="true">{icon}</span><span><strong>{name}</strong> · {t(MESSAGES[item.kind], { value: item.value, limit: BOLT_PENALTY_LIMIT })}</span></span>);
}

// (!) A fresh batch can require attention. Reading the history never replays it.
// (!) Внимания требует только новое событие. Чтение истории его не повторяет.
export function useGameNotices(playerId: number) {
    const [items, setItems] = useState<readonly GameNotice[]>([]);
    const personal = items.find(item => item.playerId === playerId && (item.kind === "banana" || item.kind === "bolt"));

    function receive({ notices }: GameEventBatch): void {
        if (notices?.length && !document.hidden)
            setItems(notices);
    }

    useEffect(() => {
        if (items.length === 0 || personal)
            return;

        const timer = window.setTimeout(() => setItems([]), NOTICE_DURATION);
        return () => window.clearTimeout(timer);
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
