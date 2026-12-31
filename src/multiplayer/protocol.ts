import type { PublicProfile } from "./profile.ts";
import type { Card, CardTransfer } from "thousand-game";
import type { GameEventBatch } from "../web/game/events.ts";
import type { GameController, TableObservation } from "../web/game/types.ts";

// ##############
// Room protocol. No seat or player identity in commands.
// Протокол сетевой игры. Команды не задают место или личность.
// ##############

export const DUEL_VERSION = 4;
export const DUEL_PATH = "/__thousand/rooms";

export type PlayerCommand =
    | { kind: "start" | "pass" | "redealTalon" }
    | { kind: "cut"; count: number }
    | { kind: "reviewHand"; redeal: boolean }
    | { kind: "raise" | "order"; amount: number }
    | { kind: "challenge"; check: boolean }
    | { kind: "take"; index: 0 | 1 }
    | { kind: "exchange"; transfers: readonly CardTransfer[] }
    | { kind: "reviewResignation"; resign: boolean }
    | { kind: "play"; card: Card; declareMarriage: boolean };

export type DuelSnapshot = {
    readonly protocol: typeof DUEL_VERSION;
    readonly gameId: string;
    readonly revision: number;
    readonly cursor: number;
    readonly observation: TableObservation;
    readonly batch?: GameEventBatch;
};

export type Lobby = {
    readonly invite: string;
    readonly count: number;
    readonly seat: number;
    readonly players: readonly (PublicProfile | null)[];
};

export type RoomPresence = {
    readonly offline: readonly number[];
    readonly remainingMs: number;
};

export type RoomMessage =
    | { kind: "welcome"; token: string; presence: RoomPresence }
    | { kind: "presence"; presence: RoomPresence }
    | { kind: "lobby"; lobby: Lobby }
    | { kind: "game"; snapshot: DuelSnapshot }
    | { kind: "error"; reason: "auth" | "closed" | "taken" | "invalid" | "replaced" };

export type DuelMove = {
    readonly gameId: string;
    readonly revision: number;
    readonly dealAttempt: number;
    readonly commandId: string;
    readonly command: PlayerCommand;
};

export type DuelController = Pick<GameController, "sessionId" | "humanPlayerId" | "getBotId" | "getObservation" | "getEventCursor"> & {
    readonly send: (command: PlayerCommand) => void;
    readonly subscribe: (receive: (snapshot: DuelSnapshot) => void) => () => void;
};
