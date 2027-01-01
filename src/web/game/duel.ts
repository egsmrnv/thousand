import type { GameRules } from "thousand-game";
import { DUEL_PATH, DUEL_VERSION } from "../../multiplayer/protocol.ts";
import type { DuelController, DuelMove, DuelSnapshot, Lobby, PlayerCommand, RoomAppearance, RoomMessage, RoomPresence } from "../../multiplayer/protocol.ts";

const STORAGE_KEY = "thousand.roomSeat.v3";
const LOCAL_ACCOUNT = ["localhost", "127.0.0.1", "[::1]"].includes(location.hostname);
export const ONLINE = import.meta.env.MODE === "online";
export const LOCAL_DUELS = ONLINE ? location.protocol === "https:" : (import.meta.env.MODE === "lan" && (LOCAL_ACCOUNT || location.protocol === "https:")) || (import.meta.env.DEV && LOCAL_ACCOUNT);

type ReturnOptions = { kind: "resume"; token: string } | { kind: "transfer"; ticket: string };
export type DuelLaunch = { kind: "setup" } | { kind: "join"; invite: string } | ReturnOptions;
export type JoinOptions = ReturnOptions | { kind: "create"; count: number; rules: GameRules } | { kind: "join"; invite: string };
export type DuelView = { kind: "auth" | "connecting" | "reconnecting" | "closed" | "unavailable" | "taken" | "invalid" | "replaced" } | { kind: "waiting"; lobby: Lobby } | { kind: "playing"; controller: DuelController };

export function initialDuel(): DuelLaunch | null {
    if (!LOCAL_DUELS)
        return null;

    const invite = /^#room=([a-f0-9-]+)$/.exec(location.hash);
    if (invite)
        return { kind: "join", invite: invite[1] };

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

export function connectDuel(launch: JoinOptions, show: (view: DuelView) => void, presence: (status: RoomPresence) => void, appearance: (style: RoomAppearance, rejected?: boolean) => void) {
    let token = launch.kind === "resume" ? launch.token : undefined;
    let connection: ReturnType<typeof openDuel> | undefined;
    let retry: number | undefined;
    let failures = 0;
    let stopped = false;

    function disconnect(): void {
        stopped = true;
        window.clearTimeout(retry);
        window.removeEventListener("online", online);
        window.removeEventListener("pageshow", restorePage);
        connection?.disconnect();
    }

    function lost(): void {
        if (stopped) return;
        connection = undefined;
        // Only resume is safe to retry. Never repeat create, join or a player's move.
        // Повторяем только возврат. Создание, подключение и ход не переотправляем.
        if (!token) {
            disconnect();
            show({ kind: "unavailable" });
            return;
        }
        show({ kind: "reconnecting" });
        retry = window.setTimeout(start, Math.min(15000, 500 * 2 ** Math.min(failures++, 5)));
    }

    function start(): void {
        if (stopped || connection) return;
        window.clearTimeout(retry);
        connection = openDuel(token ? { kind: "resume", token } : launch, value => { token = value; }, lost, presence, appearance, view => {
            if (view.kind === "playing" || view.kind === "waiting")
                failures = 0;
            else
                disconnect();
            show(view);
        });
    }

    function online(): void {
        if (stopped || !token) return;
        // On a network switch the old TCP connection may still appear open.
        // При смене сети старое соединение может ещё считаться открытым.
        if (connection) {
            connection.disconnect();
            connection = undefined;
            show({ kind: "reconnecting" });
        }
        start();
    }

    function restorePage(event: PageTransitionEvent): void {
        if (event.persisted) online();
    }

    window.addEventListener("online", online);
    window.addEventListener("pageshow", restorePage);
    start();
    return {
        disconnect, retry: start,
        leave() {
            connection?.leave();
            disconnect();
        }
    };
}

function openDuel(launch: JoinOptions, welcome: (token: string) => void, lost: () => void, presence: (status: RoomPresence) => void, appearance: (style: RoomAppearance, rejected?: boolean) => void, show: (view: DuelView) => void) {
    let current: DuelSnapshot | undefined;
    let receive: ((snapshot: DuelSnapshot) => void) | undefined;
    let pendingRevision = -1;
    let stopped = false;
    const url = new URL(DUEL_PATH, location.href);
    url.protocol = location.protocol === "https:" ? "wss:" : "ws:";
    const socket = new WebSocket(url);
    const timeout = window.setTimeout(() => {
        if (stopped) return;
        stopped = true;
        socket.close();
        lost();
    }, 12000);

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
            changeAppearance(revision, change) {
                if (!stopped && socket.readyState === WebSocket.OPEN)
                    socket.send(JSON.stringify({ protocol: DUEL_VERSION, gameId: snapshot.gameId, revision, ...change }));
            },
            subscribe(listener) {
                receive = listener;
                return () => { receive = undefined; };
            }
        } });
    }

    socket.onopen = () => {
        if (!stopped)
            socket.send(JSON.stringify({ protocol: DUEL_VERSION, ...launch }));
    };
    socket.onclose = () => {
        window.clearTimeout(timeout);
        if (stopped) return;
        stopped = true;
        lost();
    };
    socket.onmessage = event => {
        if (stopped)
            return;

        const message: RoomMessage & { protocol: number } = JSON.parse(event.data);
        if (message.protocol !== DUEL_VERSION) {
            show({ kind: "unavailable" });
            return;
        }
        if (message.kind === "lobby" || message.kind === "game" || message.kind === "error")
            window.clearTimeout(timeout);

        switch (message.kind) {
            case "welcome":
                presence(message.presence);
                appearance(message.appearance);
                welcome(message.token);
                rememberSeat(message.token);
                history.replaceState(null, "", location.pathname);
                break;
            case "appearance":
                appearance(message.appearance, message.rejected);
                break;
            case "presence":
                presence(message.presence);
                break;
            case "lobby":
                show({ kind: "waiting", lobby: message.lobby });
                break;
            case "game":
                synchronize(message.snapshot);
                break;
            case "error":
                stopped = true;
                if (message.reason !== "auth") rememberSeat(null);
                show({ kind: message.reason });
                socket.close();
                break;
        }
    };

    return {
        disconnect() {
            window.clearTimeout(timeout);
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
