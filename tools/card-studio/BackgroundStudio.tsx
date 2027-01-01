import { useEffect, useRef, useState } from "react";
import type { ReactElement } from "react";
import { BACKGROUNDS } from "../../src/multiplayer/backgrounds.ts";
import { PlayingCard, suits } from "../../src/web/PlayingCard.tsx";
import type { CardFace, CardStyle } from "../../src/web/PlayingCard.tsx";
import { backgroundURL, imageStyle } from "../../src/web/preferences/background-image.ts";
import "./background-studio.css";

const drafts = import.meta.env.DEV ? import.meta.glob<string>("./backgrounds/*.{svg,png,jpg,jpeg,webp}", { eager: true, query: "?url", import: "default" }) : {};
const catalog = "src/multiplayer/backgrounds.ts";
type Pattern = { id: string; file: string; ru: string; en: string; color: string; width: number; shade: number };
type Draft = { key: string; url: string; settings: Pattern };

function draft(name: string, url: string, key: string): Draft {
    const original = BACKGROUNDS.find(item => item.file === name);
    if (original)
        return { key, url, settings: original };

    const extension = name.split(".").pop()?.toLowerCase();
    const short = name.replace(/\.[^.]+$/, "").replace(/^felt-/, "");
    const id = short.toLowerCase().replace(/[^a-z0-9-]+/g, "-").replace(/^-+|-+$/g, "") || "my-pattern";
    const pattern = extension === "svg";
    return { key, url, settings: { id, file: "felt-" + id + "." + extension, ru: short, en: id, width: pattern ? 96 : 0, color: "#113b32", shade: pattern ? 0 : 48 } };
}

const originals: Draft[] = BACKGROUNDS.map(settings => ({ key: settings.id, settings, url: backgroundURL(settings.file) ?? "" }));
const local = Object.entries(drafts).map(([path, url]) => draft(path.slice(path.lastIndexOf("/") + 1), url, path));

function CatalogGuide({ value, source }: { value: Pattern; source: Draft }): ReactElement {
    const [copied, setCopied] = useState("");
    const existing = originals.find(item => item.settings === source.settings && item.settings.id === value.id);
    const file = existing ? value.file : "felt-" + value.id + "." + value.file.split(".").pop();
    const valid = /^[a-z][a-z0-9-]{0,39}$/.test(value.id) && !["personal", "uploaded"].includes(value.id) && value.ru.trim() && value.en.trim() && (existing || !BACKGROUNDS.some(item => item.id === value.id));
    const line = "    " + JSON.stringify({ ...value, file }) + (existing === originals.at(-1) ? "" : ",");
    const code = useRef<HTMLTextAreaElement>(null);

    async function copy(): Promise<void> {
        try {
            await navigator.clipboard.writeText(line);
            setCopied(line);
        } catch {
            code.current?.focus();
            code.current?.select();
        }
    }

    return (
        <section className="background-guide">
            <h2>{existing ? "Как заменить этот фон" : "Как добавить в игру"}</h2>
            {!valid ? <p role="alert">Укажите оба названия и свободное имя файла. Начните с латинской буквы, используйте a–z, цифры и дефис. До 40 символов.</p> : <>
                <p>{existing ? "Нажмите на путь, чтобы скачать рисунок. Замените им файл в проекте." : "Скачайте рисунок по ссылке и положите в указанную папку."}</p>
                <a download={file} href={source.url}>src/web/assets/{file}</a>
                <p>{existing ? "Для изменения параметров замените строку фона" : "Вставьте строку первой в список BACKGROUNDS"} в <code>{catalog}</code>.</p>
                <textarea aria-label="Строка каталога" rows={3} ref={code} readOnly value={line} onFocus={event => event.target.select()}/>
                <button type="button" onClick={() => void copy()}>{copied === line ? "Скопировано" : "Скопировать строку"}</button>
                <p>Пересоберите игру и перезапустите сервер. Для локальной сети выполните <code>npm run lan</code>.</p>
            </>}
        </section>
    );
}

export function BackgroundStudio({ cards, style }: { cards: readonly CardFace[]; style: CardStyle }): ReactElement {
    const [source, setSource] = useState(originals[0]);
    const [value, setValue] = useState<Pattern>(source.settings);
    const [file, setFile] = useState<Draft>();
    const [portrait, setPortrait] = useState(false);
    const [showCards, setShowCards] = useState(true);
    const [error, setError] = useState(false);
    const input = useRef<HTMLInputElement>(null);
    const existing = originals.includes(source);
    const entries = [...originals, ...local, ...(file ? [file] : [])];

    useEffect(() => () => {
        if (file) URL.revokeObjectURL(file.url);
    }, [file]);

    function select(item: Draft): void {
        setSource(item);
        setValue(item.settings);
        setError(!item.url);
    }

    function open(image: File): void {
        if (!/\.(svg|png|jpe?g|webp)$/i.test(image.name) || image.size > 16 * 1024 * 1024)
            return setError(true);
        const item = draft(image.name, URL.createObjectURL(image), "file:preview");
        setFile(item);
        select(item);
    }

    return (
        <div className="background-studio">
            <div className="background-workspace">
                <section className="background-stage" aria-label="Предпросмотр фона" onDragOver={event => event.preventDefault()} onDrop={event => {
                    event.preventDefault();
                    const image = event.dataTransfer.files[0];
                    if (image) open(image);
                }}>
                    <div className="background-stage-tools">
                        <div className="style-options">
                            <button type="button" aria-pressed={!portrait} onClick={() => setPortrait(false)}>Компьютер</button>
                            <button type="button" aria-pressed={portrait} onClick={() => setPortrait(true)}>Телефон</button>
                        </div>
                        <label><input type="checkbox" checked={showCards} onChange={event => setShowCards(event.target.checked)}/> Карты</label>
                    </div>
                    <div className="background-frame">
                        <div className="table felt-preview" data-portrait={portrait} style={imageStyle(source.url, value.color, value.width, value.shade)}>
                            {source.url && <img key={source.key} hidden src={source.url} alt="" onError={() => setError(true)}/>}
                            {showCards && <>
                                <div className="felt-caption">Раздача №3</div>
                                <div className="felt-trick"><PlayingCard rank="J" suit={suits.clubs} style={style}/><PlayingCard rank="Q" suit={suits.clubs} style={style}/></div>
                                <div className="felt-hand">{cards.map(card => <PlayingCard key={card.rank} {...card} style={style}/>)}</div>
                            </>}
                        </div>
                    </div>
                    <div className="background-gallery">
                        {entries.map(item => (
                            <button type="button" key={item.key} aria-pressed={item === source} title={item.settings.file} onClick={() => select(item)}>
                                <span style={imageStyle(item.url, item.settings.color, item.settings.width, item.settings.shade)}/>
                                {item.settings.ru}{!originals.includes(item) && " · черновик"}
                            </button>
                        ))}
                    </div>
                </section>

                <section className="background-editor">
                    <h2>Фон стола</h2>
                    <input type="file" hidden ref={input} accept=".svg,.png,.webp,.jpg,.jpeg" onChange={event => {
                        const image = event.currentTarget.files?.[0];
                        event.currentTarget.value = "";
                        if (image) open(image);
                    }}/>
                    <button className="open-background" type="button" onClick={() => input.current?.click()}>Открыть свой рисунок</button>
                    <p>Перетащите SVG, PNG, WebP или JPG на стол. Для постоянных черновиков используйте папку <code>tools/card-studio/backgrounds/</code>.</p>
                    {error && <p role="alert">Проверьте изображение и размер файла до 16 МБ.</p>}
                    <div className="style-options">
                        <button type="button" aria-pressed={!!value.width} onClick={() => setValue({ ...value, width: value.width || source.settings.width || 96 })}>Узор</button>
                        <button type="button" aria-pressed={!value.width} onClick={() => setValue({ ...value, width: 0 })}>Заполнить</button>
                    </div>
                    {value.width > 0 && <label>Ширина узора <output>{value.width} px</output><input type="range" min="16" max="400" step="1" value={value.width} onChange={event => setValue({ ...value, width: event.target.valueAsNumber })}/></label>}
                    <label>Затемнение <output>{value.shade}%</output><input type="range" min="0" max="90" value={value.shade} onChange={event => setValue({ ...value, shade: event.target.valueAsNumber })}/></label>
                    <label>Цвет основы<input type="color" value={value.color} onChange={event => setValue({ ...value, color: event.target.value })}/></label>
                    {!existing && <>
                        <label>Имя файла<input type="text" maxLength={40} value={value.id} onChange={event => setValue({ ...value, id: event.target.value })}/></label>
                        <label>Название на русском<input type="text" maxLength={30} value={value.ru} onChange={event => setValue({ ...value, ru: event.target.value })}/></label>
                        <label>Название на английском<input type="text" maxLength={30} value={value.en} onChange={event => setValue({ ...value, en: event.target.value })}/></label>
                    </>}
                    <button type="button" disabled={!error && source.settings === value} onClick={() => select(source)}>Сбросить изменения</button>
                </section>
            </div>
            {!error && <CatalogGuide source={source} value={value}/>}
        </div>
    );
}
