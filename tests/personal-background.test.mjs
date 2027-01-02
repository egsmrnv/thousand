import assert from "node:assert/strict";
import test from "node:test";

import { backgroundOwnerKey, decodePersonalBackground, readPersonalBackground, writePersonalBackground } from "../src/web/preferences/personal-background-store.ts";
import { MAX_IMAGE_BYTES } from "../src/multiplayer/backgrounds.ts";

const photo = new Blob([Uint8Array.of(255, 216, 255, 217)], { type: "image/jpeg" });

test("The personal background key isolates guest and opaque account owners", () => {
    const guest = backgroundOwnerKey(null);
    const first = backgroundOwnerKey("owner-a");
    const second = backgroundOwnerKey("owner-b");
    assert.equal(new Set([guest, first, second, backgroundOwnerKey(guest)]).size, 4);
});

test("Versioned personal backgrounds preserve an optional processed Blob alongside the selected pattern", () => {
    for (const background of ["personal", "jade", "uploaded"]) {
        const data = { version: 1, background, image: photo };
        assert.deepEqual(decodePersonalBackground({ ...data, originalFile: "private.png", exif: "metadata" }), data);
    }
    assert.deepEqual(decodePersonalBackground({ version: 1, background: "personal" }), { version: 1, background: "personal" });
    assert.equal(decodePersonalBackground(undefined), undefined);
});

test("Invalid personal background records are rejected and a newer version is distinguished", () => {
    for (const value of [null, {}, { version: 0, background: "personal" }, { version: 1, background: "unknown" }, { version: 1, background: "uploaded" }, { version: 1, background: "jade", image: "base64" }, { version: 1, background: "uploaded", image: new Blob(["png"], { type: "image/png" }) }, { version: 1, background: "uploaded", image: new Blob([new Uint8Array(MAX_IMAGE_BYTES + 1)], { type: "image/jpeg" }) }])
        assert.throws(() => decodePersonalBackground(value), { message: "corrupt" });
    assert.throws(() => decodePersonalBackground({ version: 2, background: "future" }), { message: "newer" });
});

test("Unavailable browser storage reports read and write failure", async () => {
    await assert.rejects(readPersonalBackground(backgroundOwnerKey(null)));
    await assert.rejects(writePersonalBackground(backgroundOwnerKey(null), { version: 1, background: "jade" }));
    await assert.rejects(writePersonalBackground(backgroundOwnerKey(null), null));
});
