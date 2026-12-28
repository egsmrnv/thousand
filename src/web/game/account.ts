import type { AccountInfo, AccountGame } from "../../multiplayer/profile.ts";
import type { SoloReplay } from "../../multiplayer/solo.ts";
import { LOCAL_ACCOUNT, LOCAL_DUELS } from "./duel.ts";

export const ACCOUNT_ENABLED = LOCAL_ACCOUNT && LOCAL_DUELS;

type AccountResponse = { error?: string; url?: string; id?: string; games?: AccountGame[]; ok?: boolean };

export function account(body: { kind: "info" }): Promise<AccountInfo>;
export function account(body: object, path?: string): Promise<AccountResponse>;
export async function account(body: object, path = "/api/account"): Promise<AccountResponse | AccountInfo> {
    const data = JSON.stringify(body);
    const response = await fetch(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: data, keepalive: path.endsWith("/solo") && data.length < 60000, signal: AbortSignal.timeout(15000) });
    if (!response.ok)
        throw new Error("Account unavailable.");
    return response.json();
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
