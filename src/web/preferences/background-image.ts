import type { CSSProperties } from "react";
import { BACKGROUNDS, MAX_IMAGE_BYTES, MAX_IMAGE_SIDE } from "../../multiplayer/backgrounds.ts";
import type { BackgroundPreview, RoomAppearance } from "../../multiplayer/protocol.ts";

const assets = import.meta.glob<string>("../assets/felt-*.{svg,webp,jpg,jpeg,png}", { eager: true, query: "?url", import: "default" });

export function backgroundURL(file: string): string | undefined {
    return assets["../assets/" + file];
}

export function imageStyle(url: string, color: string, width: number, shade: number): CSSProperties {
    const mask = `rgba(0, 0, 0, ${shade / 100})`;
    const image = "url(" + JSON.stringify(url) + ")";
    return {
        backgroundColor: color,
        backgroundImage: shade ? `linear-gradient(${mask}, ${mask}), ${image}` : image,
        backgroundPosition: "center",
        backgroundRepeat: width ? "repeat" : "no-repeat",
        backgroundSize: width ? width + "px auto" : "cover"
    };
}

export function surfaceStyle(selection?: BackgroundPreview | RoomAppearance): CSSProperties | undefined {
    if (!selection || selection.background === "personal") return;
    if (selection.background === "uploaded")
        return selection.jpeg ? imageStyle("data:image/jpeg;base64," + selection.jpeg, "#122521", 0, 48) : undefined;

    const entry = BACKGROUNDS.find(item => item.id === selection.background);
    const url = entry && backgroundURL(entry.file);
    if (entry && url)
        return imageStyle(url, entry.color, entry.width, entry.shade);
}

// Decode only raster formats, then flatten transparency and strip metadata before any transfer.
// В игре принимаем только растровые файлы. До отправки убираем прозрачность и метаданные.
export async function prepareBackground(file: File): Promise<string> {
    if (file.size > 8 * 1024 * 1024)
        throw new Error("size");
    const bytes = new Uint8Array(await file.slice(0, 12).arrayBuffer());
    const header = String.fromCharCode(...bytes);
    if (!header.startsWith("\xff\xd8\xff") && !header.startsWith("\x89PNG\r\n\x1a\n") && !(header.startsWith("RIFF") && header.endsWith("WEBP")))
        throw new Error("format");

    const bitmap = await createImageBitmap(file);
    try {
        if (bitmap.width * bitmap.height > 32_000_000)
            throw new Error("size");
        const canvas = document.createElement("canvas");
        const context = canvas.getContext("2d");
        if (!context) throw new Error("canvas");
        for (const size of [MAX_IMAGE_SIDE, 1080, 768, 512]) {
            const scale = Math.min(1, size / Math.max(bitmap.width, bitmap.height));
            canvas.width = Math.max(1, Math.round(bitmap.width * scale));
            canvas.height = Math.max(1, Math.round(bitmap.height * scale));
            context.fillStyle = "#122521";
            context.fillRect(0, 0, canvas.width, canvas.height);
            context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
            const jpeg = canvas.toDataURL("image/jpeg", .8).split(",")[1];
            if (jpeg && jpeg.length <= MAX_IMAGE_BYTES * 4 / 3)
                return jpeg;
        }
        throw new Error("size");
    } finally {
        bitmap.close();
    }
}
