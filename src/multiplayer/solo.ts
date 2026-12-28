import type { GameConfiguration, GameRandomSources } from "../web/game/types.ts";
import type { PlayerCommand } from "./protocol.ts";

export type SoloReplay = {
    readonly id: string;
    readonly configuration: GameConfiguration;
    readonly deck: number;
    readonly bots: number;
    readonly commands: PlayerCommand[];
};

// Independent deterministic streams for local play and verification.
// Два независимых потока для одиночной игры и её проверки.
export function soloRandom(deck: number, bots: number): GameRandomSources {
    function stream(seed: number): () => number {
        let state = seed;
        return () => {
            state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
            return state / 2 ** 32;
        };
    }
    return { game: stream(deck), bots: stream(bots) };
}
