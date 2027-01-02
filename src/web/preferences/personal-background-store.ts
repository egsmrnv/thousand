import { BACKGROUNDS, MAX_IMAGE_BYTES, MAX_IMAGE_SIDE } from "../../multiplayer/backgrounds.ts";
import type { CatalogBackground } from "../../multiplayer/backgrounds.ts";

const DATABASE = "thousand.personal-backgrounds";
const STORE = "backgrounds";
const VERSION = 1;
const ACCESS_TIMEOUT = 5000;

export type PersonalBackground = {
    readonly version: typeof VERSION;
    readonly background: "personal" | CatalogBackground | "uploaded";
    readonly image?: Blob;
};

export function backgroundOwnerKey(owner: string | null): string {
    return owner === null ? "guest" : "account:" + owner;
}

function newer(value: unknown): boolean {
    return typeof value === "object" && value !== null && "version" in value && typeof value.version === "number" && value.version > VERSION;
}

export function decodePersonalBackground(value: unknown): PersonalBackground | undefined {
    if (value === undefined) return;
    if (newer(value)) throw new Error("newer");
    if (typeof value !== "object" || value === null || !("version" in value) || value.version !== VERSION || !("background" in value))
        throw new Error("corrupt");

    const selected = value.background;
    const background = selected === "personal" || selected === "uploaded" ? selected : BACKGROUNDS.find(item => item.id === selected)?.id;
    if (background === undefined)
        throw new Error("corrupt");
    const image = "image" in value ? value.image : undefined;
    if (image !== undefined && (!(image instanceof Blob) || image.type !== "image/jpeg" || image.size < 4 || image.size > MAX_IMAGE_BYTES))
        throw new Error("corrupt");
    if (background === "uploaded" && image === undefined)
        throw new Error("corrupt");

    return { version: VERSION, background, ...(image === undefined ? {} : { image }) };
}

function openDatabase(): Promise<IDBDatabase> {
    return new Promise((resolve, reject) => {
        const request = indexedDB.open(DATABASE, VERSION);
        let failed = false;
        function fail(error: unknown): void {
            clearTimeout(timer);
            failed = true;
            reject(error);
        }
        const timer = setTimeout(() => fail(new Error("timeout")), ACCESS_TIMEOUT);
        request.onupgradeneeded = () => {
            if (failed) return request.transaction?.abort();
            if (!request.result.objectStoreNames.contains(STORE))
                request.result.createObjectStore(STORE);
        };
        request.onblocked = () => fail(new Error("blocked"));
        request.onerror = () => fail(request.error);
        request.onsuccess = () => {
            clearTimeout(timer);
            if (failed) request.result.close();
            else {
                request.result.onversionchange = () => request.result.close();
                resolve(request.result);
            }
        };
    });
}

async function accessRecord(owner: string, change?: PersonalBackground | null): Promise<unknown> {
    const db = await openDatabase();
    try {
        return await new Promise((resolve, reject) => {
            const read = change === undefined;
            const transaction = db.transaction(STORE, read ? "readonly" : "readwrite");
            const store = transaction.objectStore(STORE);
            const request = store.get(owner);
            let failure: unknown;
            const timer = setTimeout(() => {
                failure = new Error("timeout");
                try { transaction.abort(); } catch { /* Already completed. / Уже завершена. */ }
            }, ACCESS_TIMEOUT);
            transaction.oncomplete = () => { clearTimeout(timer); resolve(request.result); };
            transaction.onabort = () => { clearTimeout(timer); reject(failure ?? transaction.error ?? new Error("aborted")); };
            request.onsuccess = () => {
                if (read) return;
                try {
                    // (!) Preserve records of a newer client, even during deletion and reset.
                    // (!) Сохраняем записи более нового клиента, в том числе при удалении и сбросе.
                    if (newer(request.result)) throw new Error("newer");
                    if (change === null) store.delete(owner);
                    else store.put(change, owner);
                } catch (error) {
                    failure = error;
                    transaction.abort();
                }
            };
        });
    } finally {
        db.close();
    }
}

// Serialize access per owner, including opens on separate connections.
// Последовательная работа с записью владельца, включая открытие разных соединений.
const pending = new Map<string, Promise<void>>();

function accessInOrder(owner: string, change?: PersonalBackground | null): Promise<unknown> {
    const result = (pending.get(owner) ?? Promise.resolve()).then(() => accessRecord(owner, change));
    const settled = result.then(() => {}, () => {});
    pending.set(owner, settled);
    void settled.then(() => {
        if (pending.get(owner) === settled) pending.delete(owner);
    });
    return result;
}

export async function readPersonalBackground(owner: string): Promise<PersonalBackground | undefined> {
    const record = decodePersonalBackground(await accessInOrder(owner));
    if (record?.image) {
        try {
            const header = new Uint8Array(await record.image.slice(0, 3).arrayBuffer());
            const end = new Uint8Array(await record.image.slice(-2).arrayBuffer());
            if (header[0] !== 255 || header[1] !== 216 || header[2] !== 255 || end[0] !== 255 || end[1] !== 217)
                throw new Error("format");
            const bitmap = await createImageBitmap(record.image);
            try {
                if (Math.max(bitmap.width, bitmap.height) > MAX_IMAGE_SIDE)
                    throw new Error("size");
            } finally {
                bitmap.close();
            }
        } catch {
            throw new Error("corrupt");
        }
    }
    return record;
}

export async function writePersonalBackground(owner: string, record: PersonalBackground | null): Promise<void> {
    if (record === null) {
        await accessInOrder(owner, null);
        return;
    }

    const validated = decodePersonalBackground(record);
    if (!validated) throw new Error("corrupt");
    await accessInOrder(owner, validated);
}
