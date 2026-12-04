// ##############
// Random operations.
// Операции со случайными числами.
// ##############

/**
 * Получает проверенное случайное число.
 * Returns a validated random sample.
 */
export function randomSample(random: () => number): number {
    const sample = random();

    if (!Number.isFinite(sample) || sample < 0 || sample >= 1)
        throw new Error("Invalid random value.");

    return sample;
}

/**
 * Возвращает случайный индекс массива.
 * Returns a random array index.
 */
export function randomIndex(count: number, random: () => number): number {
    if (!Number.isSafeInteger(count) || count <= 0)
        throw new Error("Invalid random selection size.");

    return Math.floor(randomSample(random) * count);
}

/**
 * Проверяет случайное событие с заданной вероятностью.
 * Evaluates a random event with a given probability.
 */
export function chance(probability: number, random: () => number): boolean {
    if (probability <= 0)
        return false;

    if (probability >= 1)
        return true;

    return randomSample(random) < probability;
}
