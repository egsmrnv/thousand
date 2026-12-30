import { useCallback, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import type { ReactElement } from "react";

import type { CardStyle } from "../../src/web/PlayingCard.tsx";
import { getSoundGain, SOUND_GROUPS } from "../../src/web/audio/game-sounds.ts";
import type { InterfaceSound, SoundName } from "../../src/web/audio/game-sounds.ts";
import { translate } from "../../src/web/i18n.ts";
import type { Language, MessageKey } from "../../src/web/i18n.ts";
import { getMotionPolicy, readSystemMotion, subscribeToSystemMotion } from "../../src/web/motion.ts";
import { DEFAULT_PREFERENCES } from "../../src/web/preferences/defaults.ts";
import { VOLUME_OPTIONS } from "../../src/web/preferences/types.ts";
import type { BotSpeed } from "../../src/web/timing.ts";

import { demos, getDemo, groups } from "./sound-demos.ts";
import type { DemoId } from "./sound-demos.ts";
import { playSamples } from "./studio-audio.ts";
import type { SampleFolder } from "./studio-audio.ts";
import { SoundStage } from "./SoundStage.tsx";
import "./sound-studio.css";

const speeds: BotSpeed[] = ["slow", "normal", "fast"];

export function SoundStudio({ style, dark }: { style: CardStyle; dark: boolean }): ReactElement {
    const [language, setLanguage] = useState<Language>("ru");
    const [folder, setFolder] = useState<SampleFolder>("sounds");
    const [audio, setAudio] = useState(DEFAULT_PREFERENCES.audio);
    const [speed, setSpeed] = useState<BotSpeed>("normal");
    const systemReduced = useSyncExternalStore(subscribeToSystemMotion, readSystemMotion);
    const motion = getMotionPolicy("off", systemReduced).gameAnimations;
    const [scene, setScene] = useState(() => getDemo("shuffle", speed, motion));
    const [activeCard, setActiveCard] = useState(2);
    const [playing, setPlaying] = useState<"single" | "all" | null>(null);
    const [error, setError] = useState("");
    const [animate, setAnimate] = useState(false);
    const [run, setRun] = useState(0);
    const context = useRef<AudioContext | null>(null);
    const current = useRef<AbortController | null>(null);
    const protectClickUntil = useRef(0);
    const timer = useRef<number | undefined>(undefined);

    const text = (ru: string, en: string) => language === "ru" ? ru : en;
    const t = (key: MessageKey) => translate(language, key);
    const titles: Record<DemoId, string> = {
        shuffle: t("soundShuffle"), cut: t("soundCut"), retry: text("Снять ещё раз", "Cut again"), changeDealer: text("Смена сдающего", "Dealer change"),
        deal: text("Раздача · 3–4 игрока", "Deal · 3–4 players"), dealTwo: text("Раздача · 2 игрока", "Deal · 2 players"),
        handRedeal: t("logHandRedeal"), talonRedeal: t("logTalonRedeal"),
        talon: t("takeTalon"), exchange: text("Обмен картами", "Card exchange"),
        "hover-base": text("Наведение на кнопку", "Button hover"), "hover-card": t("soundCardHover"), hover: t("soundSelect"),
        play: t("soundPlay"), opponent: text("Ход соперника", "Opponent’s play"), own: t("soundOwnMarriage"), other: t("soundMarriage"),
        ace: t("aceMarriage"), trick: text("Сбор взятки", "Collect trick"), remaining: t("remainingTalon"),
        "round-win": t("soundRoundWin"), "round-loss": t("soundRoundLoss"), "game-win": t("soundGameWin"), "game-loss": t("soundGameLoss")
    };

    const stop = useCallback(() => {
        current.current?.abort();
        current.current = null;
        window.clearTimeout(timer.current);
        setAnimate(false);
        setPlaying(null);
        setError("");
    }, []);

    useLayoutEffect(() => {
        const escape = (event: KeyboardEvent) => { if (event.key === "Escape") stop(); };
        window.addEventListener("keydown", escape);
        window.addEventListener("resize", stop);
        window.addEventListener("pagehide", stop);
        document.addEventListener("visibilitychange", stop);
        return () => {
            window.removeEventListener("keydown", escape);
            window.removeEventListener("resize", stop);
            window.removeEventListener("pagehide", stop);
            document.removeEventListener("visibilitychange", stop);
            stop();
        };
    }, [stop, folder, speed, audio, motion, dark, language]);

    useLayoutEffect(() => () => {
        void context.current?.close();
        context.current = null;
    }, []);

    async function start(id: DemoId, all = false, sample?: SoundName, cardIndex?: number): Promise<void> {
        stop();
        if (document.hidden)
            return;

        const controller = new AbortController();
        current.current = controller;
        const { signal } = controller;
        const next = getDemo(id, speed, motion);
        const cues = sample ? [{ name: sample, delay: 0, rate: 1 }] : next.cues;
        setPlaying(all ? "all" : "single");
        try {
            let duration = 0;
            if (cues.some(cue => getSoundGain(cue.name, audio) > 0)) {
                context.current ??= new AudioContext();
                duration = await playSamples(context.current, folder, cues, audio, signal);
            }
            if (signal.aborted)
                return;

            setScene(next);
            setActiveCard(cardIndex ?? 2);
            if (cardIndex === undefined)
                setRun(value => value + 1);
            setAnimate(motion && !sample);
            const following = all ? demos[demos.indexOf(id) + 1] : undefined;
            timer.current = window.setTimeout(() => {
                if (following)
                    void start(following, true);
                else
                    setPlaying(null);
            }, Math.max(duration, sample ? 0 : next.duration, all ? 1000 : 0) + (all ? 400 : 0));
        } catch (reason) {
            if (signal.aborted)
                return;
            stop();
            setScene(next);
            const file = reason instanceof Error && reason.message.endsWith(".wav") ? reason.message : null;
            setError(file ? `${file} · ${t("audioLoadFailed")}` : t("audioUnavailable"));
        }
    }

    function tick(name: InterfaceSound, index: number): void {
        if (playing === "all")
            return;
        if (name === "hover")
            protectClickUntil.current = performance.now() + 80;
        else if (performance.now() < protectClickUntil.current || (!context.current && !navigator.userActivation?.hasBeenActive))
            return;
        void start(scene.id === "hover-base" ? scene.id : name, false, name, index);
    }

    const files = [...new Set(scene.cues.map(cue => cue.name))];
    const silent = files.length > 0 && files.every(name => !getSoundGain(name, audio));

    return <div className="sound-studio" lang={language}>
        <div className="monitor">
            <SoundStage key={run} demo={scene} style={style} language={language} speed={speed} animate={animate} title={titles[scene.id]} onTick={tick} activeCard={activeCard}/>
            <div className="transport">
                <button className="primary" onClick={() => void start(scene.id)}><span aria-hidden="true">▶</span> {text("Повторить", "Replay")}</button>
                <button aria-pressed={playing === "all"} onClick={() => void start(demos[0], true)}>{text("Все подряд", "Play all")}</button>
                <button disabled={!playing} onClick={stop}>{text("Стоп", "Stop")}</button>
                <span className="position" role="status">{demos.indexOf(scene.id) + 1} / {demos.length}</span>
            </div>
            <div className="sample-files">
                {files.length === 0 ? text("В игре это действие без звука", "This action is silent in the game") : files.map(name => <button key={name} disabled={!getSoundGain(name, audio)} onClick={() => void start(scene.id, false, name)} aria-label={translate(language, "previewSound", { name: name + ".wav" })}>▷ {name}.wav</button>)}
                {silent && <span>{t("soundOff")}</span>}
            </div>
            {error && <div className="sound-error" role="alert">{error}</div>}
        </div>

        <div className="sound-actions">
            <div className="collection-heading">
                <h2>{text("Действия", "Actions")}</h2>
                <button className="sound-language" onClick={() => setLanguage(language === "ru" ? "en" : "ru")}>{text("EN", "RU")}</button>
            </div>
            {groups.map(({ title: key, actions }) => <fieldset key={key}>
                <legend>{key === "roundResults" ? text("Итоги", "Results") : t(key)}</legend>
                <div>{actions.map(id => <button key={id} aria-pressed={scene.id === id} data-playing={scene.id === id && !!playing} onClick={() => void start(id)}>{titles[id]}</button>)}</div>
            </fieldset>)}
        </div>

        <div className="sound-settings">
            <div className="sound-options">
                <fieldset><legend>{text("Записи", "Recordings")}</legend>
                    <div className="style-options">
                        <button aria-pressed={folder === "sounds"} onClick={() => setFolder("sounds")}>{text("Студия", "Studio")}</button>
                        <button aria-pressed={folder === "audio"} onClick={() => setFolder("audio")}>{text("Игра", "Game")}</button>
                    </div>
                </fieldset>
                <fieldset><legend>{t("gameSpeed")}</legend>
                    <div className="style-options">{speeds.map((value, index) => <button key={value} aria-pressed={speed === value} onClick={() => setSpeed(value)}>{["½×", "1×", "2×"][index]}</button>)}</div>
                </fieldset>
            </div>
            <p><code>{folder === "sounds" ? "tools/card-studio/sounds/" : "src/web/public/audio/"}</code> {folder === "sounds" ? text("Замените WAV с тем же именем и нажмите «Повторить».", "Replace a WAV under the same name and press Replay.") : text("Оригиналы игры для сравнения.", "Original game recordings for comparison.")}</p>
            <div className="sound-options">
                <fieldset><legend>{t("gameVolume")}</legend>
                    <div className="style-options">{VOLUME_OPTIONS.map(volume => <button key={volume} aria-pressed={volume === audio.volume} onClick={() => setAudio({ ...audio, volume })}>{volume}%</button>)}</div>
                </fieldset>
                <div className="levels">{SOUND_GROUPS.map(({ level, toggle }) => <label key={level}>
                    {t(toggle)}<input type="range" min="0" max="100" value={audio[level]} onChange={event => setAudio({ ...audio, [level]: event.target.valueAsNumber })}/><span>{audio[level]}%</span>
                </label>)}</div>
            </div>
        </div>
    </div>;
}
