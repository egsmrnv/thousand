// Named streams keep decisions independent of the number of draws used by the deck.
import { createHash } from "node:crypto";

export function simulationRandom(seed, stream) {
    if (!Number.isInteger(seed) || seed < 0 || seed > 0xffffffff)
        throw new RangeError("Expected a uint32 simulation seed.");
    let state = createHash("sha256").update(seed + "/" + stream).digest().readUInt32LE();
    return () => {
        state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
        return state / 2 ** 32;
    };
}

export function simulationRange(args) {
    const firstSeed = Number(args[0] ?? 1);
    const count = Number(args[1] ?? 10);
    if (!Number.isSafeInteger(firstSeed) || firstSeed < 0 || !Number.isSafeInteger(count) ||
        count < 1 || firstSeed + count - 1 > 0xffffffff)
        throw new RangeError("Expected a uint32 starting seed and a positive game count within the seed range.");
    return { firstSeed, count };
}

// Comparison batches stop at a common horizon without changing the engine rules.
export const TOURNAMENT_ROUND_LIMIT = 200;

export function tournamentRange(args) {
    const range = simulationRange(args);
    const roundLimit = Number(args[2] ?? TOURNAMENT_ROUND_LIMIT);
    if (!Number.isSafeInteger(roundLimit) || roundLimit < 1)
        throw new RangeError("Expected a positive round limit.");
    return { ...range, roundLimit };
}
