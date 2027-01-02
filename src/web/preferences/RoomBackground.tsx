import { createContext, useContext, useLayoutEffect, useRef, useState } from "react";
import type { ReactElement } from "react";
import { BACKGROUNDS } from "../../multiplayer/backgrounds.ts";
import type { BackgroundPreview, DuelController, RoomAppearance, TableBackground } from "../../multiplayer/protocol.ts";
import { useTranslation } from "../locale-context.ts";
import { usePreferences } from "./context.ts";
import { prepareBackground, roomBackgroundJPEG, surfaceStyle } from "./background-image.ts";
import "./room-background.css";

type BackgroundSettings = {
    readonly appearance: RoomAppearance;
    readonly rejected: boolean;
    readonly host: boolean;
    readonly preview?: BackgroundPreview;
    readonly setPreview: (value?: BackgroundPreview) => void;
    readonly hidden: boolean;
    readonly setHidden: (hidden: boolean) => void;
    readonly change: DuelController["changeAppearance"];
};

export const RoomBackgroundContext = createContext<BackgroundSettings | null>(null);

function PatternOptions({ shared, selected, choose, disabled }: { shared: boolean; selected: TableBackground | "uploaded"; choose: (background: TableBackground) => void; disabled: boolean }): ReactElement {
    const { language, t } = useTranslation();
    const name = shared ? "room-background" : "personal-background";

    return (
        <div className="background-options">
            <label>
                <input type="radio" name={name} value="personal" checked={selected === "personal"} disabled={disabled} onChange={() => choose("personal")}/>
                <span data-room-background="personal" aria-hidden="true"/>
                {t(shared ? "backgroundPersonal" : "backgroundDefault")}
            </label>
            {BACKGROUNDS.map(item => (
                <label key={item.id}>
                    <input type="radio" name={name} value={item.id} checked={item.id === selected} disabled={disabled} onChange={() => choose(item.id)}/>
                    <span style={surfaceStyle({ background: item.id })} aria-hidden="true"/>
                    {item[language]}
                </label>
            ))}
        </div>
    );
}

type OptionsProps = {
    readonly onLoadStart: () => void;
    readonly selection: BackgroundPreview | RoomAppearance;
    readonly choose: (selection: BackgroundPreview) => void;
};

function BackgroundOptions({ selection, choose, onLoadStart }: OptionsProps): ReactElement {
    const { personalPhoto } = usePreferences();
    const { t } = useTranslation();
    const [status, setStatus] = useState<"busy" | "error" | null>(null);
    const input = useRef<HTMLInputElement>(null);
    const generation = useRef(0);

    function select(value: BackgroundPreview): void {
        generation.current++;
        setStatus(null);
        choose(value);
    }

    async function load(image: Promise<Blob>): Promise<void> {
        const picker = input.current;
        const token = ++generation.current;
        onLoadStart();
        setStatus("busy");
        try {
            const jpeg = await roomBackgroundJPEG(await image);
            if (picker && picker === input.current && token === generation.current)
                select({ background: "uploaded", jpeg });
        } catch {
            if (picker === input.current && token === generation.current) setStatus("error");
        }
    }

    return (
        <>
            <PatternOptions shared selected={selection.background} choose={background => select({ background })} disabled={status === "busy"}/>
            <div className="background-file">
                {selection.background === "uploaded" && <span role="img" aria-label={t("backgroundUploaded")} style={surfaceStyle(selection)}/>}
                <input type="file" ref={input} hidden accept="image/jpeg,image/png,image/webp" onChange={event => {
                    const file = event.currentTarget.files?.[0];
                    event.currentTarget.value = "";
                    if (file) void load(prepareBackground(file));
                }}/>
                <button type="button" className="setup-button" disabled={status === "busy"} onClick={() => input.current?.click()}>{t(status === "busy" ? "backgroundLoading" : "backgroundFileRoom")}</button>
                {personalPhoto && <button type="button" className="setup-button" disabled={status === "busy"} onClick={() => { void load(Promise.resolve(personalPhoto.image)); }}>{t("backgroundUseSaved")}</button>}
            </div>
            {status === "error" ? <p role="alert">{t("backgroundFailure")}</p> : <p>{t(selection.background === "uploaded" ? "backgroundSharing" : "backgroundType")}</p>}
        </>
    );
}

function PersonalBackgroundOptions(): ReactElement {
    const { personalBackground, personalPhoto, backgroundStatus, setPersonalBackground, uploadPersonalPhoto, deletePersonalPhoto } = usePreferences();
    const { t } = useTranslation();
    const room = useContext(RoomBackgroundContext);
    const [status, setStatus] = useState<"busy" | "error" | null>(null);
    const generation = useRef(0);
    const input = useRef<HTMLInputElement>(null);
    const loading = backgroundStatus === "loading";
    const selected = personalBackground?.background ?? "personal";

    function hideShared(): void {
        if (room && room.appearance.background !== "personal")
            room.setHidden(true);
    }

    function choose(background: TableBackground | "uploaded"): void {
        generation.current++;
        setStatus(null);
        setPersonalBackground(background);
        hideShared();
    }

    async function load(file: File): Promise<void> {
        const picker = input.current;
        const token = ++generation.current;
        setStatus("busy");
        try {
            const accepted = await uploadPersonalPhoto(file);
            if (picker === input.current && token === generation.current) {
                setStatus(null);
                if (accepted) hideShared();
            }
        } catch {
            if (picker === input.current && token === generation.current) setStatus("error");
        }
    }

    return (
        <div data-background-status={backgroundStatus}>
            <PatternOptions shared={false} selected={selected} choose={choose} disabled={loading}/>
            <div className="background-file">
                {personalPhoto && <label className="personal-photo">
                    <input type="radio" name="personal-background" value="uploaded" checked={selected === "uploaded"} disabled={loading} onChange={() => choose("uploaded")}/>
                    <span role="img" aria-label={t("backgroundUploaded")} style={surfaceStyle({ background: "uploaded", url: personalPhoto.url })}/>
                </label>}
                <input type="file" ref={input} hidden accept="image/jpeg,image/png,image/webp" disabled={loading} onChange={event => {
                    const file = event.currentTarget.files?.[0];
                    event.currentTarget.value = "";
                    if (file) void load(file);
                }}/>
                <button type="button" className="setup-button" disabled={loading} onClick={() => input.current?.click()}>{t(status === "busy" ? "backgroundLoading" : personalPhoto ? "backgroundReplace" : "backgroundFile")}</button>
                {personalPhoto && <button type="button" className="setup-button" onClick={() => { generation.current++; setStatus(null); deletePersonalPhoto(); }}>{t("backgroundDelete")}</button>}
            </div>
            {status === "error" ? <p role="alert">{t("backgroundFailure")}</p> : <p>{t("backgroundType")}</p>}
            {loading ? <p role="status">{t("backgroundRestoring")}</p> : backgroundStatus !== "ready" && <p role="alert">{t(backgroundStatus === "newer" ? "backgroundNewer" : backgroundStatus === "corrupt" ? "backgroundCorrupt" : "backgroundUnavailable")}</p>}
        </div>
    );
}

export function PersonalBackgroundControls(): ReactElement {
    const { backgroundOwner } = usePreferences();
    const { t } = useTranslation();

    return (
        <details className="personal-background">
            <summary>{t("personalBackground")}</summary>
            <PersonalBackgroundOptions key={backgroundOwner}/>
            <p>{t("backgroundLocal")}</p>
        </details>
    );
}

// A preview belongs to one confirmed revision. Closing settings discards it.
// Предпросмотр привязан к подтверждённой версии и сбрасывается при закрытии настроек.
function BackgroundPicker({ appearance, change, preview, setPreview }: BackgroundSettings): ReactElement {
    const { t } = useTranslation();
    const { backgroundOwner } = usePreferences();
    useLayoutEffect(() => () => setPreview(undefined), [setPreview, backgroundOwner]);

    function apply(): void {
        if (!preview) return;
        const command = preview.background === "uploaded" ? { kind: "uploadBackground" as const, jpeg: preview.jpeg } : { kind: "setTableBackground" as const, background: preview.background };
        change(appearance.revision, command);
    }

    return (
        <>
            <BackgroundOptions key={appearance.revision + ":" + backgroundOwner} onLoadStart={() => setPreview(undefined)} selection={preview ?? appearance} choose={setPreview}/>
            <button type="button" className="setup-button primary" disabled={!preview || (preview.background !== "uploaded" && preview.background === appearance.background)} onClick={apply}>{t("applyBackground")}</button>
        </>
    );
}

export function RoomBackgroundControls(): ReactElement | null {
    const room = useContext(RoomBackgroundContext);
    const { t } = useTranslation();
    if (!room) return null;
    const { appearance, host, hidden, setHidden, change, rejected } = room;

    return (
        <fieldset className="preferences-choice room-background">
            <legend>{t("sharedBackground")}</legend>
            {host && <label className="preferences-toggle"><input type="checkbox" name="allow-background" checked={appearance.allowed} onChange={event => change(appearance.revision, { kind: "setBackgroundPermission", allowed: event.target.checked })}/>{t("allowBackground")}</label>}
            {host || appearance.allowed ? !hidden && <BackgroundPicker {...room}/> : <p>{t("hostBackground")}</p>}
            {(appearance.background !== "personal" || hidden) && <label className="preferences-toggle"><input type="checkbox" name="hide-background" checked={hidden} onChange={event => setHidden(event.target.checked)}/>{t("hideBackground")}</label>}
            {rejected && <p role="alert">{t("backgroundRejected")}</p>}
        </fieldset>
    );
}
