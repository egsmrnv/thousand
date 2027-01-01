import { useEffect, useState } from "react";
import type { ReactElement } from "react";
import { createRoot } from "react-dom/client";
import { Icon, PlayingCard, suits } from "../../src/web/PlayingCard.tsx";
import type { CardFace, CardStyle, VisualSuit } from "../../src/web/PlayingCard.tsx";
import "./studio.css";
import { BackgroundStudio } from "./BackgroundStudio.tsx";
import { IconStudio } from "./IconStudio.tsx";
import { SoundStudio } from "./SoundStudio.tsx";

const ranks = ["2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K", "A"];
const samples: CardFace[] = [
    { rank: "9", suit: suits.clubs }, { rank: "10", suit: suits.heart },
    { rank: "J", suit: suits.spade }, { rank: "Q", suit: suits.diamonds },
    { rank: "K", suit: suits.clubs }, { rank: "A", suit: suits.heart }
];
const standardSuits = Object.values(suits);

function CardStudio(): ReactElement {
    const [tab, setTab] = useState(location.hash);
    const sounds = tab === "#sounds";
    const icons = tab === "#icons";
    const backgrounds = tab === "#backgrounds";
    useEffect(() => {
        const changeTab = () => setTab(location.hash);
        window.addEventListener("hashchange", changeTab);
        return () => window.removeEventListener("hashchange", changeTab);
    }, []);

    const [dark, setDark] = useState(false);
    const [view, setView] = useState<"fan" | "single">("fan");
    const [style, setStyle] = useState<CardStyle>("mixed");
    const [rank, setRank] = useState("A");
    const [customRank, setCustomRank] = useState("1");
    const [standardSuit, setStandardSuit] = useState<VisualSuit | null>(suits.heart);
    const [symbol, setSymbol] = useState("★");
    const [deckSize, setDeckSize] = useState(24);
    const [enlargeIndex, setEnlargeIndex] = useState(false);

    const suit = standardSuit ?? { name: symbol, mark: { text: symbol } };
    const face = { rank: rank === "custom" ? customRank : rank, suit };
    const fan = samples.filter(card => card.rank !== face.rank || card.suit !== suit).slice(0, 5);
    const preview = view === "fan" ? [...fan, face] : [face];
    const deckRanks = ranks.slice(-deckSize / standardSuits.length);

    return <div className="studio" data-theme={dark ? "dark" : "light"} data-enlarge-index={enlargeIndex}>
        <header className="masthead"><div className="shell masthead-inner">
            <div className="brand"><Icon name="cards" /><span>Thousand</span></div>
            <span className="edition">Browser Edition</span>
            <div className="theme-switch" role="group" aria-label="Тема">
                <button aria-label="Светлая тема" title="Светлая тема" aria-pressed={!dark} onClick={() => setDark(false)}><Icon name="sun" /></button>
                <button aria-label="Тёмная тема" title="Тёмная тема" aria-pressed={dark} onClick={() => setDark(true)}><Icon name="moon" /></button>
            </div>
        </div></header>

        <main className="shell">
            <div className="studio-heading">
                <h1>Конструктор карт</h1>
                <nav aria-label="Разделы конструктора">
                    <a href="#cards" aria-current={!sounds && !icons && !backgrounds ? "page" : undefined}>Карты</a>
                    <a href="#sounds" aria-current={sounds ? "page" : undefined}>Звуки</a>
                    <a href="#icons" aria-current={icons ? "page" : undefined}>Иконки</a>
                    <a href="#backgrounds" aria-current={backgrounds ? "page" : undefined}>Фоны</a>
                </nav>
            </div>
            {backgrounds ? <BackgroundStudio cards={samples} style={style}/> : icons ? <IconStudio/> : sounds ? <SoundStudio style={style} dark={dark}/> : <>
            <div className="workspace">
                <section className="table" aria-label="Предпросмотр карты">
                    <div className="view-switch" role="group" aria-label="Вид предпросмотра">
                        <button aria-pressed={view === "fan"} onClick={() => setView("fan")}>Веер</button>
                        <button aria-pressed={view === "single"} onClick={() => setView("single")}>Карта</button>
                    </div>
                    <div className="hand" data-view={view}>
                        {preview.map((card, index) => <div className="in-hand" key={index}>
                            <PlayingCard {...card} style={style}/>
                        </div>)}
                    </div>
                </section>

                <section className="settings" aria-labelledby="settings-title">
                    <h2 id="settings-title">Настройки карты</h2>
                    <fieldset><legend>Масть</legend>
                        <div className="suit-options">
                            {standardSuits.map(item => <button key={item.name} aria-label={item.name} title={item.name}
                                aria-pressed={standardSuit === item} data-ink={item.red ? "red" : "black"}
                                onClick={() => setStandardSuit(item)}>
                                {"icon" in item.mark && <Icon name={item.mark.icon} style={style}/>}
                            </button>)}
                            <button aria-label="Своя масть" title="Своя масть" aria-pressed={!standardSuit}
                                onClick={() => setStandardSuit(null)}><Icon name="plus" /></button>
                        </div>
                        {!standardSuit && <label className="custom">Символ масти
                            <input value={symbol} onChange={event => setSymbol(event.target.value)} />
                        </label>}
                    </fieldset>
                    <div className="field">
                        <label htmlFor="rank">Ранг</label>
                        <span className="select-box"><select id="rank" value={rank} onChange={event => setRank(event.target.value)}>
                            {ranks.map(value => <option key={value}>{value}</option>)}
                            <option value="custom">Свой ранг…</option>
                        </select><Icon name="chevron-down" /></span>
                        {rank === "custom" && <label className="custom">Надпись на карте
                            <input value={customRank} onChange={event => setCustomRank(event.target.value)} />
                        </label>}
                    </div>
                    <fieldset><legend>Стиль масти</legend>
                        <div className="style-options">
                            <button aria-pressed={style === "mixed"} onClick={() => setStyle("mixed")}>По умолчанию</button>
                            <button aria-pressed={style === "filled"} onClick={() => setStyle("filled")}>Все с заливкой</button>
                            <button aria-pressed={style === "outline"} onClick={() => setStyle("outline")}>Все с обводкой</button>
                        </div>
                    </fieldset>
                    <label className="index-option">
                        <input type="checkbox" checked={enlargeIndex} onChange={event => setEnlargeIndex(event.target.checked)} />
                        Увеличивать ранг и масть
                    </label>
                </section>
            </div>

            <section className="collection" aria-labelledby="deck-title">
                <div className="collection-heading">
                    <h2 id="deck-title">Колода</h2>
                    <span className="select-box"><select aria-label="Состав колоды" value={deckSize}
                        onChange={event => setDeckSize(Number(event.target.value))}>
                        <option value="24">Тысяча · 24</option>
                        <option value="36">Короткая · 36</option>
                        <option value="52">Полная · 52</option>
                    </select><Icon name="chevron-down" /></span>
                </div>
                <div className="deck">
                    {standardSuits.map(item => <section className="deck-group" key={item.name} aria-label={item.name}>
                        {[false, true].map(compact => <div key={String(compact)}>
                            <h3>{item.name}{compact ? " · мини" : ""}</h3>
                            <div className="deck-suit" data-compact={compact} role="group" aria-label={compact ? "Мини-карты" : "Карты"}>
                                {deckRanks.map(value => <button key={value} className="specimen" aria-label={`${value} · ${item.name}`}
                                    aria-pressed={face.rank === value && standardSuit === item}
                                    onClick={() => { setRank(value); setStandardSuit(item); }}>
                                    <PlayingCard rank={value} suit={item} style={style} compact={compact}/>
                                </button>)}
                            </div>
                        </div>)}
                    </section>)}
                </div>
            </section>
            </>}
        </main>
    </div>;
}

createRoot(document.getElementById("root")!).render(<CardStudio />);
