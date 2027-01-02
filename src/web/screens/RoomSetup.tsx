import { useEffect, useState } from "react";
import type { ReactElement } from "react";
import { AVATARS, validNickname } from "../../multiplayer/profile.ts";
import type { AccountInfo } from "../../multiplayer/profile.ts";
import { account } from "../game/account.ts";
import { AccountHistory } from "./HistoryScreens.tsx";
import type { JoinOptions } from "../game/duel.ts";
import { PLAYER_COUNTS } from "../game/types.ts";
import { useTranslation } from "../locale-context.ts";
import { usePreferences } from "../preferences/context.ts";
import type { MessageKey } from "../i18n.ts";

type Mode = "login" | "register" | "edit" | "profile";
const errors: Record<string, MessageKey> = {
    taken: "roomTaken", limit: "roomLimit", invalid: "roomInvalid", code: "roomWrongCode", exists: "roomExists", credentials: "roomCredentials"
};

function suggestedName(): string {
    return "Player" + (10000 + crypto.getRandomValues(new Uint32Array(1))[0] % 90000);
}

type RoomSetupProps = {
    invite?: string;
    resume?: Extract<JoinOptions, { kind: "resume" }>;
    onTransfer?: (ticket: string) => void;
    onIdentity?: (data: AccountInfo) => void;
    previous: Exclude<JoinOptions, { kind: "resume" }> | null;
    enter?: (options: JoinOptions) => void;
    issue?: MessageKey;
};

export function RoomSetup({ invite, resume, enter, issue, previous, onIdentity, onTransfer }: RoomSetupProps): ReactElement {
    const { t } = useTranslation();
    const { preferences } = usePreferences();
    const standalone = !enter;
    const [mode, setMode] = useState<Mode>("login");
    const [info, setInfo] = useState<AccountInfo>();
    const [nickname, setNickname] = useState(suggestedName);
    const [avatar, setAvatar] = useState<string>(AVATARS[0]);
    const [count, setCount] = useState(previous?.kind === "create" ? previous.count : 2);
    const [challenge, setChallenge] = useState("");
    const [busy, setBusy] = useState(true);
    const [error, setError] = useState<MessageKey | undefined>(() => location.hash === "#auth-error" ? "roomFailure" : issue);

    function populate(data: AccountInfo): void {
        onIdentity?.(data);
        setInfo(data);
        setChallenge("");
        setMode(data.signedIn ? (data.profile ? "profile" : "edit") : "login");
        setNickname(data.profile?.nickname ?? suggestedName());
        setAvatar(data.profile?.avatar ?? (data.photo ? "yandex" : AVATARS[0]));
    }

    useEffect(() => {
        let mounted = true;
        void account({ kind: "info" }).then(data => {
            if (mounted) {
                if (data.signedIn) populate(data);
                else {
                    setInfo(data);
                    onIdentity?.(data);
                }
            }
        }).catch(() => {
            if (mounted) setError("roomFailure");
        }).finally(() => {
            if (mounted) setBusy(false);
        });
        return () => { mounted = false; };
    }, []);

    function change(next: Mode): void {
        setChallenge("");
        setError(undefined);
        setMode(next);
    }

    async function perform(kind: string, fields: object = {}): Promise<void> {
        setBusy(true);
        setError(undefined);
        try {
            const result = await account({ kind, ...fields });
            if (result.error)
                setError(errors[result.error] ?? "roomFailure");
            else if (result.id)
                setChallenge(result.id);
            else if (result.url)
                location.assign(result.url);
            else
                populate(await account({ kind: "info" }));
        } catch {
            setError("roomFailure");
        } finally {
            setBusy(false);
        }
    }

    const authentication = mode === "login" || mode === "register";
    const editing = mode === "edit";
    const room = mode === "profile" && !resume ? info?.activeRoom : undefined;
    const playing = !!enter && mode === "profile" && !room;
    const label = mode === "login" ? "roomLogin" : mode === "register" ? (challenge ? "roomConfirm" : "roomSend") : editing ? "roomSave" : resume ? "roomResume" : invite ? "roomJoin" : "roomCreate";
    function submit(form: HTMLFormElement): void {
        if (busy) return;

        if (authentication) {
            const data = new FormData(form);
            const kind = mode === "login" ? "login" : challenge ? "register" : "request";
            const fields = kind === "request" ? { email: data.get("email") } : { email: data.get("email"), password: data.get("password"), id: challenge, code: data.get("code") };
            void perform(kind, fields);
            return;
        }

        if (!validNickname(nickname))
            return setError("roomNickHelp");

        if (editing)
            return void perform("save", { nickname, avatar });

        if (playing && info?.profile)
            enter(resume ?? (invite ? { kind: "join", invite } : { kind: "create", count, rules: preferences.gameplay.preferredRules }));
    }

    return (
        <>
            <form className="room-form" onSubmit={event => { event.preventDefault(); submit(event.currentTarget); }}>
                {!info?.signedIn && !error && <p>{t(standalone ? "accountIntro" : "roomSignIn")}</p>}
                {info?.registrationPaused && !info.signedIn && <p>{t("roomRegistrationPaused")}</p>}
                {info && !info.signedIn && !info.registrationPaused && (
                    <div className="room-options">
                        {(["login", "register"] as const).map(item => <button key={item} type="button" aria-pressed={mode === item} disabled={busy} onClick={() => change(item)}>{t(item === "login" ? "roomLogin" : "roomRegister")}</button>)}
                    </div>
                )}
                {authentication && (
                    <>
                        <label>{t("roomEmail")}<input type="email" name="email" autoComplete="email" readOnly={!!challenge} required/></label>
                        {(mode === "login" || challenge) && <label>{t("roomPassword")}<input type="password" name="password" minLength={12} maxLength={128} autoComplete={challenge ? "new-password" : "current-password"} required/></label>}
                        {mode === "register" && info?.localMail && <p>{t("roomTest")}</p>}
                        {challenge && <label>{t("roomCode")}<input name="code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" required/></label>}
                    </>
                )}
                {mode === "profile" && (
                    <div className="room-identity">
                        <span>{info?.profile?.photo ? <img src={info.profile.photo} referrerPolicy="no-referrer" alt=""/> : avatar}</span>
                        <strong>{nickname}</strong>
                        <button className="setup-button" type="button" onClick={() => change("edit")} disabled={!!info?.activeRoom}>{t("roomEdit")}</button>
                        <button type="button" className="setup-button" disabled={busy} onClick={() => void perform("logout")}>{t("roomExit")}</button>
                    </div>
                )}
                {room && (
                    <div className="room-field room-return">
                        <strong>{t("roomActive")}</strong>
                        <p>{t(room.connected ? "roomTransfer" : "roomReturnHelp")}</p>
                        <button className="setup-button primary" type="button" disabled={busy} onClick={() => onTransfer ? onTransfer(room.ticket) : enter?.({ kind: "transfer", ticket: room.ticket })}>{t("roomResume")}</button>
                    </div>
                )}
                {editing && (
                    <>
                        <label>{t("roomNick")}<input value={nickname} maxLength={16} onFocus={event => event.target.select()} onChange={event => { setNickname(event.target.value); setError(undefined); }} autoComplete="off" required/></label>
                        <div className="room-field">{t("roomAvatar")}
                            <div className="room-options avatars">
                                {AVATARS.map(icon => <button key={icon} type="button" aria-pressed={icon === avatar} onClick={() => setAvatar(icon)}>{icon}</button>)}
                                {info?.photo && <button type="button" aria-pressed={avatar === "yandex"} onClick={() => setAvatar("yandex")}><img src={info.photo} referrerPolicy="no-referrer" alt=""/>{t("roomYandexImage")}</button>}
                            </div>
                        </div>
                    </>
                )}
                {playing && !invite && !resume && (
                    <div className="room-field">{t("playerCount")}
                        <div className="room-options">{PLAYER_COUNTS.map(number => <button key={number} type="button" aria-pressed={number === count} onClick={() => setCount(number)}>{number}</button>)}</div>
                        <p>{t("roomRules")}</p>
                    </div>
                )}
                {error && <strong role="alert">{t(error)}</strong>}
                {(playing || authentication || editing) && <button type="submit" className="setup-button primary" disabled={busy}>{t(label)}</button>}
                {authentication && info?.yandex && <button type="button" className="setup-button" disabled={busy} onClick={() => void perform("yandex", { invite, resume: !!resume })}>{t("roomYandex")}</button>}
                {info?.signedIn && mode !== "profile" && <button type="button" className="setup-button" disabled={busy} onClick={() => void perform("logout")}>{t("roomExit")}</button>}
            </form>
            {standalone && mode === "profile" && info?.owner && <AccountHistory owner={info.owner}/>}
        </>
    );
}
