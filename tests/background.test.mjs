import assert from "node:assert/strict";
import { access } from "node:fs/promises";
import test from "node:test";
import sharp from "sharp";
import { BACKGROUNDS, MAX_IMAGE_BYTES, MAX_IMAGE_SIDE } from "../src/multiplayer/backgrounds.ts";
import { normalizeBackground } from "../src/server/background.ts";

test("catalog backgrounds have distinct ids and local files usable by the web client", async () => {
    const ids = new Set(["personal", "uploaded"]);
    for (const item of BACKGROUNDS) {
        assert.match(item.id, /^[a-z][a-z0-9-]{0,39}$/);
        assert(!ids.has(item.id));
        ids.add(item.id);
        assert.match(item.file, /^felt-[a-z0-9-]+\.(svg|png|jpe?g|webp)$/);
        assert(item.ru.trim() && item.en.trim());
        assert(item.width === 0 || (item.width >= 16 && item.width <= 400));
        assert(item.shade >= 0 && item.shade <= 90);
        await access(new URL("../src/web/assets/" + item.file, import.meta.url));
    }
});

test("room photos require canonical bounded JPEG data and are resized locally", async () => {
    async function encode(width) {
        const bytes = await sharp({ create: { width, height: 90, channels: 3, background: "#654321" } }).jpeg().toBuffer();
        return bytes.toString("base64");
    }
    const limit = await encode(MAX_IMAGE_SIDE);
    const jpeg = await normalizeBackground(limit);
    const image = await sharp(Buffer.from(jpeg, "base64")).metadata();
    assert.equal(image.format, "jpeg");
    assert.equal(image.width, 1280);
    assert.equal(image.height, 80);
    for (const data of [undefined, [], "https://example.org/", "/9j/", limit + "\n", await encode(MAX_IMAGE_SIDE + 1), limit.padEnd(MAX_IMAGE_BYTES * 4 / 3 + 4, "A")])
        assert.equal(await normalizeBackground(data), undefined);
});
