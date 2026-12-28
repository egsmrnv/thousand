import type { GameRules } from "thousand-game";
import { DUEL_PATH, DUEL_VERSION } from "../../multiplayer/protocol.ts";
import type { DuelController, DuelMove, DuelSnapshot, Lobby, PlayerCommand, RoomMessage } from "../../multiplayer/protocol.ts";
import type { PublicProfile } from "../../multiplayer/profile.ts";

const STORAGE_KEY = "thousand.roomSeat.v2";
export const LOCAL_ACCOUNT = ["localhost", "127.0.0.1", "[::1]"].includes(location.hostname);
export const LOCAL_DUELS = import.meta.env.MODE === "lan" || (import.meta.env.DEV && LOCAL_ACCOUNT);

export type DuelLaunch = { kind: "setup" } | { kind: "join" | "quick"; invite: string } | { kind: "resume"; token: string };
export type JoinOptions = { kind: "resume"; token: string } | ({ account: boolean } & PublicProfile & ({ kind: "create"; count: number; rules: GameRules } | { kind: "join"; invite: string }));
export type DuelView = { kind: "connecting" | "closed" | "unavailable" | "taken" | "invalid" | "replaced" } | { kind: "waiting"; lobby: Lobby } | { kind: "playing"; controller: DuelController };

export function initialDuel(): DuelLaunch | null {
    if (!LOCAL_DUELS)
        return null;

    const invite = /^#(room|quick)=([a-f0-9-]+)$/.exec(location.hash);
    if (invite)
        return { kind: invite[1] === "quick" ? "quick" : "join", invite: invite[2] };
    if (location.hash === "#profile" || location.hash === "#auth-error")
        return { kind: "setup" };

    try {
        const token = sessionStorage.getItem(STORAGE_KEY);
        return token ? { kind: "resume", token } : null;
    } catch {
        return null;
    }
}

function rememberSeat(token: string | null): void {
    try {
        if (token === null)
            sessionStorage.removeItem(STORAGE_KEY);
        else
            sessionStorage.setItem(STORAGE_KEY, token);
    } catch {
        // Private storage may be unavailable. The open tab still owns its seat.
        // Если хранилище недоступно, место действует в открытой вкладке.
    }
}

// ##############
// Only confirmed snapshots drive React. A reconnect never repeats a command.
// React получает подтверждённые снимки. Переподключение не повторяет ход.
// ##############

export function connectDuel(launch: JoinOptions, show: (view: DuelView) => void) {
    let current: DuelSnapshot | undefined;
    let receive: ((snapshot: DuelSnapshot) => void) | undefined;
    let pendingRevision = -1;
    let stopped = false;
    const url = new URL(DUEL_PATH, location.href);
    url.protocol = location.protocol === "https:" ? "wss:" : "ws:";
    const socket = new WebSocket(url);

    function send(command: PlayerCommand): void {
        if (!current || stopped || socket.readyState !== WebSocket.OPEN || pendingRevision === current.revision)
            return;

        const commandId = Array.from(crypto.getRandomValues(new Uint32Array(4)), n => n.toString(16)).join("-");
        const move: DuelMove = { gameId: current.gameId, revision: current.revision, dealAttempt: current.observation.dealAttempt, commandId, command };
        pendingRevision = move.revision;
        socket.send(JSON.stringify({ kind: "move", protocol: DUEL_VERSION, move }));
    }

    function synchronize(snapshot: DuelSnapshot): void {
        if (current && (snapshot.gameId !== current.gameId || snapshot.observation.playerId !== current.observation.playerId || snapshot.revision < current.revision))
            return;

        const first = !current;
        current = snapshot;
        pendingRevision = -1;
        if (!first) {
            receive?.(snapshot);
            return;
        }

        show({ kind: "playing", controller: {
            sessionId: snapshot.gameId,
            humanPlayerId: snapshot.observation.playerId,
            getObservation: () => (current ?? snapshot).observation,
            getEventCursor: () => (current ?? snapshot).cursor,
            getBotId: () => undefined,
            send,
            subscribe(listener) {
                receive = listener;
                return () => { receive = undefined; };
            }
        } });
    }

    socket.onopen = () => socket.send(JSON.stringify({ protocol: DUEL_VERSION, ...launch }));
    socket.onclose = () => {
        if (!stopped)
            show({ kind: "unavailable" });
    };
    socket.onmessage = event => {
        if (stopped)
            return;

        const message: RoomMessage & { protocol: number } = JSON.parse(event.data);
        if (message.protocol !== DUEL_VERSION)
            return socket.close();

        switch (message.kind) {
            case "welcome":
                rememberSeat(message.token);
                history.replaceState(null, "", location.pathname);
                break;
            case "lobby":
                show({ kind: "waiting", lobby: message.lobby });
                break;
            case "game":
                synchronize(message.snapshot);
                break;
            case "error":
                stopped = true;
                rememberSeat(null);
                show({ kind: message.reason });
                socket.close();
                break;
        }
    };

    return {
        disconnect() {
            stopped = true;
            socket.close();
        },
        leave() {
            stopped = true;
            rememberSeat(null);
            if (socket.readyState === WebSocket.OPEN)
                socket.send(JSON.stringify({ kind: "leave", protocol: DUEL_VERSION }));
            socket.close();
        }
    };
}
