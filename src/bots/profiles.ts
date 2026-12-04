
import type { BotProfile, BotLanguage } from "./types.ts";

// ##############
// Computer player profiles.
// Профили компьютерных игроков.
// ##############

export const BOT_PROFILES = {
    aries: {
        name: {
            en: "Aries",
            ru: "Овен"
        },
        symbol: "♈",
        difficulty: 0,
        risk: 2,
        bluff: 1
    },

    taurus: {
        name: {
            en: "Taurus",
            ru: "Телец"
        },
        symbol: "♉",
        difficulty: 1,
        risk: 0,
        bluff: 0
    },

    gemini: {
        name: {
            en: "Gemini",
            ru: "Близнецы"
        },
        symbol: "♊",
        difficulty: 1,
        risk: 1,
        bluff: 2
    },

    cancer: {
        name: {
            en: "Cancer",
            ru: "Рак"
        },
        symbol: "♋",
        difficulty: 0,
        risk: 0,
        bluff: 0
    },

    leo: {
        name: {
            en: "Leo",
            ru: "Лев"
        },
        symbol: "♌",
        difficulty: 2,
        risk: 2,
        bluff: 1
    },

    virgo: {
        name: {
            en: "Virgo",
            ru: "Дева"
        },
        symbol: "♍",
        difficulty: 2,
        risk: 0,
        bluff: 0
    },

    libra: {
        name: {
            en: "Libra",
            ru: "Весы"
        },
        symbol: "♎",
        difficulty: 1,
        risk: 1,
        bluff: 1
    },

    scorpio: {
        name: {
            en: "Scorpio",
            ru: "Скорпион"
        },
        symbol: "♏",
        difficulty: 2,
        risk: 1,
        bluff: 2
    },

    ophiuchus: {
        name: {
            en: "Ophiuchus",
            ru: "Змееносец"
        },
        symbol: "⛎",
        difficulty: 2,
        risk: 2,
        bluff: 2
    },

    sagittarius: {
        name: {
            en: "Sagittarius",
            ru: "Стрелец"
        },
        symbol: "♐",
        difficulty: 0,
        risk: 2,
        bluff: 2
    },

    capricorn: {
        name: {
            en: "Capricorn",
            ru: "Козерог"
        },
        symbol: "♑",
        difficulty: 1,
        risk: 0,
        bluff: 1
    },

    aquarius: {
        name: {
            en: "Aquarius",
            ru: "Водолей"
        },
        symbol: "♒",
        difficulty: 1,
        risk: 2,
        bluff: 0
    },

    pisces: {
        name: {
            en: "Pisces",
            ru: "Рыбы"
        },
        symbol: "♓",
        difficulty: 0,
        risk: 1,
        bluff: 0
    }
} as const satisfies Record<string, BotProfile>;

export type BotId = keyof typeof BOT_PROFILES;

export const BOT_IDS = Object.freeze(Object.keys(BOT_PROFILES) as BotId[]);

// (!) Protect permanent profiles from runtime modification.
for (const profile of Object.values(BOT_PROFILES))
{
    Object.freeze(profile.name);
    Object.freeze(profile);
}

Object.freeze(BOT_PROFILES);

// ##############
// Computer player profile operations.
// Операции с профилями компьютерных игроков.
// ##############

export function getBotProfile(botId: BotId): BotProfile {
    return BOT_PROFILES[botId];
}

export function getBotName(botId: BotId, language: BotLanguage): string {
    return BOT_PROFILES[botId].name[language];
}

export function getBotSymbol(botId: BotId): string {
    return BOT_PROFILES[botId].symbol;
}

/**
 * Случайно выбирает уникальных компьютерных соперников.
 * Randomly selects unique computer opponents.
 *
 * @param count - Number of bots. / Количество ботов.
 * @param random - Random source. / Генератор случайных чисел.
 */
export function pickBotIds(count: number, random: () => number = Math.random): BotId[] {
    if (!Number.isSafeInteger(count) || count < 0 || count > BOT_IDS.length)
        throw new Error("Invalid bot count.");

    const available = [...BOT_IDS];
    const selected: BotId[] = [];

    for (let i = 0; i < count; i++)
    {
        const sample = random();

        if (!Number.isFinite(sample) || sample < 0 || sample >= 1)
            throw new Error("Invalid random value.");

        const index = Math.floor(sample * available.length);

        selected.push(available[index]);
        available.splice(index, 1);
    }

    return selected;
}