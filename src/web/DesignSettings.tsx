import type { ReactElement } from "react";
import { Icon } from "./PlayingCard.tsx";
import type { CardStyle } from "./PlayingCard.tsx";

export type Theme = "light" | "dark";
export interface Design {
    theme: Theme;
    deck: Theme | "auto";
    style: CardStyle;
}

const storageKey = "thousand.table.design";
const defaultDesign: Design = { theme: "light", deck: "auto", style: "outline" };

export function readDesign(): Design {
    try {
        const value = JSON.parse(localStorage.getItem(storageKey) ?? "{}");
        return {
            theme: value?.theme === "dark" ? "dark" : "light",
            deck: value?.deck === "light" || value?.deck === "dark" ? value.deck : "auto",
            style: value?.style === "filled" ? "filled" : "outline"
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
        <button className="settings-trigger" popoverTarget="design-settings" aria-label="Настройки оформления" title="Настройки оформления">
            <Icon name="settings" />
        </button>
        <section popover="auto" id="design-settings" className="design-settings" aria-labelledby="design-title">
            <header><h1 id="design-title">Оформление</h1>
                <button popoverTarget="design-settings" popoverTargetAction="hide" aria-label="Закрыть настройки"><Icon name="x" /></button>
            </header>
            <Choice<Theme> label="Тема стола" value={design.theme} options={[["light", "День"], ["dark", "Ночь"]]}
                onChange={theme => onChange({ ...design, theme })} />
            <Choice<Design["deck"]> label="Тема колоды" value={design.deck} options={[["auto", "Как у стола"], ["light", "День"], ["dark", "Ночь"]]}
                onChange={deck => onChange({ ...design, deck })} />
            <Choice<CardStyle> label="Стиль мастей" value={design.style} options={[["outline", "Контур"], ["filled", "Заливка"]]}
                onChange={style => onChange({ ...design, style })} />
        </section>
    </>;
}
