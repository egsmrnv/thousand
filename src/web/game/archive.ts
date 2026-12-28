import type { BotId } from "../../bots/index.ts";
import type { GameNotice } from "./events.ts";
import { GAME_PHASES, SUITS } from "thousand-game";
import type { CompletedRound, TableObservation } from "./types.ts";
import { getTablePlayers } from "./table-model.ts";

// ##############
// Public game history and local statistics.
// Публичная история партий и локальная статистика.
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
    readonly humanPlayerId: number;
    readonly players: readonly HistoryPlayer[];
    readonly rounds: readonly HistoryRound[];
    readonly details?: GameDetails;
};

// ##############
// One local profile per browser archive.
// Один локальный профиль на архив браузера.
// ##############

const MARRIAGE_KINDS = [...Object.values(SUITS), "ace"] as const;
type MarriageKind = typeof MARRIAGE_KINDS[number];
type GameDetails = {
    readonly tricksWon: number;
    readonly tricksPlayed: number;
    readonly roundPoints: number;
    readonly marriages: readonly { readonly kind: MarriageKind; readonly received: number; readonly declared: number }[];
};

export type LocalProfile = GameDetails & {
    readonly games: number;
    readonly wins: number;
    readonly score: number;
    readonly talonsTaken: number;
    readonly contractsDone: number;
    readonly bestContract: number | null;
    readonly detailedGames: number;
};

function emptyDetails() {
    return { tricksWon: 0, tricksPlayed: 0, roundPoints: 0, marriages: MARRIAGE_KINDS.map(kind => ({ kind, received: 0, declared: 0 })) };
}

function getGameDetails(history: readonly CompletedRound[], playerId: number): GameDetails {
    const details = emptyDetails();
    for (const round of history) {
        if (!round.result.players.find(score => score.playerId === playerId)?.isActive)
            continue;

        for (const player of round.players) {
            details.tricksPlayed += player.tricksWon;
            if (player.playerId === playerId) {
                details.tricksWon += player.tricksWon;
                details.roundPoints += player.roundPoints;
            }
        }

        for (const pair of round.ownMarriages) {
            const counter = details.marriages[MARRIAGE_KINDS.indexOf(pair.kind)];
            counter.received++;
            if (pair.declared)
                counter.declared++;
        }
    }
    return details;
}

/** Rebuild from unique finished games. Only final scores include all penalties and resets.
 * Собираем профиль из уникальных завершённых партий. Итоговый счёт учитывает все штрафы и обнуления.
 */
export function getLocalProfile(archive: readonly ArchiveEntry[]): LocalProfile {
    const totals = emptyDetails();
    let wins = 0;
    let score = 0;
    let talonsTaken = 0;
    let contractsDone = 0;
    let bestContract: number | null = null;
    let detailedGames = 0;

    for (const game of archive) {
        const human = game.players.find(player => player.playerId === game.humanPlayerId);
        if (!human)
            throw new Error("Missing local player in archive.");

        score += human.points;
        if (game.winnerId === human.playerId)
            wins++;

        // Each scored contract follows one talon, including resignations.
        // В каждой зачтённой раздаче заказчик брал один прикуп, в том числе при росписи.
        for (const round of game.rounds) {
            if (round.contractorId !== human.playerId)
                continue;
            talonsTaken++;
            if (round.outcome === "fulfilled") {
                contractsDone++;
                bestContract = Math.max(bestContract ?? 0, round.amount);
            }
        }

        if (!game.details)
            continue;
        detailedGames++;
        totals.tricksWon += game.details.tricksWon;
        totals.tricksPlayed += game.details.tricksPlayed;
        totals.roundPoints += game.details.roundPoints;
        for (const [index, pair] of game.details.marriages.entries()) {
            totals.marriages[index].received += pair.received;
            totals.marriages[index].declared += pair.declared;
        }
    }
    return { games: archive.length, wins, score, talonsTaken, contractsDone, bestContract, detailedGames, ...totals };
}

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

/** Group in command order, including attempts with no score row yet.
 * Группируем в порядке команд, включая попытки без итоговой строки.
 */
export function groupHistory(rounds: readonly HistoryRound[], notices: readonly GameNotice[]) {
    const groups = new Map<number, { number: number; result?: HistoryRound; attempts: GameNotice[][] }>();
    for (const result of rounds)
        groups.set(result.number, { number: result.number, result, attempts: [] });

    for (const item of notices) {
        let group = groups.get(item.roundNumber);
        if (!group) {
            group = { number: item.roundNumber, attempts: [] };
            groups.set(item.roundNumber, group);
        }

        const last = group.attempts.at(-1);
        if (last?.[0].dealAttempt === item.dealAttempt)
            last.push(item);
        else
            group.attempts.push([item]);
    }

    return [...groups.values()].sort((a, b) => a.number - b.number);
}

export function createArchiveEntry(id: string, observation: TableObservation, getBotId: (playerId: number) => BotId | undefined): ArchiveEntry {
    if (observation.phase !== GAME_PHASES.FINISHED || observation.winnerId === null)
        throw new Error("Cannot archive an unfinished game.");

    return {
        id, finishedAt: Date.now(), winnerId: observation.winnerId, humanPlayerId: observation.playerId,
        players: getHistoryPlayers(observation, getBotId),
        rounds: getHistoryRounds(observation.roundHistory),
        details: getGameDetails(observation.roundHistory, observation.playerId)
    };
}

// ##############
// Archive storage.
// Хранилище архива.
// ##############

const STORAGE_KEY = "thousand.gameArchive";
const STORAGE_VERSION = 5;

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isInteger(value: unknown): value is number {
    return typeof value === "number" && Number.isSafeInteger(value);
}

function isCount(value: unknown): value is number {
    return isInteger(value) && value >= 0;
}

function isGameDetails(value: unknown): value is GameDetails {
    if (!isRecord(value) || !isCount(value.tricksPlayed) || !isCount(value.tricksWon) || value.tricksWon > value.tricksPlayed || !isCount(value.roundPoints))
        return false;

    const pairs = value.marriages;
    return Array.isArray(pairs) && pairs.length === MARRIAGE_KINDS.length && pairs.every((pair, index) => isRecord(pair) && pair.kind === MARRIAGE_KINDS[index] && isCount(pair.received) && isCount(pair.declared) && pair.declared <= pair.received);
}

function isHistoryPlayer(value: unknown): value is HistoryPlayer {
    return isRecord(value) && isInteger(value.playerId) && isRecord(value.name) && typeof value.name.ru === "string" && typeof value.name.en === "string" && typeof value.symbol === "string" && isInteger(value.points);
}

function isHistoryScore(value: unknown): value is HistoryRound["scores"][number] {
    return isRecord(value) && isInteger(value.playerId) && isInteger(value.total) && isInteger(value.delta);
}

function isHistoryRound(value: unknown): value is HistoryRound {
    return isRecord(value) && isInteger(value.number) && value.number > 0 && isInteger(value.contractorId) && isInteger(value.amount) && value.amount > 0 && (value.outcome === "fulfilled" || value.outcome === "failed" || value.outcome === "resigned") && Array.isArray(value.scores) && value.scores.every(isHistoryScore);
}

export function isArchiveEntry(value: unknown): value is ArchiveEntry {
    if (!isRecord(value))
        return false;

    const { id, finishedAt, winnerId, players, rounds, details } = value;
    if (details !== undefined && !isGameDetails(details))
        return false;

    if (typeof id !== "string" || id.length === 0 || !isInteger(finishedAt) || finishedAt < 0 || finishedAt > 8_640_000_000_000_000 || !isInteger(winnerId))
        return false;

    if (!Array.isArray(players) || players.length < 2 || players.length > 4 || !players.every(isHistoryPlayer) || !Array.isArray(rounds) || !rounds.every(isHistoryRound))
        return false;

    const playerIds = new Set(players.map(player => player.playerId));
    if (playerIds.size !== players.length || !playerIds.has(winnerId))
        return false;

    if (!isInteger(value.humanPlayerId) || !playerIds.has(value.humanPlayerId))
        return false;

    const roundNumbers = new Set(rounds.map(round => round.number));
    return roundNumbers.size === rounds.length && rounds.every(round => playerIds.has(round.contractorId) && round.scores.length === playerIds.size && new Set(round.scores.map(score => score.playerId)).size === playerIds.size && round.scores.every(score => playerIds.has(score.playerId)));
}

function copyArchiveEntry({ id, finishedAt, winnerId, humanPlayerId, players, rounds, details }: ArchiveEntry): ArchiveEntry {
    return {
        id, finishedAt, winnerId, humanPlayerId,
        ...(details ? { details: {
            tricksWon: details.tricksWon, tricksPlayed: details.tricksPlayed, roundPoints: details.roundPoints,
            marriages: details.marriages.map(({ kind, received, declared }) => ({ kind, received, declared }))
        } } : {}),
        players: players.map(({ playerId, name, symbol, points }) => ({ playerId, name: { ru: name.ru, en: name.en }, symbol, points })),
        rounds: rounds.map(({ number, contractorId, amount, outcome, scores }) => ({ number, contractorId, amount, outcome, scores: scores.map(({ playerId, total, delta }) => ({ playerId, total, delta })) }))
    };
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

function getStoredGames(stored: Record<string, unknown> | null): ArchiveEntry[] {
    if (!stored || !isInteger(stored.version) || stored.version < 1 || stored.version > STORAGE_VERSION || !Array.isArray(stored.games))
        return [];

    // v1 and v2 seated the local player at zero. Discard legacy logs without decoding their contents.
    // В v1 и v2 человек занимал место 0. Прежние журналы отбрасываем без разбора событий.
    const legacySeat = stored.version < 3;
    const hasDetails = stored.version >= 5;
    return stored.games.filter(isRecord).map(({ id, finishedAt, winnerId, humanPlayerId, players, rounds, details }) => ({
        id, finishedAt, winnerId, humanPlayerId: legacySeat ? 0 : humanPlayerId, players, rounds, ...(hasDetails && isGameDetails(details) ? { details } : {})
    })).filter(isArchiveEntry);
}

function mergeArchive(persisted: readonly ArchiveEntry[], games: readonly ArchiveEntry[]): ArchiveEntry[] {
    const entries = new Map<string, ArchiveEntry>();
    for (const entry of [...persisted, ...games])
        if (!entries.has(entry.id))
            entries.set(entry.id, copyArchiveEntry(entry));

    return [...entries.values()].sort((first, second) => second.finishedAt - first.finishedAt);
}

export function readGameArchive(): ArchiveEntry[] {
    try
    {
        const stored = parseGameArchive(localStorage.getItem(STORAGE_KEY));
        return mergeArchive(getStoredGames(stored), []);
    }
    catch
    {
        return [];
    }
}

export function storeGameArchive(games: readonly ArchiveEntry[]): boolean {
    // (!) Persist results and local counters only, never the controller or hidden hands.
    // (!) Сохраняем только результаты и личные счётчики, не контроллер и закрытые руки.
    try
    {
        const stored = parseGameArchive(localStorage.getItem(STORAGE_KEY));
        if (typeof stored?.version === "number" && stored.version > STORAGE_VERSION)
            return false;

        const merged = mergeArchive(getStoredGames(stored), games.filter(isArchiveEntry));
        localStorage.setItem(STORAGE_KEY, JSON.stringify({ version: STORAGE_VERSION, games: merged }));
        return true;
    }
    catch
    {
        // > The archive remains available in memory if storage is unavailable.
        return false;
    }
}
