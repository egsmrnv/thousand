import type { AccountInfo, AccountGame } from "../../multiplayer/profile.ts";
import type { SoloReplay } from "../../multiplayer/solo.ts";
import { LOCAL_DUELS } from "./duel.ts";

export const ACCOUNT_ENABLED = LOCAL_DUELS;

type AccountResponse = { error?: string; url?: string; id?: string; games?: AccountGame[]; ok?: boolean };

type AccountChange = { readonly id: string; readonly changing: boolean };
const OAUTH_PENDING = "thousand.account.oauth";
const accountListeners = new Set<(change: AccountChange) => void>();
let accountChannel: BroadcastChannel | undefined;

function dispatchAccountChange(change: AccountChange): void {
    for (const listener of accountListeners) listener(change);
}

export function subscribeAccountChanges(listener: (change: AccountChange) => void): () => void {
    accountListeners.add(listener);
    if (!accountChannel) {
        try {
            accountChannel = new BroadcastChannel("thousand.account");
            accountChannel.onmessage = ({ data }) => {
                if (typeof data === "object" && data !== null && typeof data.id === "string" && typeof data.changing === "boolean")
                    dispatchAccountChange({ id: data.id, changing: data.changing });
            };
        } catch {
            // Other tabs still verify the session when they regain focus.
            // Остальные вкладки перепроверяют сессию при возврате фокуса.
        }
    }
    return () => {
        accountListeners.delete(listener);
        if (!accountListeners.size) {
            accountChannel?.close();
            accountChannel = undefined;
        }
    };
}

function announceAccountChange(change: AccountChange): void {
    dispatchAccountChange(change);
    try {
        accountChannel?.postMessage(change);
    } catch {
        // A local notification and focus checks remain available.
        // Сохраняются локальное уведомление и проверка при фокусе.
    }
}

export function hasAccountChangeChannel(): boolean {
    return accountChannel !== undefined;
}

export function completeExternalAccountChange(): void {
    try {
        const id = sessionStorage.getItem(OAUTH_PENDING);
        if (!id) return;
        sessionStorage.removeItem(OAUTH_PENDING);
        announceAccountChange({ id, changing: false });
    } catch {
        // Focus checks also cover external authentication.
        // Проверка при фокусе применяется и к внешней авторизации.
    }
}

export function account(body: { kind: "info" }): Promise<AccountInfo>;
export function account(body: object, path?: string): Promise<AccountResponse>;
export async function account(body: object, path = "/api/account"): Promise<AccountResponse | AccountInfo> {
    const changing = path === "/api/account" && "kind" in body && (body.kind === "login" || body.kind === "register" || body.kind === "logout");
    const id = changing ? crypto.randomUUID() : undefined;
    if (id) announceAccountChange({ id, changing: true });
    try {
        const data = JSON.stringify(body);
        const response = await fetch(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: data, keepalive: path.endsWith("/solo") && data.length < 60000, signal: AbortSignal.timeout(15000) });
        if (!response.ok)
            throw new Error("Account unavailable.");
        const result = await response.json() as AccountResponse | AccountInfo;
        if (path === "/api/account" && "kind" in body && body.kind === "yandex" && "url" in result && result.url) {
            try {
                const pending = crypto.randomUUID();
                sessionStorage.setItem(OAUTH_PENDING, pending);
                announceAccountChange({ id: pending, changing: true });
            } catch {
                // The original redirect still works.
                // Сам переход в систему входа продолжает работать.
            }
        }
        return result;
    } finally {
        if (id) announceAccountChange({ id, changing: false });
    }
}

// Keep unconfirmed games in this tab only. Never transfer one player's replay to another.
// До подтверждения держим партию только во вкладке. Не передаём её другому профилю.
const pending = new Map<string, { owner: string; replay: SoloReplay; saving?: Promise<boolean> }>();

export async function syncResults(owner?: string, replay?: SoloReplay): Promise<boolean> {
    if (owner && replay && !pending.has(replay.id))
        pending.set(replay.id, { owner, replay });

    for (const [id, item] of pending) {
        if (item.owner !== owner) continue;
        item.saving ??= account({ owner, replay: item.replay }, "/api/account/solo").then(result => result.ok === true).catch(() => false);
        if (!await item.saving) {
            item.saving = undefined;
            return false;
        }
        pending.delete(id);
    }
    return pending.size === 0;
}
