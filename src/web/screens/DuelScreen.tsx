import { useEffect, useRef, useState } from "react";
import type { ReactElement } from "react";
import type { GamePhase } from "thousand-game";
import type { GameAudioOutput } from "../audio/useGameAudio.ts";
import { connectDuel, initialDuel, ONLINE } from "../game/duel.ts";
import type { DuelCommandState, DuelLaunch, DuelView, JoinOptions } from "../game/duel.ts";
import { DEFAULT_ROOM_APPEARANCE } from "../../multiplayer/protocol.ts";
import type { BackgroundPreview, Lobby, RoomAppearance } from "../../multiplayer/protocol.ts";
import type { AccountInfo } from "../../multiplayer/profile.ts";
import { useTranslation } from "../locale-context.ts";
import { ScreenFrame } from "./ScreenFrame.tsx";
import { RoomCountdown } from "../components/RoomCountdown.tsx";
import { GameScreen } from "./GameScreen.tsx";
import { RoomBackgroundContext } from "../preferences/RoomBackground.tsx";
import { RoomSetup } from "./RoomSetup.tsx";

function WaitingRoom({ lobby, offline, deadline }: { lobby: Lobby; offline: readonly number[]; deadline?: number }): ReactElement {
    const { t } = useTranslation();
    const field = useRef<HTMLInputElement>(null);
    const [copied, setCopied] = useState<"roomCopy" | "roomCopied" | "roomSelect">("roomCopy");
    const local = lobby.invite.startsWith("#");
    const link = new URL(lobby.invite, location.href);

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
            <strong role="status">{t("duelWaiting")} <span>{lobby.players.filter(Boolean).length}/{lobby.count}</span></strong>
            {deadline !== undefined && <RoomCountdown deadline={deadline}/>}
            <div className="duel-seats">
                {lobby.players.map((member, index) => (
                    <div key={index} data-free={!member} data-offline={offline.includes(index) || undefined}>
                        <span>{member?.photo ? <img src={member.photo} referrerPolicy="no-referrer" alt=""/> : member?.avatar ?? index + 1}</span>
                        <section>
                            {member?.nickname ?? t("duelOpenSeat")}{index === lobby.seat && <small>{t("you")}</small>}
                            {offline.includes(index) && <strong className="room-offline" role="status">{t("roomOffline")}</strong>}
                        </section>
                    </div>
                ))}
            </div>
            <p>{t(local ? "localOnly" : ONLINE ? "onlineInstructions" : "duelInstructions")}</p>
            <div className="room-link">
                <input ref={field} aria-label={t("roomLink")} value={link.href} readOnly onFocus={event => event.target.select()}/>
                <button className="setup-button primary" type="button" onClick={() => void copy()}>{t(copied)}</button>
            </div>
        </div>
    );
}

export function DuelScreen({ launch, gameAudio, onIdentity, onBack }: { launch: DuelLaunch; gameAudio: GameAudioOutput; onIdentity: (info: AccountInfo) => void; onBack: () => void }): ReactElement {
    const { t } = useTranslation();
    const [view, setView] = useState<DuelView>({ kind: "connecting" });
    const [commandState, setCommandState] = useState<DuelCommandState>("ready");
    const [presence, setPresence] = useState<{ offline: readonly number[]; deadline?: number }>({ offline: [] });
    const [room, setRoom] = useState<{ appearance: RoomAppearance; rejected: boolean }>({ appearance: DEFAULT_ROOM_APPEARANCE, rejected: false });
    const [preview, setPreview] = useState<BackgroundPreview>();
    const [hidden, setHidden] = useState(false);
    const [seenLessons] = useState(() => new Set<GamePhase>());
    const connection = useRef<ReturnType<typeof connectDuel> | null>(null);
    const [options, setOptions] = useState<JoinOptions | null>(() => {
        if (launch.kind === "resume" || launch.kind === "transfer") return launch;
        return null;
    });

    useEffect(() => {
        if (!options) return;
        const session = connectDuel(options, setView, ({ offline, remainingMs }) => {
            setPresence({ offline, deadline: offline.length ? Date.now() + remainingMs : undefined });
        }, (appearance, rejected = false) => {
            setPreview(undefined);
            setRoom(previous => ({
                appearance: appearance.background === "uploaded" && !appearance.jpeg ? { ...appearance, jpeg: previous.appearance.jpeg } : appearance,
                rejected
            }));
        }, setCommandState);
        connection.current = session;
        return () => session.disconnect();
    }, [options]);

    const title = view.kind === "playing" ? null : t("localDuel");
    useEffect(() => {
        if (title)
            document.title = title + " · Thousand";
    }, [title]);

    function leave(): void {
        if (view.kind === "reconnecting" || view.kind === "auth")
            connection.current?.disconnect();
        else
            connection.current?.leave();
        history.replaceState(null, "", location.pathname);
        onBack();
    }

    if (view.kind === "playing") {
        const { controller } = view;
        return (
            <RoomBackgroundContext.Provider value={{ ...room, host: controller.humanPlayerId === 0, hidden, setHidden, preview, setPreview, change: controller.changeAppearance }}>
                <GameScreen key={controller.sessionId} controller={controller} commandState={commandState} offline={presence.offline} deadline={presence.deadline} gameAudio={gameAudio} seenLessons={seenLessons} onExit={leave}/>
            </RoomBackgroundContext.Provider>
        );
    }

    const saved = view.kind === "auth" ? initialDuel() : null;
    const resume = saved?.kind === "resume" ? saved : undefined;
    const issue = view.kind === "auth" ? (resume ? "roomAuth" : "roomSignIn") : view.kind === "taken" ? "roomBusy" : view.kind === "invalid" ? "roomInvalid" : undefined;
    const status = view.kind === "closed" ? "duelClosed" : view.kind === "replaced" ? "roomReplaced" : view.kind === "unavailable" ? "duelUnavailable" : view.kind === "reconnecting" ? "duelReconnecting" : "duelConnecting";

    return (
        <ScreenFrame title={t("localDuel")} wide={false} showPreferences={view.kind !== "reconnecting"} onBack={leave} primaryAction={view.kind === "reconnecting" && <button className="setup-button primary" type="button" onClick={() => connection.current?.retry()}>{t("duelRetry")}</button>}>
            {!options || issue ? <RoomSetup onIdentity={onIdentity} resume={resume} previous={options?.kind === "resume" ? null : options} invite={"invite" in launch ? launch.invite : undefined} issue={issue} enter={value => { setView({ kind: "connecting" }); setOptions(value); }}/>
                : view.kind === "waiting" ? <WaitingRoom lobby={view.lobby} {...presence}/> : <strong role="status">{t(status)}</strong>}
            {view.kind === "unavailable" && <button className="setup-button primary" type="button" onClick={() => location.reload()}>{t("duelReconnect")}</button>}
        </ScreenFrame>
    );
}
