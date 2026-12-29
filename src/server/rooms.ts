import { randomUUID } from "node:crypto";
import type { IncomingMessage, Server } from "node:http";
import type { Duplex } from "node:stream";
import { WebSocket, WebSocketServer } from "ws";
import { DEFAULT_GAME_RULES, createGameRules } from "thousand-game";
import type { GameRandomSources } from "../web/game/types.ts";
import type { GameRules } from "thousand-game";
import { DUEL_PATH, DUEL_VERSION } from "../multiplayer/protocol.ts";
import type { RoomMessage } from "../multiplayer/protocol.ts";
import { nicknameKey } from "../multiplayer/profile.ts";
import type { PublicProfile } from "../multiplayer/profile.ts";
import { createRoom, isRecord } from "./room.ts";

type Member = { owner: number; request: IncomingMessage; token: string; profile: PublicProfile; socket: WebSocket; index: number; revision: number };
type Table = {
    invite: string;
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
    recordRoom: (game: ReturnType<typeof createRoom>, owners: readonly (number | undefined)[]) => void;
    lan?: string;
};

function send(socket: WebSocket, message: RoomMessage): void {
    if (socket.readyState === WebSocket.OPEN)
        socket.send(JSON.stringify({ protocol: DUEL_VERSION, ...message }));
}

// ##############
// Only the server assigns seats. An invitation never authorizes a move.
// Только сервер назначает места. Приглашение не даёт права на ход.
// ##############

export function attachRooms(server: Server, access: Access, random?: () => GameRandomSources) {
    const ws = new WebSocketServer({ noServer: true, maxPayload: 8192, perMessageDeflate: false });
    const tables = new Map<string, Table>();
    const seats = new Map<string, { table: Table; member: Member }>();
    const active = new Set<string>();

    function authenticated(member: Member): boolean {
        if (access.account(member.request)?.id === member.owner)
            return true;
        send(member.socket, { kind: "error", reason: "auth" });
        member.socket.close();
        return false;
    }

    function revalidate(): void {
        for (const { member } of seats.values())
            if (member.socket.readyState === WebSocket.OPEN) authenticated(member);
    }

    // A sleeping phone can lose Wi-Fi without sending a close frame.
    // При потере Wi-Fi телефон может не отправить кадр закрытия.
    const waiting = new WeakSet<WebSocket>();
    const heartbeat = setInterval(() => {
        revalidate();
        for (const socket of ws.clients) {
            if (waiting.has(socket))
                socket.terminate();
            else if (socket.readyState === WebSocket.OPEN) {
                waiting.add(socket);
                socket.ping();
            }
        }
    }, 30000).unref();

    function remove(table: Table, member: Member): void {
        seats.delete(member.token);
        active.delete(nicknameKey(member.profile.nickname));
        table.members[member.index] = null;
        send(member.socket, { kind: "error", reason: "closed" });
        member.socket.close();
    }

    function close(table: Table): void {
        clearTimeout(table.timer);
        clearTimeout(table.retry);
        clearTimeout(table.expires);
        tables.delete(table.invite);
        for (const member of table.members)
            if (member) remove(table, member);
    }

    function publish(table: Table): void {
        const game = table.game;
        const players = table.members.map(member => member?.profile ?? null);
        for (const member of table.members) {
            if (!member || member.socket.readyState !== WebSocket.OPEN || !authenticated(member))
                continue;

            if (!game) {
                send(member.socket, { kind: "lobby", lobby: { count: table.count, players, seat: member.index, invite: (access.lan ?? "") + "#room=" + table.invite } });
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

    function advance(table: Table): void {
        // Capture every owner before publishing victory, even if a player is offline.
        // Фиксируем все места до показа победы, включая отключившихся игроков.
        const game = table.game;
        if (game?.finished) {
            const owners = table.members.map(member => member?.owner);
            function save(): void {
                if (!game) return;
                try {
                    access.recordRoom(game, owners);
                } catch {
                    console.error("Could not save room results. Retrying while the room is open.");
                    table.retry = setTimeout(save, 5000).unref();
                }
            }
            if (owners.some(owner => owner !== undefined)) save();
        }
        publish(table);
        const step = table.game?.pendingStep();
        if (step)
            table.timer = setTimeout(() => {
                step.advance();
                advance(table);
            }, step.delay);
    }

    function leave(table: Table, member: Member): void {
        if (table.game ? !table.game.finished : member.index === 0)
            return close(table);

        remove(table, member);
        if (table.members.every(item => !item))
            close(table);
        else
            publish(table);
    }

    function connect(socket: WebSocket, request: IncomingMessage): void {
        let binding: { table: Table; member: Member } | undefined;
        const hello = setTimeout(() => socket.close(), 10000);
        socket.on("pong", () => waiting.delete(socket));
        socket.on("error", () => socket.terminate());
        socket.on("close", () => {
            clearTimeout(hello);
            if (!binding || binding.member.socket !== socket || !seats.has(binding.member.token))
                return;
            const { table } = binding;
            if (!table.expires)
                table.expires = setTimeout(() => close(table), 30 * 60_000).unref();
        });

        function reject(reason: "auth" | "closed" | "invalid" | "taken"): void {
            send(socket, { kind: "error", reason });
            socket.close();
        }

        socket.on("message", (data, binary) => {
            try {
                const input: unknown = JSON.parse(data.toString());
                if (binary || !isRecord(input) || input.protocol !== DUEL_VERSION)
                    return reject("invalid");

                const account = access.account(request);
                if (!account || (binding && binding.member.owner !== account.id))
                    return reject("auth");

                if (binding) {
                    const { table, member } = binding;
                    if (member.socket !== socket || !seats.has(member.token))
                        return reject("closed");
                    if (input.kind === "leave")
                        return leave(table, member);
                    if (input.kind !== "move" || !table.game)
                        return reject("invalid");

                    const previous = table.game.revision;
                    try {
                        table.game.move(member.index, input.move);
                    } catch {
                        member.revision = -1;
                        publish(table);
                        return;
                    }
                    if (table.game.revision !== previous)
                        advance(table);
                    return;
                }

                if (input.kind === "resume" && typeof input.token === "string" && Object.keys(input).length === 3) {
                    const previous = seats.get(input.token);
                    if (!previous)
                        return reject("closed");
                    if (previous.member.owner !== account.id)
                        return reject("auth");
                    binding = previous;

                    const { member, table } = binding;
                    const old = member.socket;
                    member.socket = socket;
                    member.request = request;
                    member.revision = -1;
                    send(old, { kind: "error", reason: "replaced" });
                    old.close();
                    if (table.members.every(other => !other || other.socket.readyState === WebSocket.OPEN)) {
                        clearTimeout(table.expires);
                        table.expires = undefined;
                    }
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

                        table = { invite: randomUUID(), rules: createGameRules(input.rules), count: input.count, members: Array(input.count).fill(null) };
                        tables.set(table.invite, table);
                    } else if (input.kind === "join" && typeof input.invite === "string") {
                        const found = tables.get(input.invite);
                        if (!found || found.game)
                            return reject("closed");
                        table = found;
                    } else return reject("invalid");

                    const index = table.members.indexOf(null);
                    if (index < 0)
                        return reject("closed");

                    const member = { index, owner: account.id, request, token: randomUUID(), profile: identity, revision: -1, socket };
                    binding = { table, member };
                    table.members[index] = member;
                    active.add(key);
                    seats.set(member.token, binding);
                    if (table.members.every(Boolean))
                        table.game = createRoom(table.rules, random?.(), table.count);
                }

                clearTimeout(hello);
                send(socket, { kind: "welcome", token: binding.member.token });
                publish(binding.table);
            } catch {
                reject("invalid");
            }
        });
    }

    function upgrade(request: IncomingMessage, socket: Duplex, head: Buffer): void {
        if (request.url !== DUEL_PATH) {
            if (access.lan) socket.destroy();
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
        clearInterval(heartbeat);
        server.off("upgrade", upgrade);
        for (const table of tables.values())
            close(table);
        for (const client of ws.clients)
            client.terminate();
        ws.close();
    }
    return { dispose, active, revalidate, upgrade };
}
