import { createContext, useContext, useLayoutEffect } from "react";
import type { ReactElement } from "react";
import { TABLE_BACKGROUNDS } from "../../multiplayer/protocol.ts";
import type { DuelController, RoomAppearance, TableBackground } from "../../multiplayer/protocol.ts";
import type { MessageKey } from "../i18n.ts";
import { useTranslation } from "../locale-context.ts";

import "./room-background.css";

const labels: Record<TableBackground, MessageKey> = {
    personal: "backgroundPersonal",
    jade: "backgroundJade",
    navy: "backgroundNavy",
    wine: "backgroundWine",
    graphite: "backgroundGraphite"
};

type BackgroundSettings = {
    readonly appearance: RoomAppearance;
    readonly rejected: boolean;
    readonly host: boolean;
    readonly preview?: TableBackground;
    readonly setPreview: (value?: TableBackground) => void;
    readonly hidden: boolean;
    readonly setHidden: (hidden: boolean) => void;
    readonly change: DuelController["changeAppearance"];
};

export const RoomBackgroundContext = createContext<BackgroundSettings | null>(null);

// A preview belongs to one confirmed revision. Closing settings discards it.
// Предпросмотр привязан к подтверждённой версии и сбрасывается при закрытии настроек.
function BackgroundPicker({ appearance, change, preview, setPreview }: BackgroundSettings): ReactElement {
    const { t } = useTranslation();
    const selected = preview ?? appearance.background;
    useLayoutEffect(() => () => setPreview(undefined), [setPreview]);

    return (
        <>
            <div className="background-options">
                {TABLE_BACKGROUNDS.map(id => (
                    <label key={id}>
                        <input type="radio" name="room-background" value={id} checked={id === selected} onChange={() => setPreview(id)}/>
                        <span data-room-background={id} aria-hidden="true"/>
                        {t(labels[id])}
                    </label>
                ))}
            </div>
            <button type="button" className="setup-button primary" disabled={selected === appearance.background} onClick={() => change(appearance.revision, { kind: "setTableBackground", background: selected })}>{t("applyBackground")}</button>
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
            {host || appearance.allowed ? <BackgroundPicker {...room}/> : <p>{t("hostBackground")}</p>}
            {(appearance.background !== "personal" || hidden) && <label className="preferences-toggle"><input type="checkbox" name="hide-background" checked={hidden} onChange={event => setHidden(event.target.checked)}/>{t("hideBackground")}</label>}
            {rejected && <p role="alert">{t("backgroundRejected")}</p>}
        </fieldset>
    );
}
