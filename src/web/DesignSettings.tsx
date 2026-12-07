import type { ReactElement } from "react";
import { Icon } from "./PlayingCard.tsx";
import type { CardStyle } from "./PlayingCard.tsx";
import type { BotSpeed } from "./game/automation.ts";

export type Theme = "light" | "dark";
const felts = [
    ["green", "Зелёный"], ["teal", "Бирюзовый"], ["blue", "Синий"],
    ["violet", "Фиолетовый"], ["red", "Красный"], ["orange", "Оранжевый"],
    ["gold", "Жёлтый"], ["neutral", "Белый / графитовый"]
] as const;

export interface Design {
    felt: typeof felts[number][0];
    theme: Theme;
    deck: Theme | "auto";
    style: CardStyle;
    botSpeed: BotSpeed;
}

const storageKey = "thousand.table.design";
const defaultDesign: Design = { felt: "green", theme: "light", deck: "auto", style: "outline", botSpeed: "normal" };

export function readDesign(): Design {
    try {
        const value = JSON.parse(localStorage.getItem(storageKey) ?? "{}");

        return {
            felt: felts.find(([id]) => id === value?.felt)?.[0] ?? defaultDesign.felt,
            theme: value?.theme === "dark" ? "dark" : "light",
            deck: value?.deck === "light" || value?.deck === "dark" ? value.deck : "auto",
            style: value?.style === "filled" ? "filled" : "outline",
            botSpeed: value?.botSpeed === "slow" || value?.botSpeed === "fast" ? value.botSpeed : "normal"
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

export function DesignSettings({ design, onChange }: { design: Design; onChange: (design: Design) => void }): ReactElement {
    return <>
        <button className="settings-trigger" popoverTarget="design-settings" aria-label="Настройки игры" title="Настройки игры">
            <Icon name="settings" />
        </button>
        <section popover="auto" id="design-settings" className="design-settings" aria-labelledby="design-title">
            <header><h1 id="design-title">Настройки</h1>
                <button popoverTarget="design-settings" popoverTargetAction="hide" aria-label="Закрыть настройки"><Icon name="x" /></button>
            </header>
            <Choice<Theme> label="Тема стола" value={design.theme} options={[["light", "День"], ["dark", "Ночь"]]}
                onChange={theme => onChange({ ...design, theme })} />
            <fieldset className="design-choice">
                <legend>Цвет сукна</legend>
                <div className="swatches">{felts.map(([id, name]) => <label key={id} data-felt={id} title={name}>
                    <input type="radio" name="felt" aria-label={name} checked={design.felt === id}
                        onChange={() => onChange({ ...design, felt: id })} />
                    <span aria-hidden="true" />
                </label>)}</div>
            </fieldset>
            <Choice<Design["deck"]> label="Тема колоды" value={design.deck} options={[["auto", "Как у стола"], ["light", "День"], ["dark", "Ночь"]]}
                onChange={deck => onChange({ ...design, deck })} />
            <Choice<CardStyle> label="Стиль мастей" value={design.style} options={[["outline", "Контур"], ["filled", "Заливка"]]}
                onChange={style => onChange({ ...design, style })} />
            <Choice<BotSpeed> label="Скорость игры" value={design.botSpeed} options={[["slow", "0.5×"], ["normal", "1×"], ["fast", "2×"]]} onChange={botSpeed => onChange({ ...design, botSpeed })}/>
        </section>
    </>;
}
