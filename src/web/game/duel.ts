import type { GameRules } from "thousand-game";
import { DUEL_PATH, DUEL_VERSION } from "../../multiplayer/protocol.ts";
import type { DuelController, DuelMove, DuelSnapshot, Lobby, PlayerCommand, RoomAppearance, RoomMessage, RoomPresence } from "../../multiplayer/protocol.ts";

const STORAGE_KEY = "thousand.roomSeat.v3";
const PENDING_KEY = "thousand.roomMove.v1";
const COMMAND_TIMEOUT = 8000;
const LOCAL_ACCOUNT = ["localhost", "127.0.0.1", "[::1]"].includes(location.hostname);
export const ONLINE = import.meta.env.MODE === "online";
export const LOCAL_DUELS = ONLINE ? location.protocol === "https:" : (import.meta.env.MODE === "lan" && (LOCAL_ACCOUNT || location.protocol === "https:")) || (import.meta.env.DEV && LOCAL_ACCOUNT);

type ReturnOptions = { kind: "resume"; token: string } | { kind: "transfer"; ticket: string };
export type DuelLaunch = { kind: "setup" } | { kind: "join"; invite: string } | ReturnOptions;
export type JoinOptions = ReturnOptions | { kind: "create"; count: number; rules: GameRules } | { kind: "join"; invite: string };
export type DuelCommandState = "ready" | "sent" | "awaiting" | "accepted" | "rejected" | "lost" | "recovering";
type PendingMove = { readonly seat: number; readonly move: DuelMove };
type PendingCommand = {
    get(): PendingMove | undefined;
    set(value: PendingMove | undefined): void;
    status(state: DuelCommandState): void;
};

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
        if (token === null) {
            sessionStorage.removeItem(STORAGE_KEY);
            sessionStorage.removeItem(PENDING_KEY);
        } else
            sessionStorage.setItem(STORAGE_KEY, token);
    } catch {
        // Private storage may be unavailable. The open tab still owns its seat.
        // Если хранилище недоступно, место действует в открытой вкладке.
    }
}

// ##############
// Only confirmed snapshots drive React. Pending moves remain bound to the seat.
// React получает подтверждённые снимки. Ожидающая команда привязана к месту.
// ##############

function readPending(token: string | undefined): PendingMove | undefined {
    if (!token) return;
    try {
        const stored = JSON.parse(sessionStorage.getItem(PENDING_KEY) ?? "null");
        if (stored?.token === token && Number.isInteger(stored.seat) && typeof stored.move?.gameId === "string" && typeof stored.move.commandId === "string")
            return { seat: stored.seat, move: stored.move };
    } catch {
        // A missing or damaged record cannot authorize a move.
        // Отсутствующая или повреждённая запись не даёт права на ход.
    }
}

export function connectDuel(launch: JoinOptions, show: (view: DuelView) => void, presence: (status: RoomPresence) => void, appearance: (style: RoomAppearance, rejected?: boolean) => void, commandStatus: (state: DuelCommandState) => void) {
    let token = launch.kind === "resume" ? launch.token : undefined;
    let connection: ReturnType<typeof openDuel> | undefined;
    let retry: number | undefined;
    let failures = 0;
    let stopped = false;
    let pending = readPending(token);
    const command: PendingCommand = {
        get: () => pending,
        set(value) {
            pending = value;
            try {
                if (value && token)
                    sessionStorage.setItem(PENDING_KEY, JSON.stringify({ token, ...value }));
                else
                    sessionStorage.removeItem(PENDING_KEY);
            } catch {
                // In private mode the open tab still retains the pending command.
                // В приватном режиме команда остаётся в памяти открытой вкладки.
            }
        },
        status: commandStatus
    };
    command.status(pending ? "recovering" : "ready");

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
        // Resume first, and reconcile a pending move only against the new snapshot.
        // Сначала возвращаемся, затем проверяем ожидающую команду по новому снимку.
        command.status("lost");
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
        if (pending)
            command.status("recovering");
        connection = openDuel(token ? { kind: "resume", token } : launch, value => {
            if (token !== value)
                command.set(undefined);
            token = value;
        }, lost, presence, appearance, command, view => {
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
            command.status("recovering");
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
            command.set(undefined);
            rememberSeat(null);
            disconnect();
        }
    };
}

function openDuel(launch: JoinOptions, welcome: (token: string) => void, lost: () => void, presence: (status: RoomPresence) => void, appearance: (style: RoomAppearance, rejected?: boolean) => void, pending: PendingCommand, show: (view: DuelView) => void) {
    let current: DuelSnapshot | undefined;
    let receive: ((snapshot: DuelSnapshot) => void) | undefined;
    let confirmation: number | undefined;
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

    function cancelConfirmation(): void {
        window.clearTimeout(confirmation);
        confirmation = undefined;
    }

    function failConnection(): void {
        if (stopped) return;
        stopped = true;
        window.clearTimeout(timeout);
        cancelConfirmation();
        socket.close();
        lost();
    }

    function transmit(move: DuelMove): void {
        pending.status("sent");
        try {
            socket.send(JSON.stringify({ kind: "move", protocol: DUEL_VERSION, move }));
        } catch {
            failConnection();
            return;
        }
        pending.status("awaiting");
        cancelConfirmation();
        confirmation = window.setTimeout(failConnection, COMMAND_TIMEOUT);
    }

    function send(command: PlayerCommand): boolean {
        if (!current || stopped || socket.readyState !== WebSocket.OPEN || pending.get())
            return false;

        const commandId = Array.from(crypto.getRandomValues(new Uint32Array(4)), n => n.toString(16)).join("-");
        const move: DuelMove = { gameId: current.gameId, revision: current.revision, dealAttempt: current.observation.dealAttempt, commandId, command: structuredClone(command) };
        pending.set({ seat: current.observation.playerId, move });
        transmit(move);
        return true;
    }

    function synchronize(snapshot: DuelSnapshot): void {
        if (current && (snapshot.gameId !== current.gameId || snapshot.observation.playerId !== current.observation.playerId || snapshot.revision <= current.revision))
            return;

        const first = !current;
        if (!current || snapshot.revision !== current.revision + 1)
            snapshot = { ...snapshot, batch: undefined };
        current = snapshot;
        if (!first) {
            receive?.(snapshot);
            return;
        }

        const waiting = pending.get();
        if (waiting) {
            // The current snapshot establishes seat identity before retrying the exact move.
            // Актуальный снимок подтверждает место перед повторной доставкой той же команды.
            if (waiting.move.gameId === snapshot.gameId && waiting.seat === snapshot.observation.playerId)
                transmit(waiting.move);
            else {
                pending.set(undefined);
                pending.status("rejected");
            }
        } else
            pending.status("ready");

        if (stopped) return;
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
        cancelConfirmation();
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
                pending.set(undefined);
                pending.status("ready");
                show({ kind: "waiting", lobby: message.lobby });
                break;
            case "game":
                synchronize(message.snapshot);
                break;
            case "commandResult": {
                const waiting = pending.get();
                if (!waiting || !current || message.gameId !== current.gameId || message.commandId !== waiting.move.commandId || message.currentRevision > current.revision)
                    break;
                if (message.accepted && message.revision !== waiting.move.revision + 1)
                    break;
                cancelConfirmation();
                pending.set(undefined);
                pending.status(message.accepted ? "accepted" : "rejected");
                break;
            }
            case "error":
                stopped = true;
                cancelConfirmation();
                if (message.reason !== "auth") {
                    pending.set(undefined);
                    rememberSeat(null);
                }
                show({ kind: message.reason });
                socket.close();
                break;
        }
    };

    return {
        disconnect() {
            window.clearTimeout(timeout);
            cancelConfirmation();
            stopped = true;
            socket.close();
        },
        leave() {
            window.clearTimeout(timeout);
            cancelConfirmation();
            stopped = true;
            rememberSeat(null);
            if (socket.readyState === WebSocket.OPEN)
                socket.send(JSON.stringify({ kind: "leave", protocol: DUEL_VERSION }));
            socket.close();
        }
    };
}
