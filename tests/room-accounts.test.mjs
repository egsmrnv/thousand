import test from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer } from "node:http";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createHash } from "node:crypto";
import { createAccounts } from "../src/server/accounts.ts";
import { attachNetwork } from "../src/server/network.ts";

async function setup(t, provider) {
    const directory = mkdtempSync(join(tmpdir(), "thousand-users-"));
    const active = new Set(["guest"]);
    let accounts;
    const server = createServer((req, res) => void accounts.handle(req, res, active));
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    const origin = "http://127.0.0.1:" + server.address().port;
    const url = origin + "/api/account";
    const env = provider ? { YANDEX_CLIENT_ID: "client", YANDEX_CLIENT_SECRET: "secret", YANDEX_REDIRECT_URI: url + "/callback" } : {};
    function restart() {
        accounts?.dispose();
        accounts = createAccounts(directory, env, provider);
    }
    restart();
    t.after(() => {
        server.close();
        accounts.dispose();
        rmSync(directory, { recursive: true, force: true });
    });
    async function post(data, cookie = "", source = origin, path = "") {
        const response = await fetch(url + path, { method: "POST", headers: { origin: source, cookie, "content-type": "application/json" }, body: JSON.stringify(data) });
        return { status: response.status, cookie: response.headers.get("set-cookie")?.split(";")[0], ...await response.json() };
    }
    return { post, directory, restart, env, url, reserved: key => accounts.reserved(key) };
}

test("Email registration verifies a single-use code and reserves a persistent nickname", async t => {
    const { post, directory, restart, reserved } = await setup(t);
    const email = "Player@example.org";
    const password = "test-long-password";
    const request = { kind: "request", email };
    assert.equal((await post(request, "", "https://example.org")).status, 403);
    assert.equal((await post({ kind: "info" })).localMail, true);
    const { id } = await post(request);
    const code = readFileSync(join(directory, "test-code.txt"), "utf8");
    assert.equal((await post(request)).error, "limit");
    const register = { kind: "register", email, id, code, password };
    assert.equal((await post({ ...register, code: "000000" })).error, "code");
    assert.equal((await post({ ...register, password: "short" })).error, "invalid");
    const { cookie } = await post(register);
    assert(cookie);
    const { owner } = await post({ kind: "info" }, cookie);
    assert(owner);
    assert.deepEqual((await post({ kind: "history", owner }, cookie)).games, []);
    assert.equal((await post({ kind: "history", owner })).error, "credentials");
    assert.equal((await post(register)).error, "code");
    const save = { kind: "save", nickname: "Иван_7", avatar: "♦" };
    assert.equal((await post({ ...save, nickname: "Guest" }, cookie)).error, "taken");
    assert.equal((await post({ ...save, avatar: "yandex" }, cookie)).error, "invalid");
    assert.equal((await post(save, cookie)).ok, true);
    assert(reserved("иван_7"));
    await post({ kind: "logout" }, cookie);
    assert.equal((await post({ kind: "info" }, cookie)).signedIn, false);
    restart();
    assert(!readFileSync(join(directory, "test-players.sqlite")).includes(password));
    const login = { kind: "login", email: email.toLowerCase(), password };
    assert.equal((await post({ ...login, password: password + "!" })).error, "credentials");
    const session = await post(login);
    assert.deepEqual((await post({ kind: "info" }, session.cookie)).profile, { nickname: save.nickname, avatar: save.avatar });

    const another = "another@example.org";
    const next = await post({ ...request, email: another });
    const second = await post({ ...register, id: next.id, email: another, code: readFileSync(join(directory, "test-code.txt"), "utf8") });
    assert.equal((await post({ kind: "info" }, session.cookie)).owner, owner);
    assert.notEqual((await post({ kind: "info" }, second.cookie)).owner, owner);
    assert.equal((await post({ kind: "history", owner }, second.cookie)).error, "credentials");
    assert.equal((await post({ owner, replay: {} }, second.cookie, undefined, "/solo")).error, "credentials");
    assert.equal((await post({ ...save, nickname: "ИВАН_7" }, second.cookie)).error, "taken");
    assert.equal((await post({ ...save, nickname: "Иван_8" }, session.cookie)).ok, true);
    assert(!reserved("иван_7"));
});

test("Yandex callback binds state to the initiating browser, checks PKCE and keeps the selected avatar", async t => {
    let calls = 0;
    let challenge;
    const { post, url, env, restart } = await setup(t, async (address, options) => {
        calls++;
        if (address === "https://oauth.yandex.ru/token") {
            assert.equal(createHash("sha256").update(options.body.get("code_verifier")).digest("base64url"), challenge);
            return Response.json({ access_token: "mock-token" });
        }
        assert.equal(address, "https://login.yandex.ru/info?format=json");
        assert.equal(options.headers.Authorization, "OAuth mock-token");
        return Response.json({ client_id: "client", psuid: "unique-id", default_avatar_id: "12/photo", is_avatar_empty: false });
    });
    async function signIn(options = {}, destination = "/#profile") {
        const flow = await post({ kind: "yandex", ...options });
        const params = new URL(flow.url).searchParams;
        challenge = params.get("code_challenge");
        assert.equal(params.get("code_challenge_method"), "S256");
        const callback = url + "/callback?code=example&state=" + params.get("state");
        const complete = cookie => fetch(callback, { redirect: "manual", headers: { cookie } });
        assert.equal((await complete("")).headers.get("location"), "/#auth-error");
        const result = await complete(flow.cookie);
        assert.equal(result.headers.get("location"), destination);
        assert.equal((await complete(flow.cookie)).headers.get("location"), "/#auth-error");
        return result.headers.get("set-cookie").split(";")[0];
    }
    const session = await signIn();
    const save = { kind: "save", nickname: "Tester", avatar: "yandex" };
    assert.equal((await post({ kind: "info" }, session)).photo, "https://avatars.yandex.net/get-yapic/12/photo/islands-75");
    assert.equal((await post(save, session)).ok, true);
    assert.equal((await post({ kind: "info" }, session)).profile.photo, "https://avatars.yandex.net/get-yapic/12/photo/islands-75");
    await post({ ...save, avatar: "★" }, session);
    const invite = crypto.randomUUID();
    const next = await signIn({ invite }, "/#room=" + invite);
    assert.deepEqual((await post({ kind: "info" }, next)).profile, { nickname: "Tester", avatar: "★" });
    await signIn({ resume: true }, "/");
    await signIn({ invite: "https://example.org" });
    assert.equal(calls, 8);
    env.THOUSAND_OFFLINE = "1";
    restart();
    const offline = await post({ kind: "info" }, session);
    assert(offline.signedIn);
    assert.equal(offline.yandex, false);
    assert.equal(offline.photo, undefined);
    assert.equal(offline.profile.photo, undefined);
    assert.equal((await post({ kind: "yandex" })).url, undefined);
    assert.equal(calls, 8);
});

test("LAN hosts have no access to the loopback account API", async t => {
    const directory = mkdtempSync(join(tmpdir(), "thousand-lan-"));
    const server = createServer();
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    const port = server.address().port;
    const lan = "http://127.0.0.2:" + port;
    const api = attachNetwork(server, lan + "/", directory);
    server.on("request", (req, res) => api(req, res, () => res.end()));
    t.after(async () => {
        server.close();
        await once(server, "close");
        rmSync(directory, { recursive: true, force: true });
    });
    const result = await fetch("http://127.0.0.1:" + port + "/api/account", { method: "POST", headers: { host: "127.0.0.2:" + port, origin: lan, "content-type": "application/json" }, body: '{"kind":"info"}' });
    assert.equal(result.status, 403);
});

test("Offline mode with a configured mailbox neither sends mail nor falls back to a test code", async t => {
    const { post, directory, env, restart } = await setup(t);
    env.SMTP_URL = "smtps://127.0.0.1:1";
    env.SMTP_FROM = "test@example.org";
    env.THOUSAND_OFFLINE = "1";
    restart();
    const info = await post({ kind: "info" });
    assert.equal(info.registrationPaused, true);
    assert.equal(info.localMail, false);
    assert.equal((await post({ kind: "request", email: "local@example.org" })).error, "unavailable");
    assert(!existsSync(join(directory, "test-code.txt")));
    assert(existsSync(join(directory, "players.sqlite")));
});
