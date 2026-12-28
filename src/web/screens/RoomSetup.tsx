import { useEffect, useState } from "react";
import type { ReactElement } from "react";
import { AVATARS, validNickname } from "../../multiplayer/profile.ts";
import type { AccountInfo } from "../../multiplayer/profile.ts";
import { account } from "../game/account.ts";
import { AccountHistory } from "./HistoryScreens.tsx";
import { LOCAL_ACCOUNT } from "../game/duel.ts";
import type { JoinOptions } from "../game/duel.ts";
import { PLAYER_COUNTS } from "../game/types.ts";
import { useTranslation } from "../locale-context.ts";
import { usePreferences } from "../preferences/context.ts";
import type { MessageKey } from "../i18n.ts";

type Mode = "guest" | "login" | "register" | "edit" | "profile";
const errors: Record<string, MessageKey> = {
    taken: "roomTaken", limit: "roomLimit", invalid: "roomInvalid", code: "roomWrongCode", exists: "roomExists", credentials: "roomCredentials"
};

export function guestName(): string {
    return "Player" + (10000 + crypto.getRandomValues(new Uint32Array(1))[0] % 90000);
}

type RoomSetupProps = {
    invite?: string;
    onIdentity?: (data: AccountInfo) => void;
    previous: Exclude<JoinOptions, { kind: "resume" }> | null;
    enter?: (options: JoinOptions) => void;
    issue?: MessageKey;
};

export function RoomSetup({ invite, enter, issue, previous, onIdentity }: RoomSetupProps): ReactElement {
    const { t } = useTranslation();
    const { preferences } = usePreferences();
    const standalone = !enter;
    const initialMode = standalone ? "login" : "guest";
    const [mode, setMode] = useState<Mode>(initialMode);
    const [info, setInfo] = useState<AccountInfo>();
    const [nickname, setNickname] = useState(() => previous?.nickname ?? guestName());
    const [avatar, setAvatar] = useState<string>(previous?.avatar ?? AVATARS[0]);
    const [count, setCount] = useState(previous?.kind === "create" ? previous.count : 2);
    const [challenge, setChallenge] = useState("");
    const [busy, setBusy] = useState(LOCAL_ACCOUNT);
    const [error, setError] = useState<MessageKey | undefined>(() => location.hash === "#auth-error" ? "roomFailure" : issue);

    function populate(data: AccountInfo): void {
        onIdentity?.(data);
        setInfo(data);
        setMode(data.signedIn ? (data.profile ? "profile" : "edit") : initialMode);
        setNickname(data.profile?.nickname ?? previous?.nickname ?? guestName());
        setAvatar(data.profile?.avatar ?? (data.photo ? "yandex" : previous?.avatar ?? AVATARS[0]));
    }

    useEffect(() => {
        if (!LOCAL_ACCOUNT)
            return;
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
    const playing = !!enter && (mode === "profile" || mode === "guest");
    const label = mode === "login" ? "roomLogin" : mode === "register" ? (challenge ? "roomConfirm" : "roomSend") : editing ? "roomSave" : invite ? "roomJoin" : "roomCreate";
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

        const identity = { account: mode === "profile", nickname, avatar };
        enter?.(invite ? { ...identity, kind: "join", invite } : { ...identity, kind: "create", count, rules: preferences.gameplay.preferredRules });
    }

    return (
        <>
            <form className="room-form" onSubmit={event => { event.preventDefault(); submit(event.currentTarget); }}>
                {standalone && !info?.signedIn && <p>{t("accountIntro")}</p>}
                {info && !info.signedIn && (
                    <div className="room-options">
                        {(["guest", "login", "register"] as const).filter(item => !standalone || item !== "guest").map(item => <button key={item} type="button" aria-pressed={mode === item} disabled={busy} onClick={() => change(item)}>{t(item === "guest" ? "roomGuest" : item === "login" ? "roomLogin" : "roomRegister")}</button>)}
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
                        <button className="setup-button" type="button" onClick={() => change("edit")}>{t("roomEdit")}</button>
                        <button type="button" className="setup-button" disabled={busy} onClick={() => void perform("logout")}>{t("roomExit")}</button>
                    </div>
                )}
                {(mode === "guest" || editing) && (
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
                {playing && !invite && (
                    <div className="room-field">{t("playerCount")}
                        <div className="room-options">{PLAYER_COUNTS.map(number => <button key={number} type="button" aria-pressed={number === count} onClick={() => setCount(number)}>{number}</button>)}</div>
                        <p>{t("roomRules")}</p>
                    </div>
                )}
                {!LOCAL_ACCOUNT && <p>{t("roomWifi")}</p>}
                {error && <strong role="alert">{t(error)}</strong>}
                {(playing || authentication || editing) && <button type="submit" className="setup-button primary" disabled={busy}>{t(label)}</button>}
                {authentication && info?.yandex && !invite && <button type="button" className="setup-button" disabled={busy} onClick={() => void perform("yandex")}>{t("roomYandex")}</button>}
                {info?.signedIn && mode !== "profile" && <button type="button" className="setup-button" disabled={busy} onClick={() => void perform("logout")}>{t("roomExit")}</button>}
            </form>
            {standalone && mode === "profile" && info?.owner && <AccountHistory owner={info.owner}/>}
        </>
    );
}
