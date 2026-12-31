import type { DatabaseSync } from "node:sqlite";
import { DEFAULT_GAME_RULES, GAME_PHASES } from "thousand-game";
import { BOT_IDS } from "../bots/index.ts";
import { createGameController } from "../web/game/controller.ts";
import { getAutomaticAction, runAutomaticAction } from "../web/game/automation.ts";
import { createArchiveEntry, isArchiveEntry } from "../web/game/archive.ts";
import type { ArchiveEntry } from "../web/game/archive.ts";
import type { AccountGame } from "../multiplayer/profile.ts";
import { soloRandom } from "../multiplayer/solo.ts";
import { execute, isRecord } from "./room.ts";
import type { createRoom } from "./room.ts";

function seed(value: unknown): value is number {
    return typeof value === "number" && Number.isInteger(value) && value >= 0 && value < 2 ** 32;
}

// Only the controller can produce a final score. Do not persist hands, seeds or commands.
// Итог даёт только контроллер. Руки, начальные значения генераторов и ходы не сохраняем.
function verifySolo(id: string, input: Record<string, unknown>): ArchiveEntry {
    const { configuration, deck, bots, commands } = input;
    if (!isRecord(configuration) || !seed(deck) || !seed(bots) || !Array.isArray(commands) || !commands.length || commands.length > 10000)
        throw new Error("Invalid solo game.");

    const { playerCount, opponents, rules } = configuration;
    if ((playerCount !== 2 && playerCount !== 3 && playerCount !== 4) || !Array.isArray(opponents) || opponents.length !== playerCount - 1 || new Set(opponents).size !== opponents.length || !opponents.every(id => BOT_IDS.includes(id)))
        throw new Error("Invalid opponents.");
    if (!isRecord(rules) || Object.keys(rules).some(key => !Object.hasOwn(DEFAULT_GAME_RULES, key)))
        throw new Error("Invalid rules.");

    const game = createGameController({ playerCount, opponents, rules }, soloRandom(deck, bots));
    let index = 0;
    for (let step = 0; step < 50000; step++) {
        const view = game.getObservation();
        if (view.phase === GAME_PHASES.FINISHED && index === commands.length)
            return createArchiveEntry(id, view, game.getBotId);

        const automatic = getAutomaticAction(view);
        if (automatic)
            runAutomaticAction(game, automatic);
        else if (index < commands.length && view.phase !== GAME_PHASES.FINISHED)
            execute(game, commands[index++]);
        else
            break;
    }
    throw new Error("Invalid game ending.");
}

export function createResults(db: DatabaseSync) {
    db.exec("CREATE TABLE IF NOT EXISTS game_results (owner INTEGER NOT NULL, game TEXT NOT NULL, mode TEXT NOT NULL, finished INTEGER NOT NULL, version INTEGER NOT NULL, entry TEXT NOT NULL, PRIMARY KEY(owner, game))");
    const insert = db.prepare("INSERT INTO game_results VALUES (?, ?, ?, ?, 1, ?) ON CONFLICT(owner, game) DO NOTHING");
    const exists = db.prepare("SELECT 1 FROM game_results WHERE owner=? AND game=?");
    const select = db.prepare("SELECT mode, entry FROM game_results WHERE owner=? AND version=1 ORDER BY finished DESC");

    function solo(owner: number, input: unknown): void {
        if (!isRecord(input) || typeof input.id !== "string" || !/^[a-f0-9]{32}$/.test(input.id))
            throw new Error("Invalid game id.");
        if (exists.get(owner, input.id)) return;

        const entry = verifySolo(input.id, input);
        insert.run(owner, entry.id, "solo", entry.finishedAt, JSON.stringify(entry));
    }

    function room(game: ReturnType<typeof createRoom>, owners: readonly (number | undefined)[], invite?: string): void {
        if (!game.finished)
            throw new Error("Game in progress.");

        db.exec("BEGIN");
        try {
            for (const [seat, owner] of owners.entries()) {
                if (owner === undefined) continue;
                const { gameId, observation } = game.read(seat, -1);
                const entry = createArchiveEntry(gameId, observation, () => undefined);
                insert.run(owner, gameId, "room", entry.finishedAt, JSON.stringify(entry));
            }
            if (invite)
                db.prepare("DELETE FROM active_rooms WHERE invite=? AND version=1").run(invite);
            db.exec("COMMIT");
        } catch (error) {
            db.exec("ROLLBACK");
            throw error;
        }
    }

    function history(owner: number): AccountGame[] {
        const games: AccountGame[] = [];
        for (const { mode, entry } of select.iterate(owner)) {
            if ((mode !== "solo" && mode !== "room") || typeof entry !== "string") continue;
            const game: unknown = JSON.parse(entry);
            if (isArchiveEntry(game))
                games.push({ ...game, mode });
        }
        return games;
    }
    return { solo, room, history };
}
