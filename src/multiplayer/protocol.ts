import { BACKGROUNDS } from "./backgrounds.ts";
import type { CatalogBackground } from "./backgrounds.ts";
import type { PublicProfile } from "./profile.ts";
import type { Card, CardTransfer } from "thousand-game";
import type { GameEventBatch } from "../web/game/events.ts";
import type { GameController, TableObservation } from "../web/game/types.ts";

// ##############
// Room protocol. No seat or player identity in commands.
// Протокол сетевой игры. Команды не задают место или личность.
// ##############

export const DUEL_VERSION = 7;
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

export type TableBackground = CatalogBackground | "personal";
export const TABLE_BACKGROUNDS: readonly TableBackground[] = ["personal", ...BACKGROUNDS.map(item => item.id)];
export type BackgroundPreview = { readonly background: TableBackground } | { readonly background: "uploaded"; readonly jpeg: string };
export type RoomAppearance = {
    readonly revision: number;
    readonly background: TableBackground | "uploaded";
    readonly jpeg?: string;
    readonly allowed: boolean;
};
export const DEFAULT_ROOM_APPEARANCE: RoomAppearance = Object.freeze({ revision: 0, background: "personal", allowed: false });

export type AppearanceChange =
    | { kind: "uploadBackground"; jpeg: string }
    | { kind: "setTableBackground"; background: TableBackground }
    | { kind: "setBackgroundPermission"; allowed: boolean };

export type CommandResult = {
    readonly gameId: string;
    readonly commandId: string;
    readonly currentRevision: number;
} & ({ readonly accepted: true; readonly revision: number } | { readonly accepted: false });

export type RoomMessage =
    | { kind: "welcome"; token: string; presence: RoomPresence; appearance: RoomAppearance }
    | { kind: "appearance"; appearance: RoomAppearance; rejected?: boolean }
    | { kind: "presence"; presence: RoomPresence }
    | { kind: "lobby"; lobby: Lobby }
    | { kind: "game"; snapshot: DuelSnapshot }
    | ({ kind: "commandResult" } & CommandResult)
    | { kind: "error"; reason: "auth" | "closed" | "taken" | "invalid" | "replaced" };

export type DuelMove = {
    readonly gameId: string;
    readonly revision: number;
    readonly dealAttempt: number;
    readonly commandId: string;
    readonly command: PlayerCommand;
};

export type DuelController = Pick<GameController, "sessionId" | "humanPlayerId" | "getBotId" | "getObservation" | "getEventCursor"> & {
    readonly changeAppearance: (revision: number, change: AppearanceChange) => void;
    readonly send: (command: PlayerCommand) => boolean;
    readonly subscribe: (receive: (snapshot: DuelSnapshot) => void) => () => void;
};
