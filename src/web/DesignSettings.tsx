import type { ReactElement } from "react";
import { Icon } from "./PlayingCard.tsx";
import type { CardStyle } from "./PlayingCard.tsx";
import type { BotSpeed } from "./game/automation.ts";

import { DEFAULT_LANGUAGE } from "./i18n.ts";
import type { Language } from "./i18n.ts";

import { useTranslation } from "./locale-context.ts";

export type Theme = "light" | "dark";
const felts = [
    ["green", "feltGreen"], ["teal", "feltTeal"], ["blue", "feltBlue"], ["violet", "feltViolet"], ["red", "feltRed"], ["orange", "feltOrange"], ["gold", "feltGold"], ["neutral", "feltNeutral"]
] as const;

export interface Design {
    felt: typeof felts[number][0];
    theme: Theme;
    deck: Theme | "auto";
    style: CardStyle;
    botSpeed: BotSpeed;
    language: Language;
    showKeyHints: boolean;
}

const storageKey = "thousand.table.design";
const defaultDesign: Design = { felt: "green", theme: "light", deck: "auto", style: "outline", botSpeed: "normal", language: DEFAULT_LANGUAGE, showKeyHints: true };

export function readDesign(): Design {
    try {
        const value = JSON.parse(localStorage.getItem(storageKey) ?? "{}");

        return {
            felt: felts.find(([id]) => id === value?.felt)?.[0] ?? defaultDesign.felt,
            theme: value?.theme === "dark" ? "dark" : "light",
            deck: value?.deck === "light" || value?.deck === "dark" ? value.deck : "auto",
            style: value?.style === "filled" ? "filled" : "outline",
            botSpeed: value?.botSpeed === "slow" || value?.botSpeed === "fast" ? value.botSpeed : "normal",
            language: value?.language === "en" ? "en" : DEFAULT_LANGUAGE,
            showKeyHints: value?.showKeyHints !== false
        };
    } catch {
        return defaultDesign;
    }
}

export function storeDesign(design: Design): void {
    try {
        localStorage.setItem(storageKey, JSON.stringify(design));
    } catch {
        // Keep the selection for this session when browser storage is unavailable.
        // Если хранилище недоступно, выбранное оформление действует до перезагрузки.
    }
}

interface ChoiceProps<T extends string> {
    label: string;
    value: T;
    options: ReadonlyArray<readonly [T, string]>;
    onChange: (value: T) => void;
}

function Choice<T extends string>({ label, value, options, onChange }: ChoiceProps<T>): ReactElement {
    return <fieldset className="design-choice">
        <legend>{label}</legend>
        <div className="segments">{options.map(([id, text]) => <label key={id}>
            <input type="radio" name={label} checked={value === id} onChange={() => onChange(id)} />
            <span>{text}</span>
        </label>)}</div>
    </fieldset>;
}

export function DesignSettings({ design, onChange, showLabel = false }: { design: Design; onChange: (design: Design) => void; showLabel?: boolean }): ReactElement {
    const { t } = useTranslation();

    return <>
        <button type="button" className={showLabel ? "settings-trigger menu-button" : "settings-trigger"} popoverTarget="design-settings" aria-label={t("gameSettings")} aria-keyshortcuts="S" title={t("gameSettings")}>
            {showLabel ? t("gameSettings") : <Icon name="settings"/>}
        </button>
        <section popover="auto" id="design-settings" className="design-settings" aria-labelledby="design-title">
            <header>
                <h2 id="design-title">{t("settings")}</h2>
                <button type="button" popoverTarget="design-settings" popoverTargetAction="hide" aria-label={t("closeSettings")}><Icon name="x"/></button>
            </header>

            <Choice<Language> label={t("language")} value={design.language} options={[["ru", "Русский"], ["en", "English"]]} onChange={language => onChange({ ...design, language })}/>

            <Choice<Theme> label={t("tableTheme")} value={design.theme} options={[["light", t("day")], ["dark", t("night")]]} onChange={theme => onChange({ ...design, theme })}/>

            <fieldset className="design-choice">
                <legend>{t("feltColor")}</legend>
                <div className="swatches">{felts.map(([id, name]) => <label key={id} data-felt={id} title={t(name)}>
                    <input type="radio" name="felt" aria-label={t(name)} checked={design.felt === id} onChange={() => onChange({ ...design, felt: id })}/>
                    <span aria-hidden="true"/>
                </label>)}</div>
            </fieldset>

            <Choice<Design["deck"]> label={t("deckTheme")} value={design.deck} options={[["auto", t("automaticTheme")], ["light", t("day")], ["dark", t("night")]]} onChange={deck => onChange({ ...design, deck })}/>

            <Choice<CardStyle> label={t("suitStyle")} value={design.style} options={[["outline", t("outline")], ["filled", t("filled")]]} onChange={style => onChange({ ...design, style })}/>

            <Choice<BotSpeed> label={t("gameSpeed")} value={design.botSpeed} options={[["slow", "0.5×"], ["normal", "1×"], ["fast", "2×"]]} onChange={botSpeed => onChange({ ...design, botSpeed })}/>

            <label className="design-toggle">
                <input type="checkbox" checked={design.showKeyHints} onChange={event => onChange({ ...design, showKeyHints: event.target.checked })}/>
                {t("showKeyHints")}
            </label>
        </section>
    </>;
}
