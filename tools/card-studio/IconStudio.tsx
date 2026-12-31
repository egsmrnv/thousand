import { useState } from "react";
import type { ComponentProps, ReactElement, ReactNode } from "react";
import { BOT_IDS, getBotName, getBotSymbol } from "../../src/bots/index.ts";
import { Icon } from "../../src/web/PlayingCard.tsx";
import inlineIcons from "./assets/inline-icons.svg?url&no-inline";
import "./icon-studio.css";

// Preview local artwork as images only. Never insert SVG markup into the page.
// Локальные рисунки показываем как изображения, не вставляем их разметку в страницу.
const drafts = import.meta.glob<string>("./icons/*.[sS][vV][gG]", { eager: true, query: "?raw", import: "default" });
const files = new Map(Object.entries(drafts).map(([path, svg]) => [path.slice("./icons/".length), "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg)]));
type Entry = { id: string; ru: string; en: string; original: ReactNode; size: string };

function entry(id: string, ru: string, en: string, original: ReactNode, size = "24 × 24"): Entry {
    return { id, ru, en, original, size };
}

function icon(id: ComponentProps<typeof Icon>["name"], ru: string, en: string): Entry {
    return entry(id, ru, en, <Icon name={id}/>);
}

function inline(id: string, ru: string, en: string, width = 24): Entry {
    return entry(id, ru, en, <svg viewBox={`0 0 ${width} 24`}><use href={`${inlineIcons}#${id}`}/></svg>, width + " × 24");
}

const groups = [
    { ru: "Подсказки у руки", en: "Hand prompts", items: [
        inline("exchange", "Передайте карты", "Give away cards", 28),
        inline("lead", "Ваш ход", "Your turn", 28),
        inline("follow", "Положите карту во взятку", "Play to the trick", 28)
    ] },
    { ru: "Игра и студия · Tabler", en: "Game and studio · Tabler", items: [
        icon("settings", "Настройки", "Settings"), icon("x", "Закрыть", "Close"), icon("chevron-down", "Раскрыть список", "Expand"),
        icon("cards", "Карты", "Cards"), icon("sun", "Светлая тема", "Light theme"), icon("moon", "Тёмная тема", "Dark theme"),
        icon("plus", "Добавить / новая игра", "Add / new game")
    ] },
    { ru: "Меню и навигация", en: "Menu and navigation", items: [
        inline("account", "Вход", "Sign in"), inline("language", "Язык", "Language"), inline("play", "Играть / прослушать", "Play / listen"),
        inline("training", "Обучение", "Training"), inline("multiplayer", "Игра по сети", "Multiplayer"), inline("lock", "Замок", "Lock"),
        icon("history", "История", "History"), icon("rules", "Правила", "Rules"), icon("exit", "Выход", "Exit")
    ] },
    { ru: "События и управление", en: "Events and controls", items: [
        entry("banana", "Банан", "Banana", "🍌"), entry("bolt", "Болт", "Bolt", "🔩"), entry("notice", "Уведомление", "Notice", "🧾"),
        entry("warning", "Опасная зона", "Danger zone", "⚠"), entry("check", "Подтверждение", "Confirmation", "✓"),
        entry("active-player", "Активный игрок", "Active player", "●"), entry("sitting-dealer", "Сдающий пропускает", "Dealer sits out", "◇"),
        entry("talon", "Прикуп", "Talon", "▣"), entry("arrow-right", "Переход в примерах", "Next step", "→"),
        entry("help", "Помощь", "Help", "?"), entry("minus", "Уменьшить заказ", "Decrease contract", "−")
    ] },
    { ru: "Соперники", en: "Opponents", items: BOT_IDS.map(id => entry(id, getBotName(id, "ru"), getBotName(id, "en"), getBotSymbol(id))) },
    { ru: "Аватары", en: "Avatars", items: [
        entry("star", "Звезда", "Star", "★"), entry("anchor", "Якорь", "Anchor", "⚓"), entry("flower", "Цветок", "Flower", "✿"), entry("knight", "Конь", "Knight", "♞")
    ] }
];

const references = [
    icon("gameContractor", "Заказчик", "Contractor"), icon("gameDealer", "Сдающий", "Dealer"), icon("gameMarriage", "Марьяж", "Marriage"),
    icon("gameBidLeader", "Лидер торгов", "High bidder"), icon("gameBidLeader2", "Запасная корона", "Alternate crown"),
    ...(["clubs", "diamonds", "heart", "spade"] as const).flatMap((name, index) => (["outline", "filled"] as const).map(style =>
        entry(style + "-" + name, ["Трефы", "Бубны", "Черви", "Пики"][index], name, <Icon name={name} style={style}/>, "28 × 28")))
];

const items = groups.flatMap(group => group.items);
const filenames = new Set([...items, ...references].map(item => item.id + ".svg"));
const unmatched = [...files.keys()].filter(name => !filenames.has(name));

function source(item: Entry): string | undefined {
    return files.get(item.id + ".svg");
}

function IconTile({ item, language }: { item: Entry; language: "ru" | "en" }): ReactElement {
    const [failed, setFailed] = useState(false);
    const [copied, setCopied] = useState(false);
    const url = source(item);
    const ru = language === "ru";
    const name = item.id + ".svg";

    async function copyName(): Promise<void> {
        try {
            await navigator.clipboard.writeText(name);
            setCopied(true);
        } catch {
            window.prompt(ru ? "Скопируйте имя файла" : "Copy filename", name);
        }
    }

    return <article>
        <div className="icon-pair">
            <div><span aria-hidden="true">{item.original}</span>{ru ? "Сейчас" : "Current"}</div>
            <div>{url && !failed ? <span className="icon-draft"><img src={url} alt={item[language]} onError={() => setFailed(true)}/></span> : <span className="icon-empty">{failed ? "!" : "+"}</span>}
                {failed ? (ru ? "Ошибка SVG" : "Invalid SVG") : url ? (ru ? "Ваш SVG" : "Your SVG") : (ru ? "Нет файла" : "Missing")}
            </div>
        </div>
        <strong>{item[language]}</strong>
        <small>viewBox · {item.size}</small>
        <button onClick={copyName} onBlur={() => setCopied(false)} title={ru ? "Скопировать имя файла" : "Copy filename"}><code>{name}</code> <span aria-hidden="true">{copied ? "✓" : "⧉"}</span></button>
    </article>;
}

export function IconStudio(): ReactElement {
    const [language, setLanguage] = useState<"ru" | "en">("ru");
    const [query, setQuery] = useState("");
    const [missing, setMissing] = useState(false);
    const ru = language === "ru";

    const catalog = [...groups, { ru: "Уже в игре · для сравнения", en: "Existing artwork · reference", items: references }];
    const visible = catalog.map(group => ({ ...group, items: group.items.filter(item => (!missing || !source(item)) && [item.id + ".svg", item.ru, item.en].some(value => value.toLowerCase().includes(query.trim().toLowerCase()))) }));
    return <div className="icon-catalog" lang={language}>
        <div className="icon-tools">
            <h2>{ru ? "Свои иконки" : "Custom icons"}</h2>
            <strong>{items.filter(source).length} / {items.length} {ru ? "файлов" : "files"}</strong>
            <button onClick={() => setLanguage(ru ? "en" : "ru")}>{ru ? "EN" : "RU"}</button>
        </div>
        <p>{ru ? "Нажмите имя, чтобы скопировать его. Сохраните отдельный SVG в " : "Click a filename to copy it. Save a standalone SVG in "}<code>tools/card-studio/icons/</code>{ru ? " и обновите страницу. Изменения видны только в студии. Последняя группа не входит в счётчик." : " and refresh the page. Changes only affect the studio. The last group is excluded from the count."}</p>
        <div className="icon-tools">
            <input type="search" aria-label={ru ? "Поиск иконок" : "Search icons"} placeholder={ru ? "Название или имя SVG" : "Label or SVG filename"} value={query} onChange={event => setQuery(event.target.value)}/>
            <label><input type="checkbox" checked={missing} onChange={event => setMissing(event.target.checked)}/> {ru ? "Без файла" : "Missing only"}</label>
        </div>
        {unmatched.length > 0 && <p role="status">{ru ? "Проверьте имена файлов вне каталога" : "Check these unrecognized filenames"} — <code>{unmatched.join(", ")}</code></p>}
        {visible.every(group => !group.items.length) && <p>{ru ? "Иконки не найдены" : "No matching icons"}</p>}
        {visible.map(group => group.items.length > 0 && <section key={group.en}>
            <h3>{group[language]} · {group.items.length}</h3>
            <div className="icon-grid">{group.items.map(item => <IconTile key={item.id} item={item} language={language}/>)}</div>
        </section>)}
    </div>;
}
