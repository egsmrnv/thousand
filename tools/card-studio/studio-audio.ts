import { getSoundGain } from "../../src/web/audio/game-sounds.ts";
import type { SoundCue, SoundName } from "../../src/web/audio/game-sounds.ts";
import type { UserPreferences } from "../../src/web/preferences/types.ts";

export type SampleFolder = "sounds" | "audio";

// Cache only within a single demonstration. A replacement must be audible on the next click.
// Кэшируем только в пределах одного показа, чтобы сразу слышать замену файла.
export async function playSamples(context: AudioContext, folder: SampleFolder, cues: readonly SoundCue<SoundName>[], settings: UserPreferences["audio"], signal: AbortSignal): Promise<number> {
    const samples = new Map<SoundName, AudioBuffer>();
    const names = new Set(cues.map(cue => cue.name).filter(name => getSoundGain(name, settings) > 0));

    async function load(name: SoundName): Promise<void> {
        const file = `${folder}/${name}.wav`;
        try {
            const response = await fetch(`${import.meta.env.BASE_URL}${file}`, { cache: "no-store", signal });
            if (!response.ok)
                throw new Error();
            samples.set(name, await context.decodeAudioData(await response.arrayBuffer()));
        } catch {
            throw new Error(file);
        }
    }

    await Promise.all([context.resume(), ...Array.from(names, load)]);
    if (signal.aborted)
        return 0;
    if (context.state !== "running")
        throw new Error();

    const start = context.currentTime;
    let duration = 0;
    const sources: AudioBufferSourceNode[] = [];
    signal.addEventListener("abort", () => sources.forEach(source => source.stop()), { once: true });
    for (const { name, rate, delay } of cues) {
        const buffer = samples.get(name);
        if (!buffer)
            continue;

        const source = context.createBufferSource();
        const gain = context.createGain();
        gain.gain.value = getSoundGain(name, settings);
        source.buffer = buffer;
        source.playbackRate.value = rate;
        source.connect(gain).connect(context.destination);
        source.onended = () => {
            source.disconnect();
            gain.disconnect();
        };
        source.start(start + delay / 1000);
        sources.push(source);
        duration = Math.max(duration, delay + 1000 * buffer.duration / rate);
    }
    return duration;
}
