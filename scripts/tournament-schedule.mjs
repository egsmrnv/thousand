import { BOT_IDS } from "../src/bots/index.ts";
import { simulationRandom } from "./simulation-random.mjs";

// Cyclic blocks on 13 seats. At each table size each pair meets in one base lineup.
const blocks = {
    2: [[0, 1], [0, 2], [0, 3], [0, 4], [0, 5], [0, 6]],
    3: [[0, 1, 4], [0, 2, 7]],
    4: [[0, 1, 3, 9]]
};

export function* tournamentSeats(size, seed) {
    const ids = [...BOT_IDS];
    const random = simulationRandom(seed, "lineups");
    for (let i = ids.length - 1; i > 0; i--) {
        const j = Math.floor(random() * (i + 1));
        [ids[i], ids[j]] = [ids[j], ids[i]];
    }

    for (const offsets of blocks[size]) {
        for (let start = 0; start < ids.length; start++) {
            const lineup = offsets.map(offset => ids[(start + offset) % ids.length]);
            for (let seat = 0; seat < size; seat++)
                yield [...lineup.slice(seat), ...lineup.slice(0, seat)];
        }
    }
}
