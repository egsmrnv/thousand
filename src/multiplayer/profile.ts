import type { ArchiveEntry } from "../web/game/archive.ts";

export type AccountGame = ArchiveEntry & { readonly mode: "solo" | "room" };

export const AVATARS = ["♠", "♥", "♦", "♣", "★", "☀", "☾", "⚓", "✿", "♞"] as const;

export type PublicProfile = {
    readonly nickname: string;
    readonly avatar: string;
    readonly photo?: string;
};

export type AccountInfo = {
    readonly owner?: string;
    readonly profile?: PublicProfile;
    readonly signedIn: boolean;
    readonly activeRoom?: { readonly ticket: string; readonly connected: boolean };
    readonly photo?: string;
    readonly yandex: boolean;
    readonly registrationPaused: boolean;
    readonly localMail: boolean;
};

export function nicknameKey(name: string): string {
    return name.trim().normalize("NFKC").toLowerCase();
}

export function validNickname(value: unknown): value is string {
    return typeof value === "string" && /^[a-zA-Zа-яА-ЯёЁ0-9][a-zA-Zа-яА-ЯёЁ0-9_-]{1,15}$/u.test(value);
}

export function validAvatar(value: unknown): value is string {
    return AVATARS.some(symbol => symbol === value);
}
