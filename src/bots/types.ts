// ##############
// Computer player types.
// Типы компьютерных игроков.
// ##############

export const BOT_DIFFICULTIES = {
    EASY: 0,
    NORMAL: 1,
    HARD: 2
} as const;

export type BotDifficulty = (typeof BOT_DIFFICULTIES)[keyof typeof BOT_DIFFICULTIES];

/**
 * Конфигурация компьютерного игрока.
 * Computer player configuration.
 */
export type BotConfig = {
    readonly playerId: number;
    readonly difficulty: BotDifficulty;
};