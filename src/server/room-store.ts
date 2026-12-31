import { createHmac } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import { createGameRules, DEFAULT_GAME_RULES } from "thousand-game";
import type { GameRules } from "thousand-game";
import type { PublicProfile } from "../multiplayer/profile.ts";
import { createRoom, isRecord } from "./room.ts";

export const RETURN_WINDOW = 30 * 60_000;
type Seat = { owner: number; key: string };
type RoomHeader = {
    invite: string;
    gameId: string;
    seed: string;
    rules: GameRules;
    members: (Seat | null)[];
};

// The private deck stream must reproduce every shuffle without exposing its seed to players.
// Закрытый поток колоды воспроизводит все тасовки. Начальное значение остаётся на сервере.
export function deckRandom(seed: string): () => number {
    const key = Buffer.from(seed, "hex");
    let index = 0;
    return () => createHmac("sha256", key).update(String(index++)).digest().readUIntBE(0, 6) / 2 ** 48;
}

export function createRoomStore(db: DatabaseSync, lookup: (owner: number) => PublicProfile | undefined) {
    db.exec(`
        CREATE TABLE IF NOT EXISTS active_rooms (
            invite TEXT PRIMARY KEY, version INTEGER NOT NULL, expires INTEGER NOT NULL, header TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS room_steps (
            invite TEXT NOT NULL REFERENCES active_rooms(invite) ON DELETE CASCADE,
            revision INTEGER NOT NULL, step TEXT NOT NULL, PRIMARY KEY(invite, revision)
        );
    `);
    const save = db.prepare("INSERT INTO active_rooms VALUES (?, 1, ?, ?) ON CONFLICT(invite) DO UPDATE SET header=excluded.header, expires=excluded.expires WHERE version=1");
    const touch = db.prepare("UPDATE active_rooms SET expires=? WHERE invite=? AND version=1");
    const remove = db.prepare("DELETE FROM active_rooms WHERE invite=? AND version=1");
    const append = db.prepare("INSERT INTO room_steps VALUES (?, ?, ?)");
    const steps = db.prepare("SELECT revision, step FROM room_steps WHERE invite=? ORDER BY revision");

    function write(table: RoomHeader, expires: number): void {
        const { gameId, seed, rules } = table;
        const members = table.members.map(member => member && { owner: member.owner, key: member.key });
        if (!save.run(table.invite, expires, JSON.stringify({ gameId, seed, rules, members })).changes)
            throw new Error("Unsupported room version.");
    }

    function restore(invite: string, header: string) {
        const data: unknown = JSON.parse(header);
        if (!isRecord(data) || typeof data.seed !== "string" || !/^[a-f0-9]{64}$/.test(data.seed) || typeof data.gameId !== "string" || !/^[a-f0-9]{32}$/.test(data.gameId))
            throw new Error("Invalid room identity.");
        if (!isRecord(data.rules) || Object.keys(data.rules).length !== Object.keys(DEFAULT_GAME_RULES).length || Object.keys(data.rules).some(key => !Object.hasOwn(DEFAULT_GAME_RULES, key)))
            throw new Error("Invalid rules.");
        const rules = createGameRules(data.rules);
        if (!Array.isArray(data.members) || !data.members[0])
            throw new Error("Missing host.");
        const count = data.members.length;
        if (count !== 2 && count !== 3 && count !== 4)
            throw new Error("Invalid count.");
        const owners = new Set<number>();
        const keys = new Set<string>();
        const members = data.members.map((seat: unknown, index) => {
            if (seat === null) return null;
            if (!isRecord(seat) || typeof seat.owner !== "number" || !Number.isSafeInteger(seat.owner) || typeof seat.key !== "string" || !/^[a-f0-9]{64}$/.test(seat.key))
                throw new Error("Invalid seat.");
            const profile = lookup(seat.owner);
            if (!profile || owners.has(seat.owner) || keys.has(seat.key))
                throw new Error("Missing or duplicate player.");
            owners.add(seat.owner);
            keys.add(seat.key);
            return { owner: seat.owner, key: seat.key, profile, index, revision: -1 };
        });

        const game = members.every(Boolean) ? createRoom(rules, { game: deckRandom(data.seed) }, count, data.gameId) : undefined;
        // Replay through the same validators, without sockets, timers or result writes.
        // Восстанавливаем команды через те же проверки без сокетов, таймеров и записи результатов.
        for (const row of steps.iterate(invite)) {
            if (!game || row.revision !== game.revision + 1 || typeof row.step !== "string")
                throw new Error("Invalid journal sequence.");
            const step: unknown = JSON.parse(row.step);
            if (step === null)
                game.pendingStep()?.advance();
            else if (isRecord(step) && typeof step.seat === "number" && Number.isInteger(step.seat) && step.seat >= 0 && step.seat < count)
                game.move(step.seat, step.move);
            if (game.revision !== row.revision)
                throw new Error("Invalid journal entry.");
        }
        return { invite, gameId: data.gameId, seed: data.seed, count, rules, members, game } as const;
    }

    function load() {
        const now = Date.now();
        db.prepare("DELETE FROM active_rooms WHERE version=1 AND expires<=?").run(now);
        const tables = [];
        for (const row of db.prepare("SELECT invite, expires, header FROM active_rooms WHERE version=1").all()) {
            try {
                if (typeof row.invite !== "string" || typeof row.expires !== "number" || typeof row.header !== "string" || !/^[a-f0-9-]{36}$/.test(row.invite))
                    throw new Error("Invalid room.");
                tables.push({ ...restore(row.invite, row.header), deadline: Math.min(row.expires, now + RETURN_WINDOW) });
            } catch {
                console.error("Skipped an incompatible or damaged room journal.");
            }
        }
        return tables;
    }

    return {
        load, write,
        append(invite: string, revision: number, step: { seat: number; move: unknown } | null): void {
            append.run(invite, revision, JSON.stringify(step));
        },
        touch(invite: string, expires: number): void { touch.run(expires, invite); },
        remove(invite: string): void { remove.run(invite); }
    };
}
