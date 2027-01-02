import { GAME_PHASES, RANKS, SUITS } from "thousand-game";
import type { Card, GameRules } from "thousand-game";
import { createRoomControllers } from "../web/game/controller.ts";
import { getAutomaticAction, getAutomaticDelay, runAutomaticAction } from "../web/game/automation.ts";
import type { GameController, GameRandomSources, GameUpdate } from "../web/game/types.ts";
import type { GameEventBatch } from "../web/game/events.ts";
import { DUEL_VERSION } from "../multiplayer/protocol.ts";
import type { DuelSnapshot } from "../multiplayer/protocol.ts";

// ##############
// Transport boundary. Only human commands are accepted.
// Граница транспорта. Принимаются только команды человека.
// ##############

export function isRecord(value: unknown): value is Record<string, unknown> {
    return value !== null && typeof value === "object" && !Array.isArray(value);
}

function isCard(value: unknown): value is Card {
    return isRecord(value) && Object.keys(value).length === 2 && Object.values(SUITS).some(suit => suit === value.suit) && Object.values(RANKS).some(rank => rank === value.rank);
}

function integer(value: unknown): value is number {
    return typeof value === "number" && Number.isSafeInteger(value);
}

export function execute(controller: GameController, command: unknown): GameUpdate | void {
    if (!isRecord(command))
        throw new Error("Missing command.");

    const size = Object.keys(command).length;
    switch (command.kind) {
        case "start":
            if (size === 1) return controller.start();
            break;
        case "cut":
            if (size === 2 && integer(command.count)) return controller.cut(command.count);
            break;
        case "reviewHand":
            if (size === 2 && typeof command.redeal === "boolean") return controller.reviewHand(command.redeal);
            break;
        case "pass":
            if (size === 1) return controller.pass();
            break;
        case "raise":
            if (size === 2 && integer(command.amount)) return controller.raise(command.amount);
            break;
        case "challenge":
            if (size === 2 && typeof command.check === "boolean") return controller.challenge(command.check);
            break;
        case "take":
            if (size === 2 && (command.index === 0 || command.index === 1)) return controller.take(command.index);
            break;
        case "redealTalon":
            if (size === 1) return controller.redealTalon();
            break;
        case "exchange": {
            if (size !== 2 || !Array.isArray(command.transfers) || command.transfers.length > 2)
                break;

            const transfers = [];
            for (const transfer of command.transfers) {
                if (!isRecord(transfer) || Object.keys(transfer).length !== 2 || !integer(transfer.recipientId) || !isCard(transfer.card))
                    throw new Error("Invalid transfer.");
                transfers.push({ recipientId: transfer.recipientId, card: transfer.card });
            }
            return controller.exchange(transfers);
        }
        case "order":
            if (size === 2 && integer(command.amount)) return controller.order(command.amount);
            break;
        case "reviewResignation":
            if (size === 2 && typeof command.resign === "boolean") return controller.reviewResignation(command.resign);
            break;
        case "play":
            if (size === 3 && isCard(command.card) && typeof command.declareMarriage === "boolean")
                return controller.play(command.card, command.declareMarriage);
            break;
    }
    throw new Error("Invalid player command.");
}

// ##############
// One game, individual private projections. The server owns automatic steps.
// Одна партия, адресные снимки. Автоматические этапы ведёт сервер.
// ##############

// JSON object field order does not change the identity of a command.
// Порядок полей JSON не меняет идентичность команды.
function canonical(value: unknown): unknown {
    if (Array.isArray(value))
        return value.map(canonical);
    if (isRecord(value))
        return Object.fromEntries(Object.keys(value).sort().map(key => [key, canonical(value[key])]));
    return value;
}

export function createRoom(rules: Partial<GameRules> = {}, random: GameRandomSources = {}, count: 2 | 3 | 4 = 2, sessionId?: string) {
    const seats = createRoomControllers(count, rules, random, sessionId);
    const host = seats[0];
    const gameId = host.sessionId;
    let revision = 1;
    let batch: GameEventBatch | undefined = host.start().batch;
    const receipts = new Map<string, { signature: string; revision: number }>();

    function commit(update: GameUpdate | void): void {
        // (!) A skipped review still transfers control without producing an event.
        // (!) Пропуск проверки передаёт очередь даже без игрового события.
        revision++;
        batch = update?.batch;
    }

    function move(seat: number, input: unknown): number {
        if (!isRecord(input) || Object.keys(input).length !== 5 || input.gameId !== gameId || typeof input.commandId !== "string" || !/^[\w-]{1,64}$/.test(input.commandId))
            throw new Error("Invalid move.");

        const key = seat + "/" + input.commandId;
        const signature = JSON.stringify([input.revision, input.dealAttempt, canonical(input.command)]);
        const receipt = receipts.get(key);
        if (receipt) {
            if (receipt.signature !== signature)
                throw new Error("Reused command ID.");
            return receipt.revision;
        }

        const controller = seats[seat];
        if (input.revision !== revision || input.dealAttempt !== controller.getObservation().dealAttempt)
            throw new Error("Stale move.");

        commit(execute(controller, input.command));
        receipts.set(key, { signature, revision });
        return revision;
    }

    function read(seat: number, previous: number): DuelSnapshot {
        const controller = seats[seat];
        return {
            protocol: DUEL_VERSION, gameId, revision,
            cursor: controller.getEventCursor(),
            observation: controller.getObservation(),
            ...(previous === revision - 1 && batch ? { batch: structuredClone(batch) } : {})
        };
    }

    function pendingStep() {
        const observation = host.getObservation();
        const action = getAutomaticAction(observation);
        if (action !== "deal" && action !== "continueTrick" && action !== "score")
            return null;

        const expected = revision;
        return {
            delay: getAutomaticDelay(action, observation),
            advance(): void {
                if (expected !== revision)
                    return;

                commit(runAutomaticAction(host, action));
            }
        };
    }

    return { read, move, pendingStep, hasReceipt: (seat: number, commandId: string): boolean => receipts.has(seat + "/" + commandId), get revision() { return revision; }, get receiptCount() { return receipts.size; }, get finished() { return host.getObservation().phase === GAME_PHASES.FINISHED; } };
}
