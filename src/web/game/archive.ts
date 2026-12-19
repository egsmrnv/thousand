import type { BotId } from "../../bots/index.ts";
import { copyNotice, NOTICE_KINDS } from "./events.ts";
import type { GameNotice } from "./events.ts";
import { GAME_PHASES, BOLT_PENALTY_LIMIT, BANANAS_COUNT, SCORE_RESET_VALUE, SUITS } from "thousand-game";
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
    readonly humanPlayerId: number;
    readonly players: readonly HistoryPlayer[];
    readonly notices: readonly GameNotice[];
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

    return { id, finishedAt: Date.now(), winnerId: observation.winnerId, humanPlayerId: observation.playerId, players: getHistoryPlayers(observation, getBotId), rounds: getHistoryRounds(observation.roundHistory), notices: observation.notices.map(copyNotice) };
}

// ##############
// Archive storage.
// Хранилище архива.
// ##############

const STORAGE_KEY = "thousand.gameArchive";
const STORAGE_VERSION = 3;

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

function isNotice(item: unknown, players: ReadonlySet<number>): item is GameNotice {
    if (!isRecord(item))
        return false;

    const { roundNumber, dealAttempt, playerId, kind, value } = item;
    if (!isInteger(roundNumber) || roundNumber < 1 || !isInteger(dealAttempt) || dealAttempt < roundNumber || !isInteger(playerId) || !players.has(playerId))
        return false;

    if (!NOTICE_KINDS.some(name => name === kind) || !isInteger(value))
        return false;

    if (kind === "banana")
        return value >= 0 && value < BANANAS_COUNT;

    if (kind === "trump")
        return Object.values(SUITS).some(suit => suit === value);

    if (kind === "scoreReset")
        return Math.abs(value) === SCORE_RESET_VALUE;

    if (kind === "trick" || kind === "remainingTalon")
        return value >= 0;

    if (kind === "attempt" || kind === "handRedeal" || kind === "talonRedeal" || kind === "pass" || kind === "resignation")
        return value === 0;

    return value > 0 && (kind !== "bolt" || value <= BOLT_PENALTY_LIMIT);
}

function isArchiveEntry(value: unknown): value is ArchiveEntry {
    if (!isRecord(value))
        return false;

    const { id, finishedAt, winnerId, players, rounds } = value;
    if (typeof id !== "string" || id.length === 0 || !isInteger(finishedAt) || finishedAt < 0 || finishedAt > 8_640_000_000_000_000 || !isInteger(winnerId))
        return false;

    if (!Array.isArray(players) || players.length < 2 || players.length > 4 || !players.every(isHistoryPlayer) || !Array.isArray(rounds) || !rounds.every(isHistoryRound))
        return false;

    const playerIds = new Set(players.map(player => player.playerId));
    if (playerIds.size !== players.length || !playerIds.has(winnerId))
        return false;

    if (!isInteger(value.humanPlayerId) || !playerIds.has(value.humanPlayerId) || !Array.isArray(value.notices))
        return false;

    let previous: GameNotice | undefined;
    for (const item of value.notices) {
        if (!isNotice(item, playerIds))
            return false;
        if (previous && (item.roundNumber < previous.roundNumber || item.dealAttempt < previous.dealAttempt || (item.roundNumber !== previous.roundNumber && item.dealAttempt === previous.dealAttempt)))
            return false;
        previous = item;
    }

    const roundNumbers = new Set(rounds.map(round => round.number));
    return roundNumbers.size === rounds.length && rounds.every(round => playerIds.has(round.contractorId) && round.scores.length === playerIds.size && new Set(round.scores.map(score => score.playerId)).size === playerIds.size && round.scores.every(score => playerIds.has(score.playerId)));
}

function copyArchiveEntry({ id, finishedAt, winnerId, humanPlayerId, players, rounds, notices }: ArchiveEntry): ArchiveEntry {
    return {
        id, finishedAt, winnerId, humanPlayerId,
        notices: notices.map(copyNotice),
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
    if ((stored?.version !== 1 && stored?.version !== 2 && stored?.version !== STORAGE_VERSION) || !Array.isArray(stored.games))
        return [];

    return stored.games.filter(isRecord).map<unknown>(game => {
        const notices = stored.version === 1 ? [] : game.notices;
        if (!Array.isArray(notices))
            return null;

        // v1 and v2 always seated the local player at zero.
        // В v1 и v2 человек всегда занимал место 0.
        const humanPlayerId = stored.version === STORAGE_VERSION ? game.humanPlayerId : 0;
        return { ...game, humanPlayerId, notices: notices.map(item => {
            if (!Array.isArray(item) || item.length !== 5)
                return null;

            const [roundNumber, dealAttempt, playerId, kind, value] = item;
            return { roundNumber, dealAttempt, playerId, kind, value };
        }) };
    }).filter(isArchiveEntry);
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

export function storeGameArchive(games: readonly ArchiveEntry[]): void {
    // (!) Persist public results only, never the controller or hidden hands.
    // (!) Сохраняем только публичные результаты, не контроллер и закрытые руки.
    try
    {
        const stored = parseGameArchive(localStorage.getItem(STORAGE_KEY));
        if (typeof stored?.version === "number" && stored.version > STORAGE_VERSION)
            return;

        const merged = mergeArchive(getStoredGames(stored), games.filter(isArchiveEntry));
        const entries = merged.map(game => ({ ...game, notices: game.notices.map(item => [item.roundNumber, item.dealAttempt, item.playerId, item.kind, item.value]) }));
        localStorage.setItem(STORAGE_KEY, JSON.stringify({ version: STORAGE_VERSION, games: entries }));
    }
    catch
    {
        // > The archive remains available in memory if storage is unavailable.
    }
}
