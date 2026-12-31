import assert from "node:assert/strict";
import { once } from "node:events";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { request } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { WebSocket } from "ws";
import { DUEL_PATH, DUEL_VERSION } from "../src/multiplayer/protocol.ts";
import { createOnlineServer } from "../src/server/network.ts";

const origin = "https://play.example.org";
const env = {
    PUBLIC_ORIGIN: origin, SMTP_URL: "smtps://smtp.example.org", SMTP_FROM: "test@example.org",
    YANDEX_CLIENT_ID: "test", YANDEX_CLIENT_SECRET: "test", YANDEX_REDIRECT_URI: origin + "/api/account/callback"
};

test("Online mode rejects ambiguous origins and incomplete providers before opening storage", t => {
    const directory = mkdtempSync(join(tmpdir(), "thousand-config-"));
    t.after(() => rmSync(directory, { recursive: true, force: true }));
    for (const value of ["", "http://play.example.org", origin + "/room", origin + "?x", origin + "#", "https://user@play.example.org"])
        assert.throws(() => createOnlineServer({ ...env, PUBLIC_ORIGIN: value, DATA_DIR: directory }), /PUBLIC_ORIGIN/);
    for (const key of ["SMTP_FROM", "SMTP_URL", "YANDEX_CLIENT_SECRET", "YANDEX_CLIENT_ID", "YANDEX_REDIRECT_URI"])
        assert.throws(() => createOnlineServer({ ...env, DATA_DIR: directory, [key]: "" }), /SMTP|YANDEX/);
    assert.throws(() => createOnlineServer({ ...env, DATA_DIR: directory, YANDEX_REDIRECT_URI: "https://other.example.org/api/account/callback" }), /YANDEX/);
    assert.throws(() => createOnlineServer({ ...env, DATA_DIR: directory, SMTP_URL: "https://example.org" }), /SMTP/);
    assert.throws(() => createOnlineServer({ ...env, DATA_DIR: "relative" }), /DATA_DIR/);
    assert(!existsSync(join(directory, "players.sqlite")));
    assert(!existsSync(join(directory, "test-players.sqlite")));
});

test("Online accounts and room upgrades share a pinned HTTPS origin behind one local proxy", async t => {
    const directory = mkdtempSync(join(tmpdir(), "thousand-proxy-"));
    const server = createOnlineServer({ ...env, DATA_DIR: directory });
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    t.after(async () => {
        server.close();
        await once(server, "close");
        rmSync(directory, { recursive: true, force: true });
    });
    const port = server.address().port;
    const headers = { origin, host: "play.example.org", "x-forwarded-proto": "https", "x-real-ip": "192.0.2.1" };

    function post(kind, overrides = {}) {
        return new Promise((resolve, reject) => {
            const req = request({ hostname: "127.0.0.1", port, path: "/api/account", method: "POST", headers: { ...headers, ...overrides, "content-type": "application/json" } }, res => {
                let data = "";
                res.on("data", part => data += part);
                res.on("end", () => resolve({ status: res.statusCode, cookie: res.headers["set-cookie"]?.[0], data: data && JSON.parse(data) }));
            });
            req.on("error", reject);
            req.end(JSON.stringify({ kind }));
        });
    }

    function open(overrides) {
        return new WebSocket("ws://127.0.0.1:" + port + DUEL_PATH, { headers: { ...headers, ...overrides } });
    }

    for (const invalid of [{ origin: "https://other.example.org" }, { host: "localhost:" + port }, { "x-forwarded-proto": "http" }, { "x-real-ip": "" }, { "x-real-ip": "192.0.2.1, 192.0.2.2" }]) {
        assert.equal((await post("info", invalid)).status, 403);
        const socket = open(invalid);
        await once(socket, "error");
    }
    const info = await post("info");
    assert.equal(info.status, 200);
    assert.equal(info.data.localMail, false);
    assert.equal(info.data.yandex, true);
    const flow = await post("yandex");
    assert.match(flow.cookie, /; Secure/);
    assert.equal(new URL(flow.data.url).searchParams.get("redirect_uri"), env.YANDEX_REDIRECT_URI);
    assert.match((await post("logout")).cookie, /; Secure/);
    // The proxy address must not cause different players to share one login quota.
    // За прокси у разных адресов игроков остаются независимые лимиты входа.
    for (let i = 0; i < 19; i++)
        assert.equal((await post("invalid")).data.error, "invalid");
    assert.equal((await post("invalid", { "x-forwarded-for": "192.0.2.2" })).data.error, "limit");
    assert.equal((await post("invalid", { "x-real-ip": "2001:db8::1" })).data.error, "invalid");

    const guest = open({});
    await once(guest, "open");
    guest.send(JSON.stringify({ protocol: DUEL_VERSION, kind: "create", count: 2, rules: {} }));
    const [message] = await once(guest, "message");
    guest.close();
    assert.equal(JSON.parse(message).reason, "auth");
    assert(existsSync(join(directory, "players.sqlite")));
    assert(!existsSync(join(directory, "test-code.txt")));
});
