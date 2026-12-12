import type { BotId } from "../../bots/index.ts";
import { GAME_PHASES } from "thousand-game";
import type { CompletedRound, TableObservation } from "./types.ts";
import { getTablePlayers } from "./table-model.ts";

// ##############
// Public game history.
// Публичная история партий.
// ##############

export type HistoryPlayer = {
    readonly playerId: number;
    readonly name: { readonly ru: string; readonly en: string };
    readonly symbol: string;
    readonly points: number;
};

export type HistoryRound = {
    readonly number: number;
    readonly contractorId: number;
    readonly amount: number;
    readonly outcome: "fulfilled" | "failed" | "resigned";
    readonly scores: readonly { readonly playerId: number; readonly total: number; readonly delta: number }[];
};

export type ArchiveEntry = {
    readonly id: string;
    readonly finishedAt: number;
    readonly winnerId: number;
    readonly players: readonly HistoryPlayer[];
    readonly rounds: readonly HistoryRound[];
};

export function getHistoryPlayers(observation: TableObservation, getBotId: (playerId: number) => BotId | undefined): HistoryPlayer[] {
    const english = getTablePlayers(observation, getBotId, "en");
    return getTablePlayers(observation, getBotId, "ru").map((player, index) => ({ playerId: player.playerId, name: { ru: player.name, en: english[index].name }, symbol: player.symbol, points: player.totalPoints }));
}

export function getHistoryRounds(history: readonly CompletedRound[]): HistoryRound[] {
    return history.map(round => ({
        number: round.result.roundNumber,
        contractorId: round.contractPlayerId,
        amount: round.contractAmount,
        outcome: round.result.resigned ? "resigned" : round.result.contractDone ? "fulfilled" : "failed",
        scores: round.result.players.map(score => ({ playerId: score.playerId, total: score.totalPoints, delta: score.totalPoints - score.previousPoints }))
    }));
}

export function createArchiveEntry(id: string, observation: TableObservation, getBotId: (playerId: number) => BotId | undefined): ArchiveEntry {
    if (observation.phase !== GAME_PHASES.FINISHED || observation.winnerId === null)
        throw new Error("Cannot archive an unfinished game.");

    return { id, finishedAt: Date.now(), winnerId: observation.winnerId, players: getHistoryPlayers(observation, getBotId), rounds: getHistoryRounds(observation.roundHistory) };
}

// ##############
// Archive storage.
// Хранилище архива.
// ##############

const STORAGE_KEY = "thousand.gameArchive";
const STORAGE_VERSION = 1;

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isInteger(value: unknown): value is number {
    return typeof value === "number" && Number.isSafeInteger(value);
}

function isHistoryPlayer(value: unknown): value is HistoryPlayer {
    return isRecord(value) && isInteger(value.playerId) && isRecord(value.name) && typeof value.name.ru === "string" && typeof value.name.en === "string" && typeof value.symbol === "string" && isInteger(value.points);
}

function isHistoryScore(value: unknown): value is HistoryRound["scores"][number] {
    return isRecord(value) && isInteger(value.playerId) && isInteger(value.total) && isInteger(value.delta);
}

function isHistoryRound(value: unknown): value is HistoryRound {
    return isRecord(value) && isInteger(value.number) && isInteger(value.contractorId) && isInteger(value.amount) && (value.outcome === "fulfilled" || value.outcome === "failed" || value.outcome === "resigned") && Array.isArray(value.scores) && value.scores.every(isHistoryScore);
}

function isArchiveEntry(value: unknown): value is ArchiveEntry {
    return isRecord(value) && typeof value.id === "string" && isInteger(value.finishedAt) && value.finishedAt >= 0 && value.finishedAt <= 8_640_000_000_000_000 && isInteger(value.winnerId) && Array.isArray(value.players) && value.players.length >= 2 && value.players.length <= 4 && value.players.every(isHistoryPlayer) && value.players.some((player: unknown) => isHistoryPlayer(player) && player.playerId === value.winnerId) && Array.isArray(value.rounds) && value.rounds.every(isHistoryRound);
}

function parseGameArchive(raw: string | null): Record<string, unknown> | null {
    try
    {
        if (raw === null)
            return null;

        const stored: unknown = JSON.parse(raw);
        return isRecord(stored) ? stored : null;
    }
    catch
    {
        return null;
    }
}

export function readGameArchive(): ArchiveEntry[] {
    try
    {
        const stored = parseGameArchive(localStorage.getItem(STORAGE_KEY));
        if (stored?.version !== STORAGE_VERSION || !Array.isArray(stored.games))
            return [];
        return stored.games.filter(isArchiveEntry);
    }
    catch
    {
        return [];
    }
}

export function storeGameArchive(games: readonly ArchiveEntry[]): void {
    // (!) Persist public results only, never the controller or hidden hands.
    // (!) Сохраняем только публичные результаты, не контроллер и закрытые руки.
    try
    {
        const stored = parseGameArchive(localStorage.getItem(STORAGE_KEY));
        if (typeof stored?.version === "number" && stored.version > STORAGE_VERSION)
            return;

        localStorage.setItem(STORAGE_KEY, JSON.stringify({ version: STORAGE_VERSION, games }));
    }
    catch
    {
        // > The archive remains available in memory if storage is unavailable.
    }
}
