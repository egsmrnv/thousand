import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";
import { SOUND_GROUPS } from "../src/web/audio/game-sounds.ts";

const path = process.env.THOUSAND_PLAYWRIGHT;
const { chromium } = await import(path ? pathToFileURL(path).href : "playwright");
const base = process.env.THOUSAND_BROWSER_URL ?? "http://localhost:4173/";
const cycles = Number(process.argv[2] ?? 12);
assert(Number.isSafeInteger(cycles) && cycles >= 4, "Expected at least four cycles.");
const browser = await chromium.launch();

try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, reducedMotion: "no-preference" });
    const cdp = await page.context().newCDPSession(page);
    const errors = [];
    const files = [];
    page.setDefaultTimeout(10000);
    page.on("pageerror", error => errors.push(error.message));
    page.on("dialog", dialog => dialog.accept());
    page.on("request", request => {
        if (request.url().endsWith(".wav"))
            files.push(new URL(request.url()).pathname.split("/").pop());
    });
    await page.addInitScript(() => {
        localStorage.setItem("thousand.preferences", JSON.stringify({ version: 2, preferences: { general: { language: "en" }, gameplay: { botSpeed: "fast", defaultPlayerCount: 3 } } }));
        let seed;
        window.resetDeal = () => { seed = 832304; };
        window.resetDeal();
        const next = () => seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        Math.random = () => next() / 2 ** 32;
        Object.defineProperty(Crypto.prototype, "getRandomValues", { value(array) {
            for (let i = 0; i < array.length; i++) array[i] = next();
            return array;
        } });

        // Keep weak references so the probe cannot keep the audio cache alive.
        // Слабые ссылки позволяют проверить освобождение кэша после выключения звука.
        const stats = window.dealStats = { frames: [], writes: 0, flights: 0, sources: 0, buffers: [], bytes: 0, contexts: 0 };
        window.AudioContext = class extends AudioContext {
            constructor(...args) {
                super(...args);
                stats.contexts++;
                stats.context = new WeakRef(this);
            }
            async decodeAudioData(...args) {
                const buffer = await super.decodeAudioData(...args);
                stats.buffers.push(new WeakRef(buffer));
                stats.bytes += buffer.length * buffer.numberOfChannels * Float32Array.BYTES_PER_ELEMENT;
                return buffer;
            }
        };
        const start = AudioBufferSourceNode.prototype.start;
        AudioBufferSourceNode.prototype.start = function (...args) {
            stats.sources++;
            this.addEventListener("ended", () => stats.sources--, { once: true });
            return start.apply(this, args);
        };
        let last = 0;
        function frame(time) {
            if (document.querySelector(".deal-motion")) {
                if (last) stats.frames.push(time - last);
                last = time;
                requestAnimationFrame(frame);
            } else last = 0;
        }
        new MutationObserver(records => {
            for (const record of records) {
                if (record.type === "attributes" && record.target.closest(".deal-motion")) stats.writes++;
                for (const node of record.addedNodes) {
                    if (node.nodeType !== Node.ELEMENT_NODE || !node.matches(".deal-motion")) continue;
                    stats.flights += node.querySelectorAll(".deal-flight").length;
                    requestAnimationFrame(frame);
                }
            }
        }).observe(document, { subtree: true, childList: true, attributeFilter: ["hidden"] });
    });

    await page.goto(base);
    await page.locator(".main-menu").waitFor();
    assert.equal(await page.locator(".menu-account").count(), 0, "Test the production static build");
    const samples = [];
    // Alternate cancellation and completion. Use a real clock, collect only in the menu.
    // Чередуем отмену и полную раздачу. Часы реальные, сборка мусора только в меню.
    for (let cycle = 0; cycle < cycles; cycle++) {
        await page.evaluate(() => {
            window.resetDeal();
            const stats = window.dealStats;
            stats.writes = stats.flights = stats.frames.length = 0;
        });
        await page.getByRole("button", { name: "New game", exact: true }).click();
        await page.locator(".screen-frame-footer .primary").click();
        await page.keyboard.press("r");
        await page.locator(".screen-frame-footer .primary").click();
        await page.getByRole("button", { name: "Start game", exact: true }).click();
        await page.waitForFunction(() => !!document.querySelector(".cut-controls button, .deal-flight"));
        const cut = page.locator(".cut-controls button").first();
        if (await cut.isVisible()) await cut.click();
        await page.locator(".deal-flight").first().waitFor({ state: "attached" });
        const cancel = cycle % 2 === 0;
        if (cancel)
            await page.waitForFunction(() => {
                const remaining = document.querySelectorAll(".deal-flight").length;
                return remaining > 0 && remaining < 20;
            });
        else
            await page.locator(".deal-motion").waitFor({ state: "detached" });
        await page.keyboard.press("q");
        await page.locator(".main-menu").waitFor();
        await page.waitForFunction(() => !window.dealStats.sources && !document.getAnimations().length);
        assert.equal(await page.locator(".card-play-effects, .deal-motion, [data-deal-pending]").count(), 0);
        await cdp.send("HeapProfiler.collectGarbage");
        const { jsEventListeners, nodes } = await cdp.send("Memory.getDOMCounters");
        const { usedSize } = await cdp.send("Runtime.getHeapUsage");
        const { flights, frames, writes } = await page.evaluate(() => {
            const { flights, frames, writes } = window.dealStats;
            return { flights, frames, writes };
        });
        assert.equal(flights, 24);
        if (cancel)
            assert(writes < 3, `Expected an interrupted deal, got ${writes} deck visibility writes`);
        else
            assert.equal(writes, 3, "Each deck layer should disappear once");
        assert.deepEqual(errors, []);
        const sample = { cycle, heapKiB: Math.round(usedSize / 1024), nodes, jsEventListeners, writes, frames };
        samples.push(sample);
        console.log(JSON.stringify({ ...sample, frames: frames.length }));
    }

    assert.deepEqual(files.sort(), SOUND_GROUPS.flatMap(group => group.sounds.map(name => name + ".wav")).sort());
    const audio = await page.evaluate(() => {
        const { contexts, buffers, bytes } = window.dealStats;
        return { contexts, decoded: buffers.length, bytes };
    });
    assert.equal(audio.contexts, 1);
    assert.equal(audio.decoded, files.length);
    await page.keyboard.press("s");
    await page.locator(".preferences-categories").getByRole("button", { name: "Audio", exact: true }).click();
    await page.locator('input[name="game-volume"]').first().press("Space");
    await page.waitForFunction(() => window.dealStats.context.deref()?.state === "closed" || !window.dealStats.context.deref());
    await cdp.send("HeapProfiler.collectGarbage");
    const retained = await page.evaluate(() => window.dealStats.buffers.filter(ref => ref.deref()).length);
    assert.equal(retained, 0);
    assert.deepEqual(errors, []);

    const frames = samples.slice(2).flatMap(sample => sample.frames).sort((a, b) => a - b);
    assert(frames.length > 0);
    console.log(JSON.stringify({ browser: browser.version(), frames: frames.length, p95ms: +frames[Math.floor(frames.length * .95)].toFixed(2), over50ms: frames.filter(ms => ms > 50).length, audioRequests: files.length, ...audio, retained }));
} finally {
    await browser.close();
}
