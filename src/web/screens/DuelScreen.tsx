import { useEffect, useRef, useState } from "react";
import type { ReactElement } from "react";
import type { GamePhase } from "thousand-game";
import type { GameAudioOutput } from "../audio/useGameAudio.ts";
import { connectDuel } from "../game/duel.ts";
import type { DuelLaunch, DuelView, JoinOptions } from "../game/duel.ts";
import type { Lobby } from "../../multiplayer/protocol.ts";
import { useTranslation } from "../locale-context.ts";
import { ScreenFrame } from "./ScreenFrame.tsx";
import { GameScreen } from "./GameScreen.tsx";
import { RoomSetup, guestName } from "./RoomSetup.tsx";

function WaitingRoom({ lobby }: { lobby: Lobby }): ReactElement {
    const { t } = useTranslation();
    const field = useRef<HTMLInputElement>(null);
    const [copied, setCopied] = useState<"roomCopy" | "roomCopied" | "roomSelect">("roomCopy");
    const local = lobby.invite.startsWith("#");
    const link = new URL(lobby.invite, location.href);
    const quick = link.hash.replace("#room=", "#quick=");

    async function copy(): Promise<void> {
        try {
            await navigator.clipboard.writeText(link.href);
            setCopied("roomCopied");
        } catch {
            field.current?.focus();
            field.current?.select();
            setCopied("roomSelect");
        }
    }

    return (
        <div className="duel-lobby">
            <strong role="status">{t("duelWaiting")} · {lobby.players.filter(Boolean).length}/{lobby.count}</strong>
            <div className="duel-seats">
                {lobby.players.map((member, index) => (
                    <div key={index} data-free={!member}>
                        <span>{member?.photo ? <img src={member.photo} referrerPolicy="no-referrer" alt=""/> : member?.avatar ?? index + 1}</span>
                        {member?.nickname ?? t("duelOpenSeat")}{index === lobby.seat && " · " + t("you")}
                    </div>
                ))}
            </div>
            <p>{t(local ? "localOnly" : "duelInstructions")}</p>
            <div className="room-link">
                <input ref={field} aria-label={t("roomLink")} value={link.href} readOnly onFocus={event => event.target.select()}/>
                <button className="setup-button primary" type="button" onClick={() => void copy()}>{t(copied)}</button>
            </div>
            <button className="setup-button" type="button" aria-keyshortcuts="Enter" onClick={() => window.open(quick, "_blank", "noopener,noreferrer")}>{t(lobby.count === 2 ? "openSecondTab" : "extraTab")}</button>
        </div>
    );
}

export function DuelScreen({ launch, gameAudio, onBack }: { launch: DuelLaunch; gameAudio: GameAudioOutput; onBack: () => void }): ReactElement {
    const { t } = useTranslation();
    const [view, setView] = useState<DuelView>({ kind: "connecting" });
    const [seenLessons] = useState(() => new Set<GamePhase>());
    const connection = useRef<ReturnType<typeof connectDuel> | null>(null);
    const [options, setOptions] = useState<JoinOptions | null>(() => {
        if (launch.kind === "resume") return launch;
        if (launch.kind === "quick") return { kind: "join", invite: launch.invite, account: false, nickname: guestName(), avatar: "♠" };
        return null;
    });

    useEffect(() => {
        if (!options) return;
        const session = connectDuel(options, setView);
        connection.current = session;
        return () => session.disconnect();
    }, [options]);

    const title = view.kind === "playing" ? null : t("localDuel");
    useEffect(() => {
        if (title)
            document.title = title + " · Thousand";
    }, [title]);

    function leave(): void {
        connection.current?.leave();
        history.replaceState(null, "", location.pathname);
        onBack();
    }

    if (view.kind === "playing")
        return (<GameScreen key={view.controller.sessionId} controller={view.controller} gameAudio={gameAudio} seenLessons={seenLessons} onExit={leave}/>);

    const issue = view.kind === "taken" ? "roomTaken" : view.kind === "invalid" ? "roomInvalid" : undefined;
    const status = view.kind === "closed" ? "duelClosed" : view.kind === "replaced" ? "roomReplaced" : view.kind === "unavailable" ? "duelUnavailable" : "duelConnecting";

    return (
        <ScreenFrame title={t("localDuel")} subtitle={t("localDuelSubtitle")} wide={false} onBack={leave}>
            {!options || issue ? <RoomSetup previous={options?.kind === "resume" ? null : options} invite={"invite" in launch ? launch.invite : undefined} issue={issue} enter={value => { setView({ kind: "connecting" }); setOptions(value); }}/>
                : view.kind === "waiting" ? <WaitingRoom lobby={view.lobby}/> : <strong role="status">{t(status)}</strong>}
            {view.kind === "unavailable" && <button className="setup-button primary" type="button" onClick={() => location.reload()}>{t("duelReconnect")}</button>}
        </ScreenFrame>
    );
}
