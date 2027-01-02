import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

const database = "thousand.personal-backgrounds";
const store = "backgrounds";
const guestKey = "guest";

async function records(page, operation = "read", value) {
    return page.evaluate(({ database, store, operation, value, guestKey }) => new Promise((resolve, reject) => {
        const request = indexedDB.open(database, 1);
        request.onerror = () => reject(request.error);
        request.onsuccess = () => {
            const db = request.result;
            const writing = operation !== "read";
            const transaction = db.transaction(store, writing ? "readwrite" : "readonly");
            const backgrounds = transaction.objectStore(store);
            const corrupted = { version: 1, background: "uploaded", image: new Blob([Uint8Array.of(255, 216, 255, 0, 255, 217)], { type: "image/jpeg" }) };
            const result = writing ? backgrounds.put(operation === "corrupt" ? corrupted : value, guestKey) : backgrounds.getAll();
            transaction.oncomplete = async () => {
                db.close();
                if (writing) return resolve(null);
                try {
                    resolve(await Promise.all(result.result.map(async record => ({
                        version: record.version, background: record.background, type: record.image?.type,
                        bytes: record.image instanceof Blob ? Array.from(new Uint8Array(await record.image.arrayBuffer())) : undefined
                    }))));
                } catch (error) { reject(error); }
            };
            transaction.onabort = () => { db.close(); reject(transaction.error); };
        };
    }), { database, store, operation, value, guestKey });
}

async function photo(page, color) {
    const encoded = await page.evaluate(color => {
        const canvas = document.createElement("canvas");
        canvas.width = 64;
        canvas.height = 64;
        const context = canvas.getContext("2d");
        context.fillStyle = color;
        context.fillRect(0, 0, 64, 64);
        return canvas.toDataURL("image/png").split(",")[1];
    }, color);
    return { name: "personal.png", mimeType: "image/png", buffer: Buffer.from(encoded, "base64") };
}

async function open(page) {
    await page.locator(".settings-trigger").first().click();
    const personal = page.locator(".personal-background");
    await personal.locator("summary").click();
    await personal.locator('[data-background-status]:not([data-background-status="loading"])').waitFor();
    return personal;
}

async function waitForRecord(page, predicate) {
    for (let attempt = 0; attempt < 40; attempt++) {
        const data = await records(page);
        if (predicate(data)) return data;
        await page.waitForTimeout(50);
    }
    assert.fail("Personal background transaction did not reach the expected state");
}


async function holdNextDecode(page) {
    await page.evaluate(() => {
        const original = window.createImageBitmap.bind(window);
        window.createImageBitmap = async (...args) => {
            window.createImageBitmap = original;
            const bitmap = await original(...args);
            return new Promise(resolve => { window.releaseTestBitmap = () => { delete window.releaseTestBitmap; resolve(bitmap); }; });
        };
    });
}

async function waitForBlockedDecode(page) {
    await page.waitForFunction(() => typeof window.releaseTestBitmap === "function");
}

async function releaseDecode(page) {
    await page.evaluate(() => window.releaseTestBitmap());
}

export async function checkPersonalBackgrounds({ browser, chromium, base }) {
    const context = await browser.newContext({ viewport: { width: 900, height: 780 }, reducedMotion: "reduce" });
    try {
        let page = await context.newPage();
        await page.goto(base);
        await page.getByRole("button", { name: "New game", exact: true }).waitFor();
        const menu = page.locator(".main-menu");
        assert.match(await menu.evaluate(element => getComputedStyle(element).backgroundImage), /radial-gradient/);
        let personal = await open(page);
        const red = await photo(page, "#a30000");
        const blue = await photo(page, "#0000a3");
        await personal.locator('input[type="file"]').setInputFiles(red);
        await personal.locator('input[value="uploaded"]:checked').waitFor();
        await page.locator('.main-menu[data-surface="uploaded"]').waitFor();
        assert.match(await menu.evaluate(element => element.style.backgroundImage), /blob:/);
        const first = (await waitForRecord(page, value => value[0]?.background === "uploaded"))[0];
        assert.equal(first.type, "image/jpeg");
        assert(first.bytes.length > 10);
        assert.equal(await page.evaluate(() => JSON.stringify(localStorage).includes("data:image")), false);
        const surface = await menu.evaluate(element => element.style.backgroundImage);
        const tint = () => menu.evaluate(element => {
            const canvas = document.createElement("canvas");
            canvas.width = canvas.height = 1;
            const context = canvas.getContext("2d");
            context.fillStyle = getComputedStyle(element, "::after").backgroundColor;
            context.fillRect(0, 0, 1, 1);
            return Array.from(context.getImageData(0, 0, 1, 1).data);
        });
        assert((await tint()).slice(0, 3).every(value => value > 180));
        const theme = page.getByRole("group", { name: "Table theme", exact: true });
        await theme.getByRole("radio", { name: "Night", exact: true }).check();
        assert((await tint()).slice(0, 3).every(value => value < 40));
        assert.equal(await menu.evaluate(element => element.style.backgroundImage), surface);
        await theme.getByRole("radio", { name: "Day", exact: true }).check();
        assert((await tint()).slice(0, 3).every(value => value > 180));
        await page.locator(".modal-close").click();
        await page.getByRole("button", { name: "New game", exact: true }).click();
        await page.locator(".screen-frame-footer").getByRole("button", { name: "Next", exact: true }).click();
        await page.locator(".screen-frame-footer").getByRole("button", { name: "Random", exact: true }).click();
        await page.locator(".screen-frame-footer").getByRole("button", { name: "Create game", exact: true }).click();
        const table = page.locator('.play-screen[data-surface="uploaded"]');
        await table.waitFor();
        assert.equal(await table.evaluate(element => element.style.backgroundImage), surface);
        page.once("dialog", dialog => dialog.accept());
        await page.locator(".exit-trigger").click();
        await menu.waitFor();
        assert.equal(await menu.evaluate(element => element.style.backgroundImage), surface);
        await page.reload();
        personal = await open(page);
        await personal.locator('input[value="uploaded"]:checked').waitFor();
        await page.locator('.main-menu[data-surface="uploaded"]').waitFor();
        assert((await personal.getByRole("img", { name: "Photo" }).getAttribute("style")).includes("blob:"));

        await page.close();
        page = await context.newPage();
        await page.goto(base);
        personal = await open(page);
        await personal.locator('input[value="uploaded"]:checked').waitFor();
        await personal.locator('input[value="jade"]').locator("..").click();
        await waitForRecord(page, value => value[0]?.background === "jade" && value[0]?.bytes.length > 10);
        await page.locator('.main-menu[data-surface="jade"]').waitFor();
        await page.reload();
        personal = await open(page);
        await personal.locator('input[value="jade"]:checked').waitFor();
        assert.deepEqual(await previewBytes(personal), first.bytes);
        await personal.locator('input[value="uploaded"]').locator("..").click();
        await personal.locator('input[type="file"]').setInputFiles(blue);
        const second = (await waitForRecord(page, value => value[0]?.background === "uploaded" && value[0]?.bytes.join() !== first.bytes.join()))[0];
        assert.equal(second.type, "image/jpeg");
        assert.equal((await records(page)).length, 1);

        // A slow older decode must not replace an already selected newer image.
        await holdNextDecode(page);
        await personal.locator('input[type="file"]').setInputFiles(red);
        await waitForBlockedDecode(page);
        await personal.locator('input[type="file"]').setInputFiles(await photo(page, "green"));
        const latest = (await waitForRecord(page, value => value[0]?.bytes && value[0].bytes.join() !== second.bytes.join()))[0];
        await releaseDecode(page);
        await page.waitForTimeout(150);
        assert.deepEqual((await records(page))[0].bytes, latest.bytes);

        // Deleting while a replacement is being decoded also invalidates the older operation.
        await holdNextDecode(page);
        await personal.locator('input[type="file"]').setInputFiles(red);
        await waitForBlockedDecode(page);
        await personal.getByRole("button", { name: "Delete photo" }).click();
        await releaseDecode(page);
        await page.waitForTimeout(150);
        assert.equal((await records(page))[0]?.bytes, undefined);
        await personal.locator('input[value="personal"]:checked').waitFor();
        await waitForRecord(page, value => value.length === 0 || value[0]?.bytes === undefined);
        await personal.locator('input[type="file"]').setInputFiles(red);
        await waitForRecord(page, value => value[0]?.background === "uploaded");
        await page.locator(".preferences-reset button").first().click();
        await waitForRecord(page, value => value.length === 0);
        await personal.locator('input[type="file"]').setInputFiles(blue);
        await waitForRecord(page, value => value[0]?.background === "uploaded");
        await page.locator(".preferences-reset button").last().click();
        await waitForRecord(page, value => value.length === 0);

        await records(page, "write", { version: 1, background: "uploaded", image: "broken" });
        await page.reload();
        personal = await open(page);
        await personal.getByRole("alert").waitFor();
        await personal.locator('input[value="personal"]:checked').waitFor();
        await personal.locator('input[type="file"]').setInputFiles(red);
        await waitForRecord(page, value => value[0]?.background === "uploaded" && value[0]?.bytes);
        await records(page, "corrupt");
        await page.reload();
        personal = await open(page);
        await personal.getByRole("alert").waitFor();
        await personal.locator('input[value="personal"]:checked').waitFor();
        await records(page, "write", { version: 2, background: "future" });
        await page.reload();
        personal = await open(page);
        await personal.getByRole("alert").waitFor();
        await personal.locator('input[value="jade"]').locator("..").click();
        await personal.locator('input[value="jade"]:checked').waitFor();
        assert.equal((await records(page))[0].version, 2);
        await page.locator(".preferences-reset button").last().click();
        await page.waitForTimeout(100);
        assert.equal((await records(page))[0].version, 2);

        await records(page, "write", { version: 1, background: "personal" });
        await page.reload();
        personal = await open(page);
        await personal.locator('input[type="file"]').setInputFiles(blue);
        const saved = (await waitForRecord(page, value => value[0]?.background === "uploaded"))[0];
        await page.evaluate(() => {
            IDBObjectStore.prototype.put = () => { throw new DOMException("Quota full", "QuotaExceededError"); };
        });
        await personal.locator('input[type="file"]').setInputFiles(red);
        await personal.getByRole("alert").waitFor();
        assert.notDeepEqual(await previewBytes(personal), saved.bytes);
        assert.deepEqual((await records(page))[0], saved);
        await page.locator(".modal-close").click();
        personal = await open(page);
        await personal.locator('input[value="uploaded"]:checked').waitFor();

        await page.reload();
        personal = await open(page);
        await personal.locator('input[type="file"]').setInputFiles(red);
        await waitForRecord(page, value => value[0]?.background === "uploaded");
        await page.addInitScript(() => {
            const original = window.createImageBitmap.bind(window);
            window.createImageBitmap = async (...args) => {
                window.createImageBitmap = original;
                const bitmap = await original(...args);
                return new Promise(resolve => { window.releaseTestBitmap = () => { delete window.releaseTestBitmap; resolve(bitmap); }; });
            };
        });
        await page.reload();
        await waitForBlockedDecode(page);
        await page.locator(".settings-trigger").first().click();
        personal = page.locator(".personal-background");
        await personal.locator("summary").click();
        await personal.locator('[data-background-status="loading"]').waitFor();
        await page.locator(".preferences-reset button").last().click();
        await releaseDecode(page);
        await personal.locator('input[value="personal"]:checked').waitFor();
        await waitForRecord(page, value => value.length === 0);
        assert.equal(await personal.getByRole("img").count(), 0);
    } finally {
        await context.close();
    }
    const blocked = await browser.newContext({ reducedMotion: "reduce" });
    try {
        await blocked.addInitScript(() => Object.defineProperty(window, "indexedDB", { get() { throw new DOMException("Denied", "SecurityError"); } }));
        const page = await blocked.newPage();
        await page.goto(base);
        const personal = await open(page);
        await personal.getByRole("alert").waitFor();
        await personal.locator('input[type="file"]').setInputFiles(await photo(page, "teal"));
        await personal.locator('input[value="uploaded"]:checked').waitFor();
        await personal.getByRole("alert").waitFor();
    } finally {
        await blocked.close();
    }
    const profile = await mkdtemp(join(tmpdir(), "thousand-background-browser-"));
    let persistent;
    try {
        persistent = await chromium.launchPersistentContext(profile, { reducedMotion: "reduce" });
        let page = persistent.pages()[0] ?? await persistent.newPage();
        await page.goto(base);
        let personal = await open(page);
        await personal.locator('input[type="file"]').setInputFiles(await photo(page, "purple"));
        await waitForRecord(page, value => value[0]?.background === "uploaded");
        await persistent.close();
        persistent = undefined;
        persistent = await chromium.launchPersistentContext(profile, { reducedMotion: "reduce" });
        page = persistent.pages()[0] ?? await persistent.newPage();
        await page.goto(base);
        personal = await open(page);
        await personal.locator('input[value="uploaded"]:checked').waitFor();
        assert((await personal.getByRole("img", { name: "Photo" }).getAttribute("style")).includes("blob:"));
    } finally {
        await persistent?.close();
        await rm(profile, { recursive: true, force: true });
    }
    console.log("Personal backgrounds: reload, browser restart, patterns, replacement/delete races, reset during read, corrupt/future records, quota and unavailable IndexedDB OK");
}

async function previewBytes(personal) {
    return personal.getByRole("img", { name: "Photo" }).evaluate(async image => {
        const url = image.style.backgroundImage.match(/blob:[^"')]+/)?.[0];
        if (!url) throw new Error("Missing object URL");
        return Array.from(new Uint8Array(await (await fetch(url)).arrayBuffer()));
    });
}

async function closePreferences(page) {
    await page.locator("#user-preferences[open] .modal-close").click();
}

async function logout(page) {
    await page.locator(".room-identity button").last().click();
    await page.locator(".room-form [name=email]").waitFor();
}

async function login(page, player) {
    await page.locator(".room-form [name=email]").fill(player.email);
    await page.locator(".room-form [name=password]").fill(player.password);
    await page.locator(".room-form button[type=submit]").click();
    await page.locator(".room-identity").waitFor();
}

export async function checkAccountBackgrounds({ browser, base, registerPlayer }) {
    const context = await browser.newContext({ viewport: { width: 1000, height: 800 }, reducedMotion: "reduce" });
    try {
        const page = await context.newPage();
        await page.goto(base);
        let personal = await open(page);
        const red = await photo(page, "red");
        const blue = await photo(page, "blue");
        const green = await photo(page, "green");
        await personal.locator('input[type="file"]').setInputFiles(red);
        const guest = (await waitForRecord(page, value => value[0]?.background === "uploaded"))[0].bytes;
        await closePreferences(page);
        await page.locator(".menu-account").click();

        const first = await registerPlayer(page);
        personal = await open(page);
        await personal.locator('input[value="personal"]:checked').waitFor();
        assert.equal(await personal.getByRole("img").count(), 0);
        await personal.locator('input[type="file"]').setInputFiles(blue);
        await personal.locator('input[value="uploaded"]:checked').waitFor();
        const firstImage = await previewBytes(personal);
        assert.notDeepEqual(firstImage, guest);
        await waitForRecord(page, value => value.length === 2);
        await closePreferences(page);

        // Keep another page open on account A, and delay its account-info replies.
        // The other page must drop A's picture before the logout response or any new owner arrives.
        const observer = await context.newPage();
        await observer.goto(base);
        const observed = await open(observer);
        await observed.locator('input[value="uploaded"]:checked').waitFor();
        assert.deepEqual(await previewBytes(observed), firstImage);
        await holdNextDecode(observer);
        await observed.locator('input[type="file"]').setInputFiles(green);
        await waitForBlockedDecode(observer);
        let release;
        const delayed = new Promise(resolve => { release = resolve; });
        await observer.route("**/api/account", async route => {
            if (route.request().postDataJSON().kind !== "info")
                return route.continue();
            const response = await route.fetch();
            await delayed;
            await route.fulfill({ response });
        });
        try {
            await observer.evaluate(() => window.dispatchEvent(new Event("focus")));
            await logout(page);
            await observed.locator('[data-background-status="loading"]').waitFor();
            assert.equal(await observed.getByRole("img").count(), 0);
        } finally {
            release();
        }
        await observed.locator('input[value="uploaded"]:checked').waitFor();
        await releaseDecode(observer);
        await observer.waitForTimeout(150);
        assert.deepEqual(await previewBytes(observed), guest);
        await observer.close();

        personal = await open(page);
        await personal.locator('input[value="uploaded"]:checked').waitFor();
        assert.deepEqual(await previewBytes(personal), guest);
        await closePreferences(page);
        const second = await registerPlayer(page);
        personal = await open(page);
        await personal.locator('input[value="personal"]:checked').waitFor();
        assert.equal(await personal.getByRole("img").count(), 0);
        await personal.locator('input[type="file"]').setInputFiles(green);
        await personal.locator('input[value="uploaded"]:checked').waitFor();
        const secondImage = await previewBytes(personal);
        assert.notDeepEqual(secondImage, guest);
        assert.notDeepEqual(secondImage, firstImage);
        await waitForRecord(page, value => value.length === 3);
        await closePreferences(page);

        await logout(page);
        await login(page, first);
        personal = await open(page);
        await personal.locator('input[value="uploaded"]:checked').waitFor();
        assert.deepEqual(await previewBytes(personal), firstImage);
        await page.locator(".preferences-reset button").last().click();
        await waitForRecord(page, value => value.length === 2);
        await closePreferences(page);

        await logout(page);
        await login(page, second);
        personal = await open(page);
        await personal.locator('input[value="uploaded"]:checked').waitFor();
        assert.deepEqual(await previewBytes(personal), secondImage);
        await closePreferences(page);
        await logout(page);
        personal = await open(page);
        await personal.locator('input[value="uploaded"]:checked').waitFor();
        assert.deepEqual(await previewBytes(personal), guest);
        assert.equal(await page.evaluate(() => JSON.stringify(localStorage).includes("data:image")), false);
    } finally {
        await context.close();
    }
    console.log("Personal backgrounds: two accounts, guest, re-login, separate-tab logout during delayed profile/image decode and scoped reset OK");
}
