import { useLayoutEffect, useRef, useState } from "react";
import type { CatalogBackground } from "../../multiplayer/backgrounds.ts";
import { readPersonalBackground, writePersonalBackground } from "./personal-background-store.ts";
import type { PersonalBackground } from "./personal-background-store.ts";
import { prepareBackground } from "./background-image.ts";

export type PersonalBackgroundSurface = { readonly background: CatalogBackground } | { readonly background: "uploaded"; readonly url: string };
type BackgroundStatus = "loading" | "ready" | "unavailable" | "corrupt" | "newer";
type BackgroundState = { readonly owner: string; readonly data?: PersonalBackground; readonly status: BackgroundStatus };

export type PersonalBackgroundPreferences = {
    readonly backgroundOwner?: string;
    readonly backgroundStatus: BackgroundStatus;
    readonly personalBackground?: PersonalBackgroundSurface;
    readonly personalPhoto?: { readonly image: Blob; readonly url: string };
    readonly setPersonalBackground: (background: PersonalBackground["background"]) => void;
    readonly uploadPersonalPhoto: (file: File) => Promise<boolean>;
    readonly deletePersonalPhoto: () => void;
    readonly clearPersonalBackground: () => void;
};

function failureStatus(error: unknown): BackgroundStatus {
    return error instanceof Error && (error.message === "newer" || error.name === "VersionError") ? "newer" : error instanceof Error && error.message === "corrupt" ? "corrupt" : "unavailable";
}

export function usePersonalBackground(owner?: string, persistent = true): PersonalBackgroundPreferences {
    const [current, setCurrent] = useState<BackgroundState>();
    const currentRef = useRef<BackgroundState | undefined>(undefined);
    const activeOwner = useRef<string | undefined>(undefined);
    const operation = useRef(0);
    // Only pending or failed writes retain their Blob across account changes.
    // Между аккаунтами держим в памяти только незавершённое или несохранённое оформление.
    const drafts = useRef(new Map<string, BackgroundState>());

    function publish(state?: BackgroundState): void {
        currentRef.current = state;
        setCurrent(state);
    }

    useLayoutEffect(() => {
        activeOwner.current = owner;
        const token = ++operation.current;
        if (owner === undefined) {
            publish(undefined);
        } else {
            const draft = drafts.current.get(owner);
            if (draft) publish(draft);
            else if (!persistent) publish({ owner, status: "unavailable" });
            else {
                publish({ owner, status: "loading" });
                void readPersonalBackground(owner).then(data => {
                    if (operation.current === token && activeOwner.current === owner)
                        publish({ owner, data, status: "ready" });
                }).catch(error => {
                    if (operation.current === token && activeOwner.current === owner)
                        publish({ owner, status: failureStatus(error) });
                });
            }
        }
        return () => {
            activeOwner.current = undefined;
            operation.current++;
        };
    }, [owner, persistent]);

    function update(data?: PersonalBackground): void {
        if (owner === undefined || activeOwner.current !== owner) return;
        operation.current++;
        const status = currentRef.current?.status;
        const draft: BackgroundState = { owner, data, status: !persistent ? "unavailable" : status === "loading" ? "ready" : status ?? "ready" };
        drafts.current.set(owner, draft);
        publish(draft);
        if (!persistent) return;

        void writePersonalBackground(owner, data ?? null).then(() => {
            if (drafts.current.get(owner) !== draft) return;
            drafts.current.delete(owner);
            if (activeOwner.current === owner && currentRef.current === draft)
                publish({ ...draft, status: "ready" });
        }).catch(error => {
            if (drafts.current.get(owner) !== draft) return;
            const failed = { ...draft, status: failureStatus(error) };
            drafts.current.set(owner, failed);
            if (activeOwner.current === owner && currentRef.current === draft)
                publish(failed);
        });
    }

    function choose(background: PersonalBackground["background"]): void {
        if (currentRef.current?.status === "loading") return;
        const image = currentRef.current?.data?.image;
        if (background === "uploaded" && !image) return;
        update(background === "personal" && !image ? undefined : { version: 1, background, image });
    }

    async function upload(file: File): Promise<boolean> {
        if (owner === undefined || activeOwner.current !== owner || currentRef.current?.status === "loading") return false;
        const token = ++operation.current;
        try {
            const image = await prepareBackground(file);
            if (operation.current !== token || activeOwner.current !== owner) return false;
            update({ version: 1, background: "uploaded", image });
            return true;
        } catch (error) {
            if (operation.current !== token || activeOwner.current !== owner) return false;
            throw error;
        }
    }

    function removePhoto(): void {
        const background = currentRef.current?.data?.background;
        update(background && background !== "uploaded" && background !== "personal" ? { version: 1, background } : undefined);
    }

    // Never render stale data from a previous owner, even before the effects run.
    // До выполнения эффектов также исключаем отображение данных прежнего владельца.
    const visible = current?.owner === owner ? current : undefined;
    const image = visible?.data?.image;
    const [photo, setPhoto] = useState<{ readonly owner?: string; readonly image: Blob; readonly url: string }>();
    useLayoutEffect(() => {
        if (!image) {
            setPhoto(undefined);
            return;
        }

        const url = URL.createObjectURL(image);
        setPhoto({ owner, image, url });
        return () => URL.revokeObjectURL(url);
    }, [owner, image]);

    const personalPhoto = photo?.owner === owner && photo?.image === image ? photo : undefined;
    const selected = visible?.data?.background;
    const personalBackground = selected === "uploaded" ? (personalPhoto && { background: "uploaded" as const, url: personalPhoto.url }) : selected && selected !== "personal" ? { background: selected } : undefined;

    return {
        backgroundOwner: owner,
        backgroundStatus: visible?.status ?? "loading",
        personalBackground,
        personalPhoto,
        setPersonalBackground: choose,
        uploadPersonalPhoto: upload,
        deletePersonalPhoto: removePhoto,
        clearPersonalBackground: () => update()
    };
}
