import assert from 'node:assert/strict';
import test from 'node:test';
import { simulateGame } from '../scripts/simulate.mjs';

for (const players of [2, 3, 4]) {
    test(`complete reproducible game with ${players} players`, () => {
        const result = simulateGame(players, 42);
        assert.deepEqual(simulateGame(players, 42), result);
    });
}
