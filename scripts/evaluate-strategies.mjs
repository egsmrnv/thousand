import { pathToFileURL } from "node:url";
import { createGameRules } from "thousand-game";
import { chooseBotDecision, chooseRandomDecision, getBotProfile } from "../src/bots/index.ts";
import { simulationRandom, tournamentRange, TOURNAMENT_ROUND_LIMIT } from "./simulation-random.mjs";
import { simulateBotGame } from "./simulate-bots.mjs";
import { tournamentSeats } from "./tournament-schedule.mjs";

function withoutMemory(observation, profile, stage, random) {
    return chooseBotDecision({ ...observation, memory: undefined }, profile, stage, random);
}

function pairedMatch(lineup, seed, seat, alternative, rules, roundLimit) {
    return simulateBotGame(lineup, seed, {
        rules, roundLimit, strategy: (observation, profile, stage, random) =>
            (observation.playerId === seat ? alternative : chooseBotDecision)(observation, profile, stage, random)
    });
}

// One observation for uncertainty is a complete seed block, including every rotation.
export function summarizePairs(blocks, random) {
    const pairs = blocks.reduce((sum, block) => sum + block.pairs, 0);
    const nativeWins = blocks.reduce((sum, block) => sum + block.nativeWins, 0);
    const alternativeWins = blocks.reduce((sum, block) => sum + block.alternativeWins, 0);
    const nativeLimited = blocks.reduce((sum, block) => sum + block.nativeLimited, 0);
    const alternativeLimited = blocks.reduce((sum, block) => sum + block.alternativeLimited, 0);
    const delta = (nativeWins - alternativeWins) / pairs;
    let interval95 = null;
    if (blocks.length > 1) {
        const means = [];
        for (let draw = 0; draw < 2000; draw++) {
            let difference = 0;
            let total = 0;
            for (let i = 0; i < blocks.length; i++) {
                const block = blocks[Math.floor(random() * blocks.length)];
                difference += block.nativeWins - block.alternativeWins;
                total += block.pairs;
            }
            means.push(difference / total);
        }
        means.sort((a, b) => a - b);
        interval95 = [means[49], means[1949]];
    }
    return { pairs, nativeWins, alternativeWins, nativeLimited, alternativeLimited, delta, interval95 };
}

export function evaluateStrategies(firstSeed, count, roundLimit = TOURNAMENT_ROUND_LIMIT) {
    const groups = new Map();
    const rules = createGameRules({ allowBidBluff: true });
    let games = 0;
    for (let seed = firstSeed; seed < firstSeed + count; seed++) {
        for (const size of [2, 3, 4]) {
            for (const lineup of tournamentSeats(size, seed)) {
                const native = simulateBotGame(lineup, seed, { rules, roundLimit });
                games++;
                for (const [seat, id] of lineup.entries()) {
                    const difficulty = getBotProfile(id).difficulty;
                    if (difficulty === 0) continue; // EASY already is the random baseline.
                    const alternatives = difficulty === 2 ? [chooseRandomDecision, withoutMemory] : [chooseRandomDecision];
                    for (const alternative of alternatives) {
                        const other = pairedMatch(lineup, seed, seat, alternative, rules, roundLimit);
                        games++;
                        const level = difficulty === 2 ? "HARD" : "NORMAL";
                        const comparison = alternative === withoutMemory ? "withoutMemory" : "random";
                        const key = [size, level, comparison].join("/");
                        if (!groups.has(key)) groups.set(key, new Map());
                        const blocks = groups.get(key);
                        if (!blocks.has(seed)) blocks.set(seed, { pairs: 0, nativeWins: 0, alternativeWins: 0, nativeLimited: 0, alternativeLimited: 0 });
                        const block = blocks.get(seed);
                        block.pairs++;
                        if (native.winner === null) block.nativeLimited++;
                        if (other.winner === null) block.alternativeLimited++;
                        if (native.winner === id) block.nativeWins++;
                        if (other.winner === id) block.alternativeWins++;
                    }
                }
            }
        }
    }
    const comparisons = Object.fromEntries([...groups].map(([key, blocks]) => [key,
        summarizePairs([...blocks.values()], simulationRandom(firstSeed, "bootstrap/" + key))]));
    return { firstSeed, count, games, roundLimit, rules, comparisons };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
    const { firstSeed, count, roundLimit } = tournamentRange(process.argv.slice(2));
    console.log(JSON.stringify(evaluateStrategies(firstSeed, count, roundLimit), null, 2));
}
