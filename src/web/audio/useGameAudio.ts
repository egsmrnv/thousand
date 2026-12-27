import { useLayoutEffect, useMemo, useRef } from "react";

import type { GameEventBatch } from "../game/events.ts";
import type { TableObservation } from "../game/types.ts";
import { usePreferences } from "../preferences/context.ts";
import type { UserPreferences } from "../preferences/types.ts";
import { getGameSounds, getGroupGain, getSoundGain, SOUND_GROUPS } from "./game-sounds.ts";
import type { InterfaceSound, SoundCue, SoundName } from "./game-sounds.ts";

const SELECT_SOUND: InterfaceSound = "hover";

type AudioSettings = UserPreferences["audio"];
type PreviewError = "audioUnavailable" | "audioLoadFailed";

export type AudioPreview = {
    readonly play: (name: SoundName) => Promise<PreviewError | null>;
    readonly stop: () => void;
};

export type GameAudioOutput = {
    readonly play: (cues: readonly SoundCue[]) => Promise<void> | undefined;
    readonly stop: () => void;
};

// ##############
// Local audio playback.
// Локальное воспроизведение звука.
// ##############

async function loadSound(context: AudioContext, name: SoundName, signal: AbortSignal): Promise<AudioBuffer | null> {
    try {
        const response = await fetch(`${import.meta.env.BASE_URL}audio/${name}.wav`, { signal });
        if (response.ok)
            return await context.decodeAudioData(await response.arrayBuffer());
    } catch {
        // A missing sound must never interrupt a command. / Ошибка звука не прерывает команду.
    }
    return null;
}

function createAudioContext(): AudioContext {
    return new AudioContext({ latencyHint: "interactive" });
}

function createPlayer() {
    let context = createAudioContext();
    const loading = new AbortController();
    const buffers = new Map<SoundName, Promise<AudioBuffer | null>>();
    let unlocking: Promise<void> | undefined;
    let recoveryTimer: number | undefined;
    let paused = false;

    function sample(name: SoundName): Promise<AudioBuffer | null> {
        const loaded = buffers.get(name);
        if (loaded)
            return loaded;

        const pending = loadSound(context, name, loading.signal).then(buffer => {
            if (!buffer)
                buffers.delete(name);
            return buffer;
        });
        buffers.set(name, pending);
        return pending;
    }

    function resume(): void {
        // Retry on a new gesture even if a previous resume is still pending.
        // Новое действие может разблокировать звук, пока прежний запрос ещё ждёт разрешения.
        if (context.state !== "running")
            unlocking = context.resume().catch(() => {});
    }

    // Interface ticks must not interrupt scheduled game sounds.
    // Тики кнопок не прерывают запланированные звуки партии.
    function createChannel() {
        const active = new Set<AudioBufferSourceNode>();
        let generation = 0;

        function stop(): void {
            generation++;
            for (const source of active)
                source.stop();
            active.clear();
        }

        async function play(cues: readonly SoundCue<SoundName>[], settings: AudioSettings, preview = false): Promise<PreviewError | null> {
            stop();
            if (document.hidden || cues.length === 0)
                return null;

            const current = generation;
            const start = performance.now();
            const gains = cues.map(cue => getSoundGain(cue.name, settings));
            const samples = await Promise.all(cues.map((cue, index) => gains[index] > 0 ? sample(cue.name) : null));
            if (context.state !== "running")
                await unlocking;

            // (!) Drop stale effects, but let an explicit preview finish loading.
            // (!) Отменяем устаревшие эффекты, но даём выбранному звуку загрузиться.
            if (current !== generation || document.hidden || (!preview && performance.now() - start > 500))
                return null;
            if (context.state !== "running")
                return "audioUnavailable";

            const now = context.currentTime;
            for (const [index, cue] of cues.entries()) {
                const buffer = samples[index];
                if (!buffer) {
                    if (preview)
                        return "audioLoadFailed";
                    continue;
                }

                const source = context.createBufferSource();
                const output = context.createGain();
                output.gain.value = gains[index];
                output.connect(context.destination);
                source.buffer = buffer;
                source.playbackRate.value = cue.rate;
                source.connect(output);
                source.onended = () => {
                    active.delete(source);
                    source.disconnect();
                    output.disconnect();
                };
                source.start(now + cue.delay / 1000);
                active.add(source);
                if (preview)
                    return new Promise<null>(resolve => source.addEventListener("ended", () => resolve(null), { once: true }));
            }
            return null;
        }

        return { play, stop };
    }

    const game = createChannel();
    const ui = createChannel();
    const preview = createChannel();

    function stop(): void {
        game.stop();
        ui.stop();
        preview.stop();
    }

    function pause(): void {
        if (paused)
            return;
        paused = true;
        window.clearTimeout(recoveryTimer);
        stop();
        if (context.state !== "running")
            return;

        // A quick return can precede completion of suspend().
        // При быстром возврате страница может появиться до завершения suspend().
        const current = context;
        void current.suspend().then(() => {
            if (!paused && !document.hidden && !loading.signal.aborted && current === context)
                resume();
        }).catch(() => {});
    }

    function restore(): void {
        paused = false;
        const time = context.currentTime;
        if (time === 0 && !navigator.userActivation?.hasBeenActive)
            return;

        resume();
        window.clearTimeout(recoveryTimer);
        if (time === 0)
            return;

        // Safari may leave resume() pending or report "running" with a stalled audio clock.
        // После возврата проверяем ход аудиочасов один раз. Сохраняем декодированные записи.
        recoveryTimer = window.setTimeout(() => {
            if (document.hidden || (context.state === "running" && context.currentTime > time))
                return;

            const previous = context;
            try {
                context = createAudioContext();
            } catch {
                return;
            }
            stop();
            unlocking = undefined;
            void previous.close().catch(() => {});
            resume();
        }, 500);
    }

    function dispose(): void {
        window.clearTimeout(recoveryTimer);
        loading.abort();
        stop();
        void context.close().catch(() => {});
    }

    return { game, ui, preview, sample, resume, pause, restore, dispose, get state() { return context.state; } };
}

// ##############
// Application controls and browser activation.
// Кнопки приложения и разрешение воспроизведения в браузере.
// ##############

function preload(player: ReturnType<typeof createPlayer>, settings: AudioSettings, inGame: boolean): void {
    for (const group of SOUND_GROUPS) {
        if ((inGame || group.toggle === "interfaceSounds") && getGroupGain(group, settings) > 0)
            group.sounds.forEach(name => player.sample(name));
    }
}

function activeControl(target: EventTarget | null): Element | null {
    if (!(target instanceof Element))
        return null;

    const element = target.closest("button, input, select, label, summary, a[href], [role=button]");
    const control = element instanceof HTMLLabelElement ? element.control : element;
    return control && !control.closest(":disabled, [aria-disabled=true], [inert]") ? control : null;
}

export function useAppAudio(settings: AudioSettings, inGame: boolean): GameAudioOutput & { readonly preview: AudioPreview } {
    const player = useRef<ReturnType<typeof createPlayer> | null>(null);
    const enabled = SOUND_GROUPS.some(group => getGroupGain(group, settings) > 0);
    const interfaceEnabled = getSoundGain(SELECT_SOUND, settings) > 0;

    useLayoutEffect(() => {
        if (!enabled || typeof AudioContext === "undefined")
            return;

        // A suspended context can decode the ticks before the first gesture.
        // Подготавливаем тики до первого нажатия, даже если воспроизведение ещё заблокировано.
        function prepare(): void {
            if (document.hidden)
                return;
            try {
                if (player.current?.state === "closed") {
                    player.current.dispose();
                    player.current = null;
                }
                player.current ??= createPlayer();
                preload(player.current, settings, inGame);
            } catch {
                // Retry on a user gesture. / Повторяем при действии пользователя.
            }
        }

        function activate(): void {
            if (document.hidden)
                return;
            if (!player.current || player.current.state === "closed")
                prepare();
            if (navigator.userActivation?.hasBeenActive !== false)
                player.current?.resume();
        }

        function pause(): void {
            player.current?.pause();
        }

        function restore(): void {
            if (document.hidden) {
                pause();
                return;
            }

            if (interfaceEnabled || inGame || player.current)
                prepare();
            player.current?.restore();
        }

        if (interfaceEnabled || inGame || player.current)
            prepare();
        if (!document.hidden && navigator.userActivation?.hasBeenActive)
            player.current?.resume();
        document.addEventListener("pointerdown", activate, true);
        document.addEventListener("keydown", activate, true);
        document.addEventListener("click", activate, true);
        document.addEventListener("visibilitychange", restore);
        window.addEventListener("pagehide", pause);
        window.addEventListener("pageshow", restore);
        window.addEventListener("focus", restore);

        return () => {
            document.removeEventListener("pointerdown", activate, true);
            document.removeEventListener("keydown", activate, true);
            document.removeEventListener("click", activate, true);
            document.removeEventListener("visibilitychange", restore);
            window.removeEventListener("pagehide", pause);
            window.removeEventListener("pageshow", restore);
            window.removeEventListener("focus", restore);
        };
    }, [enabled, interfaceEnabled, settings, inGame]);

    useLayoutEffect(() => () => {
        player.current?.dispose();
        player.current = null;
    }, [enabled]);

    useLayoutEffect(() => {
        if (!interfaceEnabled)
            return;

        let protectClickUntil = 0;
        function tick(name: InterfaceSound | null): void {
            const current = player.current;
            if (!name || !current || document.hidden)
                return;

            // A new control under the pointer must not cut off the selection tick.
            // Появившаяся под указателем кнопка не должна обрывать звук выбора.
            const now = performance.now();
            if (name === SELECT_SOUND)
                protectClickUntil = now + 80;
            else if (now < protectClickUntil)
                return;
            else if (current.state !== "running") {
                // Never queue a blocked hover to play after a later click.
                // Не откладываем заблокированное наведение до следующего нажатия.
                if (!navigator.userActivation?.hasBeenActive)
                    return;
                current.resume();
            }

            void current.ui.play([{ name, delay: 0, rate: 1 }], settings).catch(() => {});
        }

        function hoverSound(control: Element, keyboardFocus = false): InterfaceSound | null {
            if (control.matches(".hand-slot"))
                return "hover-card";

            // The hover rule owns the visual highlight and its matching sound.
            // Стиль подсветки определяет и звук наведения.
            const highlighted = keyboardFocus || getComputedStyle(control).getPropertyValue("--hover-sound").trim() === "standard";
            return highlighted ? "hover-base" : null;
        }

        function hover(event: PointerEvent): void {
            if (event.pointerType === "touch" || event.buttons !== 0)
                return;

            const control = activeControl(event.target);
            if (!control || control === activeControl(event.relatedTarget))
                return;

            tick(hoverSound(control));
        }

        function select(event: MouseEvent): void {
            const control = activeControl(event.target);
            if (!control || control.matches("[data-audio-preview], select, input[type=range]"))
                return;

            // A label forwards its click to the input. Count only the forwarded click.
            // Подпись передаёт нажатие полю. Озвучиваем только нажатие самого поля.
            if (control instanceof HTMLInputElement && event.target !== control)
                return;

            tick(SELECT_SOUND);
        }

        function change(event: Event): void {
            if (activeControl(event.target)?.matches("select, input[type=range]"))
                tick(SELECT_SOUND);
        }

        function keyboard(event: KeyboardEvent): void {
            // Custom keyboard actions prevent the native click.
            // Для этих действий клавиатуры интерфейс отменяет стандартный клик.
            if (!event.defaultPrevented || event.repeat || event.isComposing)
                return;

            if (event.key.startsWith("Arrow")) {
                const focused = activeControl(document.activeElement);
                tick(focused && focused !== event.target ? hoverSound(focused, true) : SELECT_SOUND);
            } else if (event.key === "Escape" || event.code === "KeyP" || (event.key === "Enter" && activeControl(event.target)?.closest(".hand-zone, .cut-controls, .contract-amount")))
                tick(SELECT_SOUND);
        }

        document.addEventListener("pointerover", hover, true);
        document.addEventListener("click", select, true);
        document.addEventListener("change", change, true);
        document.addEventListener("keydown", keyboard);
        return () => {
            document.removeEventListener("pointerover", hover, true);
            document.removeEventListener("click", select, true);
            document.removeEventListener("change", change, true);
            document.removeEventListener("keydown", keyboard);
        };
    }, [interfaceEnabled, settings]);

    useLayoutEffect(() => {
        if (!interfaceEnabled)
            player.current?.ui.stop();
    }, [interfaceEnabled]);

    return useMemo(() => ({
        async play(cues: readonly SoundCue[]) {
            await player.current?.game.play(cues, settings);
        },
        stop: () => player.current?.game.stop(),
        preview: {
            async play(name: SoundName): Promise<PreviewError | null> {
                const current = player.current;
                if (!current)
                    return "audioUnavailable";

                current.ui.stop();
                try {
                    return await current.preview.play([{ name, delay: 0, rate: 1 }], settings, true);
                } catch {
                    return "audioUnavailable";
                }
            },
            stop: () => player.current?.preview.stop()
        }
    }), [settings]);
}

export function useGameAudio(sessionId: string, paused: boolean, output: GameAudioOutput) {
    const { preferences: { gameplay: { botSpeed } }, motion: { gameAnimations } } = usePreferences();

    useLayoutEffect(() => output.stop, [sessionId, paused, output, botSpeed, gameAnimations]);

    return (batch: GameEventBatch, before: TableObservation): Promise<void> | undefined => {
        if (paused || batch.sessionId !== sessionId)
            return;

        return output.play(getGameSounds(batch, before, botSpeed, gameAnimations));
    };
}
