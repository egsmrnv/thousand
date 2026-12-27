import type { GameEventBatch } from "../game/events.ts";
import type { TableObservation } from "../game/types.ts";
import type { UserPreferences } from "../preferences/types.ts";
import { CARD_PLAY_UNITS, DEAL_INTERVAL_UNITS, DECK_CUT_UNITS, getAnimationDuration, getDeckReviewDuration } from "../timing.ts";
import type { BotSpeed } from "../timing.ts";

const INTERFACE_SOUNDS = ["hover", "hover-base", "hover-card", "click"] as const;
export const CARD_SOUNDS = ["shuffle", "cut", "deal", "play"] as const;
export const EVENT_SOUNDS = ["marriage", "marriage-own", "round-win", "round-loss", "game-win", "game-loss"] as const;
export type GameSound = typeof CARD_SOUNDS[number] | typeof EVENT_SOUNDS[number];
export type SoundCue<Name extends string = GameSound> = { readonly name: Name; readonly delay: number; readonly rate: number };

export type InterfaceSound = typeof INTERFACE_SOUNDS[number];
export type SoundName = GameSound | InterfaceSound;

// Match the short UI transients without changing the original recordings.
// Выравниваем громкость коротких тиков, сохраняя исходные записи.
const SAMPLE_GAIN: Partial<Record<SoundName, number>> = {
    hover: 4,
    "hover-base": 1.25,
    "hover-card": .5,
    click: 2.5
};

export const SOUND_GROUPS = [
    { toggle: "interfaceSounds", level: "interfaceVolume", sounds: INTERFACE_SOUNDS, gain: 1 },
    { toggle: "cardSounds", level: "cardVolume", sounds: CARD_SOUNDS, gain: 2 },
    { toggle: "eventSounds", level: "eventVolume", sounds: EVENT_SOUNDS, gain: 2 }
] as const;

export function getGroupGain(group: typeof SOUND_GROUPS[number], audio: UserPreferences["audio"]): number {
    return audio[group.toggle] ? group.gain * audio.volume * audio[group.level] / 10000 : 0;
}

export function getSoundGain(name: SoundName, audio: UserPreferences["audio"]): number {
    const group = SOUND_GROUPS.find(group => group.sounds.some(sound => sound === name));
    return group ? getGroupGain(group, audio) * (SAMPLE_GAIN[name] ?? 1) : 0;
}

const CUT_SWEEP_MS = 390;
const DEAL_SWEEP_MS = 150;

// Small pitch differences without consuming any of the game's random streams.
// Слегка меняем высоту звука, не расходуя случайные числа партии.
const CARD_RATES = [1, .95, 1.06, 1.02, .98, 1.04, .96];

/** Schedule from confirmed events only. Delays are in milliseconds.
 * Планируем звук только по подтверждённым событиям. Задержки в миллисекундах.
 */
export function getGameSounds(batch: GameEventBatch, before: Pick<TableObservation, "playerId" | "contract" | "players">, speed: BotSpeed, gameAnimations: boolean): SoundCue[] {
    const cues: SoundCue[] = [];
    const { playerId, contract } = before;
    let shuffleDelay = 0;

    function add(name: GameSound, delay = 0, rate = 1): void {
        cues.push({ name, delay, rate });
    }

    for (const event of batch.events) {
        switch (event.kind) {
            case "deckCut":
                add("cut");
                shuffleDelay = gameAnimations ? getAnimationDuration(DECK_CUT_UNITS, speed) + getDeckReviewDuration(event.outcome === 2, speed) : CUT_SWEEP_MS;
                break;
            case "deckShuffled":
                add("shuffle", shuffleDelay);
                break;
            case "cardsDealt": {
                // One soft sweep covers a group of flights at higher speeds.
                // На высокой скорости один шорох сопровождает несколько вылетающих карт.
                const stride = Math.max(1, Math.round(DEAL_SWEEP_MS / getAnimationDuration(DEAL_INTERVAL_UNITS, speed)));
                for (let index = 0; index < (gameAnimations ? event.cardCount : 1); index += stride)
                    add("deal", getAnimationDuration(index * DEAL_INTERVAL_UNITS, speed), CARD_RATES[(index / stride) % CARD_RATES.length]);
                break;
            }
            case "cardPlayed":
                add("play", 0, CARD_RATES[batch.sequence % CARD_RATES.length]);
                break;
            case "marriageDeclared":
                add(event.playerId === playerId ? "marriage-own" : "marriage", gameAnimations ? getAnimationDuration(CARD_PLAY_UNITS, speed) : 100);
                break;
            case "roundScored":
                // The final game result replaces the round cue. A sitting dealer has no side.
                // Итог партии заменяет сигнал раздачи. Пропускающий сдающий не участвует в розыгрыше.
                if (event.winnerId !== null)
                    add(event.winnerId === playerId ? "game-win" : "game-loss");
                else if (contract !== null && before.players.some(player => player.playerId === playerId && player.isActive))
                    add((contract.playerId === playerId) === event.contractDone ? "round-win" : "round-loss");
                break;
        }
    }

    return cues;
}
