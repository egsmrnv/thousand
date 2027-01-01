import { createContext, useContext, useLayoutEffect, useRef, useState } from "react";
import type { ReactElement } from "react";
import { BACKGROUNDS } from "../../multiplayer/backgrounds.ts";
import type { BackgroundPreview, DuelController, RoomAppearance } from "../../multiplayer/protocol.ts";
import { useTranslation } from "../locale-context.ts";
import { usePreferences } from "./context.ts";
import { prepareBackground, surfaceStyle } from "./background-image.ts";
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

type OptionsProps = {
    readonly shared: boolean;
    readonly onLoadStart?: () => void;
    readonly selection: BackgroundPreview | RoomAppearance;
    readonly choose: (selection: BackgroundPreview) => void;
};

function BackgroundOptions({ shared, selection, choose, onLoadStart }: OptionsProps): ReactElement {
    const { language, t } = useTranslation();
    const [status, setStatus] = useState<"busy" | "error" | null>(null);
    const input = useRef<HTMLInputElement>(null);
    const name = shared ? "room-background" : "personal-background";

    function select(value: BackgroundPreview): void {
        setStatus(null);
        choose(value);
    }

    async function load(file: File): Promise<void> {
        const picker = input.current;
        onLoadStart?.();
        setStatus("busy");
        try {
            const jpeg = await prepareBackground(file);
            if (picker && picker === input.current) {
                select({ background: "uploaded", jpeg });
            }
        } catch {
            if (picker === input.current) setStatus("error");
        }
    }

    return (
        <>
            <div className="background-options">
                <label>
                    <input type="radio" name={name} value="personal" checked={selection.background === "personal"} disabled={status === "busy"} onChange={() => select({ background: "personal" })}/>
                    <span data-room-background="personal" aria-hidden="true"/>
                    {t(shared ? "backgroundPersonal" : "backgroundDefault")}
                </label>
                {BACKGROUNDS.map(item => (
                    <label key={item.id}>
                        <input type="radio" name={name} value={item.id} checked={item.id === selection.background} disabled={status === "busy"} onChange={() => select({ background: item.id })}/>
                        <span style={surfaceStyle({ background: item.id })} aria-hidden="true"/>
                        {item[language]}
                    </label>
                ))}
            </div>
            <div className="background-file">
                {selection.background === "uploaded" && <span role="img" aria-label={t("backgroundUploaded")} style={surfaceStyle(selection)}/>}
                <input type="file" ref={input} hidden accept="image/jpeg,image/png,image/webp" onChange={event => {
                    const file = event.currentTarget.files?.[0];
                    event.currentTarget.value = "";
                    if (file) void load(file);
                }}/>
                <button type="button" className="setup-button" disabled={status === "busy"} onClick={() => input.current?.click()}>{t(status === "busy" ? "backgroundLoading" : shared ? "backgroundFileRoom" : "backgroundFile")}</button>
            </div>
            {status === "error" ? <p role="alert">{t("backgroundFailure")}</p> : <p>{t(shared && selection.background === "uploaded" ? "backgroundSharing" : "backgroundType")}</p>}
        </>
    );
}

export function PersonalBackgroundControls(): ReactElement {
    const { personalBackground, setPersonalBackground } = usePreferences();
    const { t } = useTranslation();
    const room = useContext(RoomBackgroundContext);

    function choose(value: BackgroundPreview): void {
        setPersonalBackground(value.background === "personal" ? undefined : value);
        if (room && room.appearance.background !== "personal")
            room.setHidden(true);
    }

    return (
        <details className="personal-background">
            <summary>{t("personalBackground")}</summary>
            <BackgroundOptions shared={false} selection={personalBackground ?? { background: "personal" }} choose={choose}/>
            <p>{t("backgroundLocal")}</p>
        </details>
    );
}

// A preview belongs to one confirmed revision. Closing settings discards it.
// Предпросмотр привязан к подтверждённой версии и сбрасывается при закрытии настроек.
function BackgroundPicker({ appearance, change, preview, setPreview }: BackgroundSettings): ReactElement {
    const { t } = useTranslation();
    useLayoutEffect(() => () => setPreview(undefined), [setPreview]);

    function apply(): void {
        if (!preview) return;
        const command = preview.background === "uploaded" ? { kind: "uploadBackground" as const, jpeg: preview.jpeg } : { kind: "setTableBackground" as const, background: preview.background };
        change(appearance.revision, command);
    }

    return (
        <>
            <BackgroundOptions key={appearance.revision} shared onLoadStart={() => setPreview(undefined)} selection={preview ?? appearance} choose={setPreview}/>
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
