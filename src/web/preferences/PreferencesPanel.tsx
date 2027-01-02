import { Fragment, useLayoutEffect, useRef, useState } from "react";
import type { ReactElement } from "react";

import { SOUND_GROUPS } from "../audio/game-sounds.ts";
import type { SoundName } from "../audio/game-sounds.ts";
import type { MessageKey } from "../i18n.ts";
import { Icon } from "../PlayingCard.tsx";
import { KeyHint } from "../components/KeyHint.tsx";
import { RuleOptions } from "../components/RuleOptions.tsx";
import { ModalDialog } from "../components/ModalDialog.tsx";
import { PLAYER_COUNTS } from "../game/types.ts";
import { useTranslation } from "../locale-context.ts";

import { PersonalBackgroundControls, RoomBackgroundControls } from "./RoomBackground.tsx";
import { usePreferences } from "./context.ts";
import { DEFAULT_PREFERENCES } from "./defaults.ts";
import { CARD_LAYOUT_OPTIONS, FELT_OPTIONS, REDUCE_MOTION_OPTIONS, SUIT_STYLE_OPTIONS, TEXT_SIZE_OPTIONS, VOLUME_OPTIONS } from "./types.ts";
import type { UserPreferences } from "./types.ts";

const CATEGORY_LABELS = {
    appearance: "preferencesAppearance",
    gameplay: "preferencesGameplay",
    general: "preferencesGeneral",
    accessibility: "preferencesAccessibility",
    keyboard: "preferencesKeyboard",
    audio: "preferencesAudio"
} as const;

type Category = keyof typeof CATEGORY_LABELS;
const CATEGORIES = Object.keys(CATEGORY_LABELS) as Category[];

interface ChoiceProps<T extends string | number> {
    readonly name: string;
    readonly label: string;
    readonly value: T;
    readonly options: ReadonlyArray<readonly [T, string]>;
    readonly onChange: (value: T) => void;
}

function Choice<T extends string | number>({ name, label, value, options, onChange }: ChoiceProps<T>): ReactElement {
    return (
        <fieldset className="preferences-choice">
            <legend>{label}</legend>
            <div className="segments">{options.map(([id, text]) => (
                <label key={id}>
                    <input type="radio" name={name} checked={value === id} onChange={() => onChange(id)}/>
                    <span>{text}</span>
                </label>
            ))}</div>
        </fieldset>
    );
}

const SOUND_LABELS = {
    "hover-base": "soundHover",
    "hover-card": "soundCardHover",
    hover: "soundSelect",
    shuffle: "soundShuffle",
    cut: "soundCut",
    deal: "soundDeal",
    play: "soundPlay",
    marriage: "soundMarriage",
    "marriage-own": "soundOwnMarriage",
    "round-win": "soundRoundWin",
    "round-loss": "soundRoundLoss",
    "game-win": "soundGameWin",
    "game-loss": "soundGameLoss"
} as const satisfies Record<SoundName, MessageKey>;

function SoundGroups(): ReactElement {
    const { preferences, onChange, audioPreview } = usePreferences();
    const { audio } = preferences;
    const { t } = useTranslation();
    const [playing, setPlaying] = useState<SoundName | null>(null);
    const [error, setError] = useState<{ name: SoundName; message: MessageKey } | null>(null);
    const pending = useRef<number | null>(null);

    useLayoutEffect(() => {
        function cancel(): void {
            if (pending.current !== null)
                window.clearTimeout(pending.current);
            pending.current = null;
            audioPreview.stop();
        }

        function hide(): void {
            if (document.hidden) {
                cancel();
                setPlaying(null);
            }
        }

        setPlaying(null);
        setError(null);
        document.addEventListener("visibilitychange", hide);
        return () => {
            document.removeEventListener("visibilitychange", hide);
            cancel();
        };
    }, [audioPreview]);

    async function listen(name: SoundName): Promise<void> {
        if (pending.current !== null)
            window.clearTimeout(pending.current);
        setPlaying(name);
        setError(null);

        // A browser can leave resume() pending without rejecting the request.
        // Браузер может оставить запрос resume() без ответа.
        const timer = window.setTimeout(() => {
            pending.current = null;
            audioPreview.stop();
            setPlaying(null);
            setError({ name, message: "audioUnavailable" });
        }, 6000);
        pending.current = timer;
        const message = await audioPreview.play(name);
        if (pending.current !== timer)
            return;

        window.clearTimeout(timer);
        pending.current = null;
        setPlaying(null);
        if (message)
            setError({ name, message });
    }

    return (
        <>
            {audio.volume === 0 && <p className="preferences-note">{t("audioMuted")}</p>}
            {SOUND_GROUPS.map(({ toggle, level, sounds }) => (
                <div className="sound-group" key={toggle}>
                    <label className="preferences-toggle"><input type="checkbox" checked={audio[toggle]} onChange={event => onChange({ ...preferences, audio: { ...audio, [toggle]: event.target.checked } })}/>{t(toggle)}</label>
                    <div className="sound-level">
                        <input type="range" min="0" max="100" value={audio[level]} aria-label={t(toggle)} aria-valuetext={`${audio[level]}%`} onChange={event => onChange({ ...preferences, audio: { ...audio, [level]: event.target.valueAsNumber } })}/>
                        <span aria-hidden="true">{audio[level]}%</span>
                    </div>
                    <div className="sound-previews">
                        {sounds.map(name => (
                            <button type="button" key={name} data-audio-preview={name} data-playing={playing === name || undefined} aria-label={t("previewSound", { name: t(SOUND_LABELS[name]) })} disabled={!audio[toggle] || !audio[level] || !audio.volume} onClick={() => void listen(name)}>{t(SOUND_LABELS[name])}</button>
                        ))}
                    </div>
                    {error && sounds.some(name => name === error.name) && <p className="preferences-note" role="alert">{t(error.message)}</p>}
                </div>
            ))}
        </>
    );
}

const KEYBOARD_GROUPS = [
    ["keyboardBasics", [
        ["Tab / Shift+Tab", "keyboardTab"],
        ["Enter / Space", "keyboardActivate"],
        ["Esc", "keyboardEscape"]
    ]],
    ["mainMenu", [
        ["↑ / ↓", "keyboardMenu"],
        ["Enter", "keyboardMenuEnter"]
    ]],
    ["keyboardCutAndContract", [
        ["↑ / ↓", "keyboardAmounts"],
        ["Enter", "keyboardConfirmAmount"]
    ]],
    ["keyboardCardActions", [
        ["↑", "keyboardHandSelect"],
        ["← / →", "keyboardHandFocus"],
        ["Shift+← / Shift+→", "keyboardHandEdges"],
        ["↓ / Esc", "keyboardClearSelection"],
        ["Enter", "keyboardPlayOrTransfer"],
        ["P", "keyboardPlayOnly"],
        ["↑ / Enter", "keyboardUndoTransfer"]
    ]],
    ["keyboardAdditional", [
        ["Q", "keyboardBack"],
        ["S", "keyboardOpenSettings"],
        ["H", "keyboardOpenGuide"],
        ["R", "keyboardRandom"]
    ]]
] as const;

function KeyboardGuide(): ReactElement {
    const { t } = useTranslation();

    return (
        <div className="keyboard-guide">
            {KEYBOARD_GROUPS.map(([heading, actions]) => (
                <section key={heading}>
                    <h3>{t(heading)}</h3>
                    <dl>{actions.map(([keys, description]) => (
                        <div key={description}>
                            <dt>{keys.split(" / ").map((chord, index) => (
                                <Fragment key={chord}>
                                    {index > 0 && " / "}
                                    <span className="keyboard-chord">{chord.split("+").map((key, keyIndex) => (
                                        <Fragment key={key}>{keyIndex > 0 && "+"}<kbd>{key}</kbd></Fragment>
                                    ))}</span>
                                </Fragment>
                            ))}</dt>
                            <dd>{t(description)}</dd>
                        </div>
                    ))}</dl>
                </section>
            ))}
            <p>{t("keyboardLetterNote")}</p>
            <p>{t("keyboardModalNote")}</p>
        </div>
    );
}

export function PreferencesPanel({ showLabel = false, showKeyboardButton = false, allowMarriageHighlights = true, onOpenChange }: { readonly showLabel?: boolean; readonly showKeyboardButton?: boolean; readonly allowMarriageHighlights?: boolean; readonly onOpenChange?: (open: boolean) => void }): ReactElement {
    const { preferences, onChange, personalBackground, setPersonalBackground, clearPersonalBackground, backgroundOwner, backgroundStatus } = usePreferences();
    const { t } = useTranslation();
    const [category, setCategory] = useState<Category>("appearance");
    const [open, setOpen] = useState(false);
    const keyboardCategory = useRef<HTMLButtonElement>(null);
    const { appearance, gameplay, general, accessibility, audio } = preferences;
    const triggerLabel = t(showLabel ? "settings" : "gameSettings");

    function update<K extends keyof UserPreferences>(key: K, next: UserPreferences[K]): void {
        onChange({ ...preferences, [key]: next });
    }

    function changeOpen(next: boolean): void {
        setOpen(next);
        onOpenChange?.(next);
    }

    function openKeyboardGuide(): void {
        setCategory("keyboard");
        changeOpen(true);
        keyboardCategory.current?.focus();
    }

    function renderCategory(): ReactElement {
        switch (category) {
            case "appearance":
                return (
                    <>
                        {open && <RoomBackgroundControls/>}
                        <Choice name="table-theme" label={t("tableTheme")} value={appearance.theme} options={[["light", t("day")], ["dark", t("night")]]} onChange={theme => update("appearance", { ...appearance, theme })}/>
                        <fieldset className="preferences-choice">
                            <legend>{t("feltColor")}</legend>
                            <div className="swatches">{FELT_OPTIONS.map(([id, name]) => (
                                <label key={id} data-felt={id} title={t(name)}>
                                    <input type="radio" name="felt" aria-label={t(name)} checked={!personalBackground && appearance.felt === id} disabled={backgroundStatus === "loading"} onChange={() => { setPersonalBackground("personal"); update("appearance", { ...appearance, felt: id }); }}/>
                                    <span aria-hidden="true"/>
                                </label>
                            ))}</div>
                        </fieldset>
                        {open && <PersonalBackgroundControls/>}
                        <Choice name="deck-theme" label={t("deckTheme")} value={appearance.deck} options={[["auto", t("automaticTheme")], ["light", t("day")], ["dark", t("night")]]} onChange={deck => update("appearance", { ...appearance, deck })}/>
                        <label className="preferences-toggle"><input type="checkbox" checked={appearance.showCardBackPattern} onChange={event => update("appearance", { ...appearance, showCardBackPattern: event.target.checked })}/>{t("cardBackPattern")}</label>
                        <Choice name="suit-style" label={t("suitStyle")} value={appearance.style} options={SUIT_STYLE_OPTIONS.map(([style, label]) => [style, t(label)])} onChange={style => update("appearance", { ...appearance, style })}/>
                        {appearance.style === "mixed" && <p className="preferences-note">{t("mixedSuitStyleDescription")}</p>}
                    </>
                );
            case "gameplay":
                return (
                    <>
                        <label className="preferences-toggle"><input type="checkbox" checked={gameplay.training} aria-describedby="training-note" onChange={event => update("gameplay", { ...gameplay, training: event.target.checked })}/>{t("training")}</label>
                        <p className="preferences-note" id="training-note">{t("trainingNote")}</p>
                        <Choice name="bot-speed" label={t("gameSpeed")} value={gameplay.botSpeed} options={[["slow", "0.5×"], ["normal", "1×"], ["fast", "2×"]]} onChange={botSpeed => update("gameplay", { ...gameplay, botSpeed })}/>
                        <label className="preferences-toggle"><input type="checkbox" checked={gameplay.showKnownTalon} onChange={event => update("gameplay", { ...gameplay, showKnownTalon: event.target.checked })}/>{t("showKnownTalon")}</label>
                        <label className="preferences-toggle"><input type="checkbox" checked={allowMarriageHighlights && gameplay.highlightMarriages} disabled={!allowMarriageHighlights} aria-describedby={allowMarriageHighlights ? undefined : "marriage-highlight-restriction"} onChange={event => update("gameplay", { ...gameplay, highlightMarriages: event.target.checked })}/>{t("highlightMarriages")}</label>
                        {!allowMarriageHighlights && (<p id="marriage-highlight-restriction" className="preferences-note">{t("marriageHighlightRestricted")}</p>)}
                        <Choice name="default-player-count" label={t("defaultPlayerCount")} value={gameplay.defaultPlayerCount} options={PLAYER_COUNTS.map(count => [count, String(count)] as const)} onChange={defaultPlayerCount => update("gameplay", { ...gameplay, defaultPlayerCount })}/>
                        <details className="preferred-rules">
                            <summary>{t("preferredRules")}</summary>
                            <RuleOptions rules={gameplay.preferredRules} label={t("preferredRules")} showLegend={false} onChange={preferredRules => update("gameplay", { ...gameplay, preferredRules })}/>
                        </details>
                    </>
                );
            case "general":
                return (<Choice name="language" label={t("language")} value={general.language} options={[["ru", "Русский (Russian)"], ["en", "English (Английский)"]]} onChange={language => update("general", { language })}/>);
            case "accessibility":
                return (
                    <>
                        <Choice name="text-size" label={t("textSize")} value={accessibility.textSize} options={TEXT_SIZE_OPTIONS.map(([size, label]) => [size, t(label)])} onChange={textSize => update("accessibility", { ...accessibility, textSize })}/>
                        <Choice name="card-layout" label={t("cardLayout")} value={accessibility.cardLayout} options={CARD_LAYOUT_OPTIONS.map(([cardLayout, label]) => [cardLayout, t(label)])} onChange={cardLayout => update("accessibility", { ...accessibility, cardLayout })}/>
                        <label className="preferences-toggle"><input type="checkbox" checked={accessibility.showCardDecorations} onChange={event => update("accessibility", { ...accessibility, showCardDecorations: event.target.checked })}/>{t("cardDecorations")}</label>
                        <Choice name="reduce-motion" label={t("reduceMotion")} value={accessibility.reducedMotion} options={REDUCE_MOTION_OPTIONS.map(([mode, label]) => [mode, t(label)])} onChange={reducedMotion => update("accessibility", { ...accessibility, reducedMotion })}/>
                        <label className="preferences-toggle"><input type="checkbox" checked={accessibility.enableLetterShortcuts} onChange={event => update("accessibility", { ...accessibility, enableLetterShortcuts: event.target.checked })}/>{t("enableLetterShortcuts")}</label>
                        <label className="preferences-toggle"><input type="checkbox" checked={accessibility.showKeyHints} onChange={event => update("accessibility", { ...accessibility, showKeyHints: event.target.checked })}/>{t("showKeyHints")}</label>
                    </>
                );
            case "keyboard":
                return (<KeyboardGuide/>);
            case "audio":
                return (
                    <>
                        <Choice name="game-volume" label={t("gameVolume")} value={audio.volume} options={VOLUME_OPTIONS.map(volume => [volume, volume === 0 ? t("soundOff") : `${volume}%`])} onChange={volume => update("audio", { ...audio, volume })}/>
                        {open && <SoundGroups/>}
                    </>
                );
        }
    }

    return (
        <>
            {showKeyboardButton && (<button type="button" className="keyboard-trigger" aria-haspopup="dialog" aria-controls="user-preferences" aria-label={t("keyboardHelp")} aria-keyshortcuts={accessibility.enableLetterShortcuts ? "H" : undefined} title={t("keyboardHelp")} onClick={openKeyboardGuide}>?</button>)}
            <button type="button" className={showLabel ? "settings-trigger menu-button" : "settings-trigger"} aria-haspopup="dialog" aria-controls="user-preferences" aria-label={triggerLabel} aria-keyshortcuts={accessibility.enableLetterShortcuts ? "S" : undefined} title={triggerLabel} onClick={() => changeOpen(true)}>
                {showLabel ? <span className="settings-label"><Icon name="settings"/>{triggerLabel}<KeyHint keyName="S"/></span> : <Icon name="settings"/>}
            </button>
            <ModalDialog id="user-preferences" className="preferences-panel" title={t("settings")} open={open} onDismiss={() => changeOpen(false)} closeLabel={t("closeSettings")} onKeyDown={event => {
                if (!showKeyboardButton || !accessibility.enableLetterShortcuts || event.repeat || event.nativeEvent.isComposing || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || event.code !== "KeyH" || (event.target instanceof HTMLElement && event.target.matches("select, textarea, input:not([type=radio], [type=checkbox])")))
                    return;
                event.preventDefault();
                openKeyboardGuide();
            }}>
                <div className="preferences-categories" role="group" aria-label={t("preferencesCategories")}>
                    {CATEGORIES.map(id => (<button type="button" key={id} ref={id === "keyboard" ? keyboardCategory : undefined} data-modal-initial-focus={id === "keyboard" && category === id ? "" : undefined} aria-pressed={category === id} onClick={() => setCategory(id)}>{t(CATEGORY_LABELS[id])}</button>))}
                </div>
                <section className="preferences-category" aria-label={t(CATEGORY_LABELS[category])}>
                    {renderCategory()}
                </section>
                <footer className="preferences-reset">
                    {category !== "keyboard" && (<button type="button" disabled={category === "appearance" && !backgroundOwner} onClick={() => { if (category === "appearance") clearPersonalBackground(); update(category, DEFAULT_PREFERENCES[category]); }}>{t("resetPreferenceCategory")}</button>)}
                    <button type="button" disabled={!backgroundOwner} onClick={() => { clearPersonalBackground(); onChange(DEFAULT_PREFERENCES); }}>{t("resetAllPreferences")}</button>
                </footer>
            </ModalDialog>
        </>
    );
}
