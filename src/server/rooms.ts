import { createHash, randomBytes, randomUUID } from "node:crypto";
import type { IncomingMessage, Server } from "node:http";
import type { Duplex } from "node:stream";
import { WebSocket, WebSocketServer } from "ws";
import { DEFAULT_GAME_RULES, createGameRules } from "thousand-game";
import type { GameRandomSources } from "../web/game/types.ts";
import type { GameRules } from "thousand-game";
import { DEFAULT_ROOM_APPEARANCE, DUEL_PATH, DUEL_VERSION, TABLE_BACKGROUNDS } from "../multiplayer/protocol.ts";
import type { CommandResult, RoomAppearance, RoomMessage, RoomPresence } from "../multiplayer/protocol.ts";
import { MAX_IMAGE_BYTES } from "../multiplayer/backgrounds.ts";
import { nicknameKey } from "../multiplayer/profile.ts";
import type { AccountInfo, PublicProfile } from "../multiplayer/profile.ts";
import { deckRandom, RETURN_WINDOW } from "./room-store.ts";
import type { createRoomStore } from "./room-store.ts";
import { createRoom, isRecord } from "./room.ts";
import { normalizeBackground } from "./background.ts";

type Member = { released?: boolean; rejected?: Set<string>; uploadAfter?: number; owner: number; request?: IncomingMessage; key: string; profile: PublicProfile; socket?: WebSocket; index: number; revision: number };
type Table = {
    invite: string;
    appearance?: RoomAppearance;
    seed: string;
    gameId: string;
    deadline?: number;
    completed?: boolean;
    closing?: boolean;
    count: 2 | 3 | 4;
    rules: GameRules;
    members: (Member | null)[];
    game?: ReturnType<typeof createRoom>;
    timer?: NodeJS.Timeout;
    expires?: NodeJS.Timeout;
    retry?: NodeJS.Timeout;
};

type Access = {
    allowed: (request: IncomingMessage) => boolean;
    account: (request: IncomingMessage) => { id: number; profile: PublicProfile } | undefined;
    recordRoom: (game: ReturnType<typeof createRoom>, owners: readonly (number | undefined)[], finalize?: () => void) => void;
    inviteBase?: string;
    store?: ReturnType<typeof createRoomStore>;
};

function seatKey(token: string): string {
    return createHash("sha256").update(token).digest("hex");
}

function send(socket: WebSocket | undefined, message: RoomMessage): void {
    if (socket?.readyState !== WebSocket.OPEN)
        return;
    try {
        socket.send(JSON.stringify({ protocol: DUEL_VERSION, ...message }));
    } catch {
        socket.terminate();
    }
}

// ##############
// Only the server assigns seats. An invitation never authorizes a move.
// Только сервер назначает места. Приглашение не даёт права на ход.
// ##############

export function attachRooms(server: Server, access: Access, random?: () => GameRandomSources) {
    const ws = new WebSocketServer({ noServer: true, maxPayload: MAX_IMAGE_BYTES * 4 / 3 + 1024, perMessageDeflate: false });
    const tables = new Map<string, Table>();
    const seats = new Map<string, { table: Table; member: Member }>();
    const active = new Set<string>();
    let uploads = 0;
    let disposed = false;
    const handshakes = new Map<WebSocket, NodeJS.Timeout>();

    function authenticated(member: Member): boolean {
        try {
            if (member.request && access.account(member.request)?.id === member.owner)
                return true;
        } catch {
            member.socket?.terminate();
            return false;
        }
        send(member.socket, { kind: "error", reason: "auth" });
        member.socket?.close();
        return false;
    }

    function revalidate(): void {
        for (const { member } of seats.values())
            if (member.socket?.readyState === WebSocket.OPEN) authenticated(member);
    }

    // A sleeping phone can lose Wi-Fi without sending a close frame.
    // При потере Wi-Fi телефон может не отправить кадр закрытия.
    const waiting = new WeakSet<WebSocket>();
    const heartbeat = setInterval(() => {
        revalidate();
        for (const table of tables.values())
            if (!table.deadline) keep(table);
        for (const socket of ws.clients) {
            if (waiting.has(socket))
                socket.terminate();
            else if (socket.readyState === WebSocket.OPEN) {
                waiting.add(socket);
                socket.ping();
            }
        }
    }, 30000).unref();

    function keep(table: Table): void {
        try {
            access.store?.touch(table.invite, table.deadline ?? Date.now() + RETURN_WINDOW);
        } catch {
            console.error("Could not renew room deadline.");
        }
    }

    function presence(table: Table): RoomPresence {
        const offline = table.members.flatMap(member => member && !member.released && member.socket?.readyState !== WebSocket.OPEN ? [member.index] : []);
        return { offline, remainingMs: Math.max(0, (table.deadline ?? 0) - Date.now()) };
    }

    function available(table: Table): boolean {
        return !table.completed && !table.closing && (table.deadline === undefined || table.deadline > Date.now());
    }

    function ownedSeat(owner: number) {
        for (const seat of seats.values())
            if (seat.member.owner === owner && available(seat.table)) return seat;
    }

    // Bind a profile action to this seat generation. A stale profile cannot move a later seat.
    // Перенос из устаревшего профиля не должен перехватить новое место.
    function transferTicket(member: Member): string {
        return seatKey("transfer:" + member.key);
    }

    function activeRoom(owner: number): AccountInfo["activeRoom"] {
        const seat = ownedSeat(owner);
        if (seat)
            return { ticket: transferTicket(seat.member), connected: seat.member.socket?.readyState === WebSocket.OPEN };
    }

    function checkConnections(table: Table, returning?: Member): void {
        const wasWaiting = table.deadline !== undefined;
        clearTimeout(table.expires);
        table.expires = undefined;
        if (table.completed)
            table.deadline ??= Date.now() + RETURN_WINDOW;
        else if (table.members.some(member => member && member.socket?.readyState !== WebSocket.OPEN))
            table.deadline ??= Date.now() + RETURN_WINDOW;
        else
            table.deadline = undefined;
        if (table.deadline !== undefined)
            table.expires = setTimeout(() => close(table), Math.max(0, table.deadline - Date.now())).unref();
        keep(table);
        if ((wasWaiting || table.deadline !== undefined) && !table.completed) {
            const status = presence(table);
            for (const other of table.members)
                if (other && other !== returning && other.socket?.readyState === WebSocket.OPEN && authenticated(other))
                    send(other.socket, { kind: "presence", presence: status });
        }
    }

    function saveSeats(table: Table): void {
        access.store?.write(table, table.deadline ?? Date.now() + RETURN_WINDOW);
    }

    function release(table: Table, member: Member): void {
        seats.delete(member.key);
        if (!table.completed)
            active.delete(nicknameKey(member.profile.nickname));
        const socket = member.socket;
        member.socket = undefined;
        member.request = undefined;
        member.released = true;
        member.rejected = undefined;
        send(socket, { kind: "error", reason: "closed" });
        socket?.close();
    }

    function remove(table: Table, member: Member): void {
        release(table, member);
        table.members[member.index] = null;
    }

    function close(table: Table): void {
        table.closing = true;
        clearTimeout(table.timer);
        table.timer = undefined;
        clearTimeout(table.retry);
        table.retry = undefined;
        try {
            access.store?.remove(table.invite);
        } catch {
            console.error("Could not close room. Retrying.");
            clearTimeout(table.expires);
            table.expires = setTimeout(() => close(table), 5000).unref();
            return;
        }
        clearTimeout(table.expires);
        table.expires = undefined;
        tables.delete(table.invite);
        table.appearance = undefined;
        for (const member of table.members)
            if (member && !member.released) remove(table, member);
        table.game = undefined;
    }

    // Appearance belongs to this live room only. It never advances the game or its timers.
    // Оформление живёт только в комнате и не меняет игровую версию или таймеры.
    async function changeAppearance(table: Table, member: Member, input: Record<string, unknown>): Promise<void> {
        const current = table.appearance ?? DEFAULT_ROOM_APPEARANCE;
        const host = member.index === 0;
        const socket = member.socket;
        let next: RoomAppearance | undefined;
        if (table.game && available(table) && input.gameId === table.gameId && input.revision === current.revision && Object.keys(input).length === 5) {
            if (input.kind === "setBackgroundPermission" && host && typeof input.allowed === "boolean")
                next = { ...current, revision: current.revision + 1, allowed: input.allowed };
            if (input.kind === "setTableBackground" && (host || current.allowed)) {
                const background = TABLE_BACKGROUNDS.find(id => id === input.background);
                if (background)
                    next = { background, revision: current.revision + 1, allowed: current.allowed };
            }
            if (input.kind === "uploadBackground" && (host || current.allowed) && uploads < 4 && (member.uploadAfter ?? 0) <= Date.now()) {
                member.uploadAfter = Date.now() + 3000;
                uploads++;
                let jpeg: string | undefined;
                try {
                    jpeg = await normalizeBackground(input.jpeg);
                } finally {
                    uploads--;
                }
                // Re-check the binding and permissions after asynchronous image processing.
                // За время обработки могли смениться вкладка, права, версия или сама партия.
                if (socket !== member.socket || socket?.readyState !== WebSocket.OPEN || tables.get(table.invite) !== table || !authenticated(member))
                    return;
                if (jpeg && !table.retry && available(table) && (table.appearance ?? DEFAULT_ROOM_APPEARANCE) === current && (host || current.allowed))
                    next = { background: "uploaded", jpeg, revision: current.revision + 1, allowed: current.allowed };
            }
        }

        const latest = next ?? table.appearance ?? DEFAULT_ROOM_APPEARANCE;
        // Existing seats already have the image on a rejection or a permission change.
        // При отказе и изменении прав не пересылаем картинку повторно.
        const appearance = next?.jpeg && input.kind === "uploadBackground" ? next : { revision: latest.revision, allowed: latest.allowed, background: latest.background };
        if (!next)
            return send(socket, { kind: "appearance", appearance, rejected: true });

        table.appearance = next;
        for (const recipient of table.members)
            if (recipient?.socket?.readyState === WebSocket.OPEN && authenticated(recipient))
                send(recipient.socket, { kind: "appearance", appearance });
    }

    function publish(table: Table): void {
        const game = table.game;
        const players = table.members.map(member => member?.profile ?? null);
        for (const member of table.members) {
            if (!member || member.socket?.readyState !== WebSocket.OPEN || !authenticated(member))
                continue;

            if (!game) {
                send(member.socket, { kind: "lobby", lobby: { count: table.count, players, seat: member.index, invite: (access.inviteBase ?? "") + "#room=" + table.invite } });
                continue;
            }

            if (member.revision === game.revision)
                continue;

            const snapshot = game.read(member.index, member.revision);
            const profiles = table.members.map(other => other?.profile ?? { nickname: "", avatar: "●" });
            send(member.socket, { kind: "game", snapshot: { ...snapshot, observation: { ...snapshot.observation, profiles } } });
            member.revision = game.revision;
        }
    }

    // Never publish a revision until SQLite has accepted it. Retry only the write.
    // До записи версии не показываем её игрокам. При сбое повторяем только запись.
    function advance(table: Table, step?: { seat: number; move: unknown } | null, receipt?: { socket: WebSocket; result: CommandResult }): void {
        const game = table.game;
        if (!game || disposed || table.closing) return;
        try {
            if (game.finished && step !== undefined) {
                table.deadline ??= Date.now() + RETURN_WINDOW;
                const store = access.store;
                access.recordRoom(game, table.members.map(member => member?.owner), store && (() => {
                    store.append(table.invite, game.revision, step);
                    store.touch(table.invite, table.deadline!);
                }));
            } else if (step !== undefined)
                access.store?.append(table.invite, game.revision, step);
        } catch {
            console.error("Could not save room progress. Retrying.");
            table.retry = setTimeout(() => advance(table, step, receipt), 5000).unref();
            return;
        }
        table.retry = undefined;
        if (game.finished && !table.completed) {
            // Keep the final revision and receipts available only during the existing return window.
            // Сохраняем финальную версию и квитанции в пределах прежнего срока возврата.
            for (const member of table.members)
                if (member && !member.released) active.delete(nicknameKey(member.profile.nickname));
            table.completed = true;
            if (table.appearance) {
                table.appearance = undefined;
                for (const member of table.members)
                    if (member?.socket?.readyState === WebSocket.OPEN && authenticated(member))
                        send(member.socket, { kind: "appearance", appearance: DEFAULT_ROOM_APPEARANCE });
            }
            clearTimeout(table.expires);
            table.deadline ??= Date.now() + RETURN_WINDOW;
            table.expires = setTimeout(() => close(table), Math.max(0, table.deadline - Date.now())).unref();
        }
        publish(table);
        if (receipt)
            send(receipt.socket, { kind: "commandResult", ...receipt.result });
        clearTimeout(table.timer);
        table.timer = undefined;
        const pending = game.pendingStep();
        if (pending)
            table.timer = setTimeout(() => {
                table.timer = undefined;
                pending.advance();
                advance(table, null);
            }, pending.delay);
    }

    for (const restored of access.store?.load() ?? []) {
        const table: Table = { ...restored, completed: restored.game?.finished };
        tables.set(table.invite, table);
        for (const member of table.members) {
            if (!member || member.released) continue;
            seats.set(member.key, { table, member });
            if (!table.completed) active.add(nicknameKey(member.profile.nickname));
        }
        if (table.members.every(member => !member || member.released)) {
            close(table);
            continue;
        }
        checkConnections(table);
        advance(table);
    }

    function leave(table: Table, member: Member): void {
        if (table.game ? !table.game.finished : member.index === 0)
            return close(table);

        if (table.game?.finished) {
            if (table.members.every(other => !other || other === member || other.released))
                return close(table);
            const members = table.members.map(other => other === member ? { ...member, released: true } : other);
            saveSeats({ ...table, members });
            release(table, member);
            return;
        }

        if (!table.game && access.store) {
            const members = table.members.map(other => other === member ? null : other);
            access.store.write({ ...table, members }, table.deadline ?? Date.now() + RETURN_WINDOW);
        }
        remove(table, member);
        if (table.members.every(item => !item))
            close(table);
        else {
            checkConnections(table);
            publish(table);
        }
    }

    function connect(socket: WebSocket, request: IncomingMessage): void {
        let binding: { table: Table; member: Member } | undefined;
        const hello = setTimeout(() => socket.close(), 10000).unref();
        handshakes.set(socket, hello);
        function clearHello(): void {
            clearTimeout(hello);
            handshakes.delete(socket);
        }
        socket.on("pong", () => waiting.delete(socket));
        socket.on("error", () => socket.terminate());
        socket.on("close", () => {
            clearHello();
            if (!binding || binding.member.socket !== socket || !seats.has(binding.member.key))
                return;
            const { table } = binding;
            binding.member.socket = undefined;
            binding.member.request = undefined;
            if (!table.closing) checkConnections(table);
        });

        function reject(reason: "auth" | "closed" | "invalid" | "taken"): void {
            send(socket, { kind: "error", reason });
            socket.close();
        }

        socket.on("message", (data, binary) => {
            try {
                const large = (Array.isArray(data) ? data.reduce((sum, part) => sum + part.byteLength, 0) : data.byteLength) > 8192;
                if (binary || (large && !binding))
                    return reject("invalid");
                const input: unknown = JSON.parse(data.toString());
                if (!isRecord(input) || input.protocol !== DUEL_VERSION || (large && input.kind !== "uploadBackground"))
                    return reject("invalid");

                let account: ReturnType<Access["account"]>;
                try { account = access.account(request); }
                catch { return socket.terminate(); }
                if (!account || (binding && binding.member.owner !== account.id))
                    return reject("auth");

                if (binding) {
                    const { table, member } = binding;
                    if (member.socket !== socket || !seats.has(member.key))
                        return reject("closed");
                    if (table.closing || (table.deadline !== undefined && table.deadline <= Date.now()))
                        return reject("closed");
                    if (table.retry)
                        return socket.terminate();
                    if (input.kind === "leave")
                        return leave(table, member);
                    if (input.kind === "setTableBackground" || input.kind === "setBackgroundPermission" || input.kind === "uploadBackground")
                        return void changeAppearance(table, member, input).catch(() => socket.terminate());
                    if (input.kind !== "move" || Object.keys(input).length !== 3 || !table.game)
                        return reject("invalid");

                    const game = table.game;
                    if (!isRecord(input.move) || typeof input.move.commandId !== "string" || !/^[\w-]{1,64}$/.test(input.move.commandId))
                        return reject("invalid");
                    const { commandId } = input.move;
                    const gameId = table.gameId;
                    if (Object.keys(input.move).length !== 5 || input.move.gameId !== gameId || !Number.isSafeInteger(input.move.revision) || !Number.isSafeInteger(input.move.dealAttempt) || !isRecord(input.move.command))
                        return reject("invalid");
                    const rejectMove = () => send(socket, { kind: "commandResult", gameId, commandId, accepted: false, currentRevision: game.revision });
                    try {
                        if (access.store?.isRejected(table.invite, member.index, commandId) || member.rejected?.has(commandId))
                            return rejectMove();
                    } catch {
                        return socket.terminate();
                    }
                    const previous = game.revision;
                    let revision: number;
                    try {
                        revision = game.move(member.index, input.move);
                    } catch {
                        if (!game.hasReceipt(member.index, commandId)) {
                            try {
                                if (access.store) {
                                    if (!access.store.reject(table.invite, member.index, commandId))
                                        return reject("invalid");
                                } else {
                                    member.rejected ??= new Set();
                                    if (member.rejected.size >= 256)
                                        return reject("invalid");
                                    member.rejected.add(commandId);
                                }
                            } catch {
                                return socket.terminate();
                            }
                        }
                        publish(table);
                        return rejectMove();
                    }
                    const result: CommandResult = { gameId, commandId, accepted: true, revision, currentRevision: game.revision };
                    if (game.revision !== previous)
                        advance(table, { seat: member.index, move: input.move }, { socket, result });
                    else {
                        publish(table);
                        send(socket, { kind: "commandResult", ...result });
                    }
                    return;
                }

                let token: string;
                if (input.kind === "resume" || input.kind === "transfer") {
                    const transfer = input.kind === "transfer";
                    const credential = transfer ? input.ticket : input.token;
                    if (typeof credential !== "string" || Object.keys(input).length !== 3)
                        return reject("invalid");
                    const previous = transfer ? ownedSeat(account.id) : seats.get(seatKey(credential));
                    if (!previous || previous.table.closing || (previous.table.deadline !== undefined && previous.table.deadline <= Date.now()))
                        return reject("closed");
                    if (previous.member.owner !== account.id)
                        return reject("auth");
                    const { member, table } = previous;
                    if (transfer && transferTicket(member) !== credential)
                        return reject("closed");
                    if (table.retry)
                        return socket.terminate();

                    token = transfer ? randomUUID() : credential;
                    if (transfer) {
                        // Persist the rotation before replacing the old connection.
                        // Сначала фиксируем новый ключ, затем передаём управление.
                        const key = seatKey(token);
                        const members = table.members.map(other => other === member ? { ...member, key } : other);
                        saveSeats({ ...table, members });
                        seats.delete(member.key);
                        member.key = key;
                        seats.set(key, previous);
                    }
                    binding = previous;
                    const old = member.socket;
                    member.socket = socket;
                    member.request = request;
                    member.revision = -1;
                    send(old, { kind: "error", reason: "replaced" });
                    old?.close();
                    checkConnections(table, member);
                } else {
                    if (Object.keys(input).length !== (input.kind === "create" ? 4 : 3))
                        return reject("invalid");
                    const identity = account.profile;
                    const key = nicknameKey(identity.nickname);
                    if (active.has(key))
                        return reject("taken");

                    let table: Table;
                    if (input.kind === "create") {
                        if (tables.size >= 64)
                            return reject("invalid");
                        if ((input.count !== 2 && input.count !== 3 && input.count !== 4) || !isRecord(input.rules) || Object.keys(input.rules).some(key => !Object.hasOwn(DEFAULT_GAME_RULES, key)))
                            return reject("invalid");

                        table = { invite: randomUUID(), seed: randomBytes(32).toString("hex"), gameId: randomBytes(16).toString("hex"), rules: createGameRules(input.rules), count: input.count, members: Array(input.count).fill(null) };
                        tables.set(table.invite, table);
                    } else if (input.kind === "join" && typeof input.invite === "string") {
                        const found = tables.get(input.invite);
                        if (!found || found.closing || found.game || (found.deadline !== undefined && found.deadline <= Date.now()))
                            return reject("closed");
                        table = found;
                    } else return reject("invalid");

                    const index = table.members.indexOf(null);
                    if (index < 0)
                        return reject("closed");

                    token = randomUUID();
                    const member = { index, owner: account.id, request, key: seatKey(token), profile: identity, revision: -1, socket };
                    table.members[index] = member;
                    try {
                        if (table.members.every(Boolean))
                            table.game = createRoom(table.rules, random?.() ?? { game: deckRandom(table.seed) }, table.count, table.gameId);
                        saveSeats(table);
                    } catch (error) {
                        table.members[index] = null;
                        table.game = undefined;
                        if (index === 0) tables.delete(table.invite);
                        throw error;
                    }
                    binding = { table, member };
                    active.add(key);
                    seats.set(member.key, binding);
                }

                clearHello();
                send(socket, { kind: "welcome", token, presence: presence(binding.table), appearance: binding.table.appearance ?? DEFAULT_ROOM_APPEARANCE });
                publish(binding.table);
            } catch {
                reject("invalid");
            }
        });
    }

    function upgrade(request: IncomingMessage, socket: Duplex, head: Buffer): void {
        if (request.url !== DUEL_PATH) {
            if (access.inviteBase) socket.destroy();
            return;
        }
        if (!access.allowed(request)) {
            socket.destroy();
            return;
        }

        ws.handleUpgrade(request, socket, head, client => connect(client, request));
    }

    server.on("upgrade", upgrade);
    function dispose(): void {
        if (disposed) return;
        disposed = true;
        clearInterval(heartbeat);
        for (const timer of handshakes.values()) clearTimeout(timer);
        handshakes.clear();
        server.off("upgrade", upgrade);
        // A process shutdown is not a player leaving the table.
        // Остановка процесса сохраняет места и срок возврата.
        for (const table of tables.values()) {
            clearTimeout(table.timer);
            clearTimeout(table.retry);
            clearTimeout(table.expires);
            if (!table.closing) keep(table);
        }
        seats.clear();
        tables.clear();
        active.clear();
        for (const client of ws.clients)
            client.terminate();
        ws.close();
    }
    function resources() {
        let timers = Number(!disposed) + handshakes.size;
        let receipts = 0;
        let controllers = 0;
        let appearances = 0;
        for (const table of tables.values()) {
            timers += Number(!!table.timer) + Number(!!table.retry) + Number(!!table.expires);
            receipts += table.game?.receiptCount ?? 0;
            controllers += Number(!!table.game);
            appearances += Number(!!table.appearance);
            for (const member of table.members)
                receipts += member?.rejected?.size ?? 0;
        }
        return { tables: tables.size, seats: seats.size, active: active.size, sockets: ws.clients.size, timers, receipts, controllers, appearances, uploads };
    }
    return { dispose, active, activeRoom, revalidate, upgrade, resources };
}
