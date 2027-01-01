import sharp from "sharp";
import { MAX_IMAGE_BYTES, MAX_IMAGE_SIDE } from "../multiplayer/backgrounds.ts";

// Never relay original files, metadata or browser-supplied URLs.
// На стол отправляем только заново закодированные пиксели, без метаданных и ссылок.
export async function normalizeBackground(value: unknown): Promise<string | undefined> {
    if (typeof value !== "string" || value.length > MAX_IMAGE_BYTES * 4 / 3 || !value.startsWith("/9j/"))
        return;
    const bytes = Buffer.from(value, "base64");
    if (bytes.toString("base64") !== value)
        return;

    try {
        const image = sharp(bytes, { limitInputPixels: MAX_IMAGE_SIDE ** 2, failOn: "warning" });
        const { format, width, height } = await image.metadata();
        if (format !== "jpeg" || width > MAX_IMAGE_SIDE || height > MAX_IMAGE_SIDE)
            return;

        const result = await image.autoOrient().resize(1280, 1280, { fit: "inside", withoutEnlargement: true }).jpeg({ quality: 80 }).toBuffer();
        if (result.length <= MAX_IMAGE_BYTES)
            return result.toString("base64");
    } catch {
        return;
    }
}
