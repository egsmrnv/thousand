import { TLSSocket } from "node:tls";
import { DatabaseSync } from "node:sqlite";
import { randomBytes, randomInt, createHash, scrypt, timingSafeEqual } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import type { IncomingMessage, ServerResponse } from "node:http";
import { createTransport } from "nodemailer";
import { nicknameKey, validNickname, validAvatar, AVATARS } from "../multiplayer/profile.ts";
import type { PublicProfile, AccountInfo } from "../multiplayer/profile.ts";
import { createRoomStore } from "./room-store.ts";
import { createResults } from "./results.ts";
import { isRecord } from "./room.ts";

type User = { id: number; owner: string; nickname: string | null; avatar: string; photo: string | null };
type Challenge = { email: string; code: string; expires: number; attempts: number };

function secret(): string {
    return randomBytes(32).toString("base64url");
}

function derive(password: string, salt: string): Promise<Buffer> {
    return new Promise((resolve, reject) => {
        scrypt(password, salt, 64, { N: 131072, r: 8, p: 1, maxmem: 160 * 1024 * 1024 }, (err, key) => err ? reject(err) : resolve(key));
    });
}

function cookie(req: IncomingMessage, key: string): string {
    return req.headers.cookie?.split("; ").find(item => item.startsWith(key + "="))?.slice(key.length + 1) ?? "";
}

function profile(user: User | undefined): PublicProfile | undefined {
    if (!user?.nickname)
        return;

    const photo = user.avatar === "yandex" && user.photo;
    return { nickname: user.nickname, avatar: photo ? "yandex" : validAvatar(user.avatar) ? user.avatar : AVATARS[0], ...(photo ? { photo } : {}) };
}

export function createAccounts(directory = join(homedir(), ".thousand"), env = process.env, provider = fetch) {
    mkdirSync(directory, { recursive: true, mode: 0o700 });
    const offline = env.THOUSAND_OFFLINE === "1";
    const localMail = !env.SMTP_URL || !env.SMTP_FROM;
    const db = new DatabaseSync(join(directory, localMail ? "test-players.sqlite" : "players.sqlite"));
    db.exec("CREATE TABLE IF NOT EXISTS players (id INTEGER PRIMARY KEY, email TEXT UNIQUE, password TEXT, yandex TEXT UNIQUE, nickname TEXT, nick_key TEXT UNIQUE, avatar TEXT NOT NULL DEFAULT '♠', photo TEXT)");
    db.exec("CREATE TABLE IF NOT EXISTS profile_keys (player INTEGER PRIMARY KEY REFERENCES players(id), owner TEXT NOT NULL UNIQUE)");
    const results = createResults(db);
    db.exec("CREATE TABLE IF NOT EXISTS login_sessions (digest TEXT PRIMARY KEY, player INTEGER NOT NULL REFERENCES players(id) ON DELETE CASCADE, expires INTEGER NOT NULL)");
    const session = db.prepare("SELECT id, owner, nickname, avatar, photo FROM players JOIN profile_keys ON profile_keys.player=id JOIN login_sessions ON login_sessions.player=id WHERE digest=? AND expires>?");
    const revoke = db.prepare("DELETE FROM login_sessions WHERE digest=?");
    const expire = db.prepare("DELETE FROM login_sessions WHERE expires<=?");
    const player = db.prepare("SELECT id, owner, nickname, avatar, photo FROM players JOIN profile_keys ON player=id WHERE id=?");

    function visibleUser(user: User | undefined): User | undefined {
        return offline && user?.photo ? { ...user, photo: null } : user;
    }

    const store = createRoomStore(db, id => profile(visibleUser(player.get(id) as User | undefined)));
    expire.run(Date.now());
    const challenges = new Map<string, Challenge>();
    const pending = new Map<string, { verifier: string; expires: number; destination: string }>();
    const mail = !offline && env.SMTP_URL && env.SMTP_FROM ? createTransport(env.SMTP_URL) : null;
    const client = env.YANDEX_CLIENT_ID;
    const clientSecret = env.YANDEX_CLIENT_SECRET;
    const redirect = env.YANDEX_REDIRECT_URI;
    const limits = new Map<string, number>();
    const resendAfter = new Map<string, number>();
    const cleanup = setInterval(() => {
        expire.run(Date.now());
        for (const map of [challenges, pending])
            for (const [key, record] of map)
                if (record.expires <= Date.now()) map.delete(key);
        limits.clear();
        for (const [email, time] of resendAfter)
            if (time <= Date.now()) resendAfter.delete(email);
    }, 60_000).unref();

    function digest(key: string): string {
        return createHash("sha256").update(key).digest("hex");
    }

    function who(req: IncomingMessage): User | undefined {
        const key = cookie(req, "thousand_session");
        return key ? visibleUser(session.get(digest(key), Date.now()) as User | undefined) : undefined;
    }

    function reserved(key: string): boolean {
        return !!db.prepare("SELECT 1 FROM players WHERE nick_key=?").get(key);
    }

    // The network adapter limits plain HTTP to loopback.
    // Сетевой адаптер разрешает HTTP без TLS только на самом компьютере.
    async function handle(req: IncomingMessage, res: ServerResponse, active: ReadonlySet<string>, proxyOrigin?: string, activeRoom?: (owner: number) => AccountInfo["activeRoom"]): Promise<void> {
        const secure = !!proxyOrigin || (req.socket instanceof TLSSocket && req.socket.encrypted);
        const base = proxyOrigin ?? (secure ? "https://" : "http://") + req.headers.host;
        const flags = secure ? "; Secure" : "";
        const url = new URL(req.url ?? "/", base);
        const yandex = !offline && !!(client && clientSecret && redirect === base + "/api/account/callback");
        res.setHeader("Cache-Control", "no-store");
        res.setHeader("Referrer-Policy", "no-referrer");
        res.setHeader("Content-Type", "application/json");
        function reply(data: object): void {
            res.end(JSON.stringify(data));
        }
        function redirectTo(location: string): void {
            res.writeHead(303, { Location: location });
            res.end();
        }
        function login(id: number): void {
            db.prepare("INSERT INTO profile_keys VALUES (?, ?) ON CONFLICT(player) DO NOTHING").run(id, secret());
            revoke.run(digest(cookie(req, "thousand_session")));
            const key = secret();
            db.prepare("INSERT INTO login_sessions VALUES (?, ?, ?)").run(digest(key), id, Date.now() + 86400000);
            res.setHeader("Set-Cookie", "thousand_session=" + key + "; HttpOnly; SameSite=Lax; Path=/; Max-Age=86400" + flags);
        }

        try {
            if (req.method === "GET" && url.pathname === "/api/account/callback" && yandex && client && clientSecret && redirect) {
                const state = url.searchParams.get("state");
                const code = url.searchParams.get("code");
                const flow = state ? pending.get(state) : undefined;
                if (!state || !flow || flow.expires <= Date.now() || !code || cookie(req, "thousand_flow") !== state)
                    return redirectTo("/#auth-error");
                pending.delete(state);

                const tokenResponse = await provider("https://oauth.yandex.ru/token", {
                    method: "POST", redirect: "error", signal: AbortSignal.timeout(10000),
                    body: new URLSearchParams({ grant_type: "authorization_code", client_id: client, client_secret: clientSecret, code, code_verifier: flow.verifier, redirect_uri: redirect })
                });
                const token: unknown = await tokenResponse.json();
                if (!tokenResponse.ok || !isRecord(token) || typeof token.access_token !== "string")
                    return redirectTo("/#auth-error");
                const response = await provider("https://login.yandex.ru/info?format=json", { headers: { Authorization: "OAuth " + token.access_token }, redirect: "error", signal: AbortSignal.timeout(10000) });
                const identity: unknown = await response.json();
                if (!response.ok || !isRecord(identity) || identity.client_id !== client || typeof identity.psuid !== "string" || !identity.psuid)
                    return redirectTo("/#auth-error");

                const avatar = identity.default_avatar_id;
                const photo = !identity.is_avatar_empty && typeof avatar === "string" && /^[\w/-]{1,150}$/.test(avatar) ? "https://avatars.yandex.net/get-yapic/" + avatar + "/islands-75" : null;
                const row = db.prepare("INSERT INTO players (yandex, avatar, photo) VALUES (?, ?, ?) ON CONFLICT(yandex) DO UPDATE SET photo=excluded.photo RETURNING id").get(client + ":" + identity.psuid, photo ? "yandex" : AVATARS[0], photo);
                login(Number(row?.id));
                return redirectTo(flow.destination);
            }
            if (req.method !== "POST" || req.headers.origin !== base || req.headers["content-type"] !== "application/json") {
                res.statusCode = 403;
                return reply({ error: "invalid" });
            }
            const saving = url.pathname === "/api/account/solo";
            if (saving && !who(req)) return reply({ error: "credentials" });
            let body = "";
            req.setEncoding("utf8");
            for await (const chunk of req) {
                body += chunk;
                if (body.length > (saving ? 1024 * 1024 : 4096)) return reply({ error: "invalid" });
            }
            const input: unknown = JSON.parse(body);
            if (!isRecord(input)) return reply({ error: "invalid" });
            const user = who(req);
            if (saving || input.kind === "history") {
                if (!user || input.owner !== user.owner)
                    return reply({ error: "credentials" });
                if (saving) {
                    results.solo(user.id, input.replay);
                    return reply({ ok: true });
                }
                return reply({ games: results.history(user.id) });
            }
            if (input.kind === "info") {
                const info: AccountInfo = { activeRoom: user && activeRoom?.(user.id), owner: user?.owner, profile: profile(user), signedIn: !!user, photo: user?.photo ?? undefined, yandex, localMail, registrationPaused: offline && !localMail };
                return reply(info);
            }

            if (input.kind === "logout") {
                revoke.run(digest(cookie(req, "thousand_session")));
                res.setHeader("Set-Cookie", "thousand_session=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0" + flags);
                return reply({ ok: true });
            }
            if (input.kind === "save" && user && validNickname(input.nickname) && (validAvatar(input.avatar) || (input.avatar === "yandex" && user.photo))) {
                const key = nicknameKey(input.nickname);
                if (active.has(key) || (user.nickname && active.has(nicknameKey(user.nickname))) || (reserved(key) && nicknameKey(user.nickname ?? "") !== key))
                    return reply({ error: "taken" });

                db.prepare("UPDATE players SET nickname=?, nick_key=?, avatar=? WHERE id=?").run(input.nickname, key, input.avatar, user.id);
                return reply({ ok: true });
            }

            const ip = proxyOrigin ? String(req.headers["x-real-ip"]) : req.socket.remoteAddress ?? "";
            const count = (limits.get(ip) ?? 0) + 1;
            limits.set(ip, count);
            if (count > 20) return reply({ error: "limit" });

            if (input.kind === "yandex" && yandex && client && redirect) {
                const state = secret();
                const verifier = secret();
                const challenge = createHash("sha256").update(verifier).digest("base64url");
                // Only the original tab knows the seat token. OAuth never receives it.
                // Ключ места остаётся в исходной вкладке и не передаётся в OAuth.
                const invite = typeof input.invite === "string" && /^[a-f0-9-]{36}$/.test(input.invite) ? input.invite : undefined;
                const destination = input.resume === true ? "/" : invite ? "/#room=" + invite : "/#profile";
                pending.set(state, { verifier, destination, expires: Date.now() + 300000 });
                res.setHeader("Set-Cookie", "thousand_flow=" + state + "; HttpOnly; SameSite=Lax; Path=/api/account/callback; Max-Age=300" + flags);
                const params = new URLSearchParams({ response_type: "code", client_id: client, redirect_uri: redirect, state, code_challenge_method: "S256", code_challenge: challenge });
                return reply({ url: "https://oauth.yandex.ru/authorize?" + params });
            }

            const email = typeof input.email === "string" ? input.email.trim().toLowerCase() : "";
            if (email.length > 254 || !/^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(email))
                return reply({ error: "invalid" });

            if (offline && !localMail && (input.kind === "request" || input.kind === "register"))
                return reply({ error: "unavailable" });

            if (input.kind === "request") {
                if ((resendAfter.get(email) ?? 0) > Date.now()) return reply({ error: "limit" });
                resendAfter.set(email, Date.now() + 60000);
                const code = String(randomInt(100000, 1000000));
                const id = secret();
                for (const [key, other] of challenges)
                    if (other.email === email) challenges.delete(key);
                challenges.set(id, { email, code, expires: Date.now() + 300000, attempts: 5 });
                if (mail)
                    await mail.sendMail({ from: env.SMTP_FROM, to: email, subject: "Thousand", text: "Thousand · " + code + " (5 min)" });
                else
                    writeFileSync(join(directory, "test-code.txt"), code, { mode: 0o600 });
                return reply({ id });
            }

            const password = input.password;
            if (typeof password !== "string" || password.length < 12 || password.length > 128)
                return reply({ error: "invalid" });

            if (input.kind === "register" && typeof input.id === "string") {
                const attempt = challenges.get(input.id);
                if (!attempt || attempt.email !== email || attempt.expires <= Date.now() || attempt.attempts-- <= 0 || attempt.code !== input.code)
                    return reply({ error: "code" });
                challenges.delete(input.id);
                const salt = secret();
                const hash = (await derive(password, salt)).toString("hex");
                const row = db.prepare("INSERT INTO players (email, password) VALUES (?, ?) ON CONFLICT(email) DO NOTHING RETURNING id").get(email, salt + ":" + hash);
                if (!row) return reply({ error: "exists" });
                login(Number(row.id));
                return reply({ ok: true });
            }
            if (input.kind === "login") {
                const row = db.prepare("SELECT id, password FROM players WHERE email=?").get(email);
                const [salt, hash] = String(row?.password ?? secret() + ":").split(":");
                const key = await derive(password, salt);
                if (!row || !timingSafeEqual(key, Buffer.from(hash, "hex")))
                    return reply({ error: "credentials" });
                login(Number(row.id));
                return reply({ ok: true });
            }
            reply({ error: "invalid" });
        } catch {
            if (req.method === "GET") return redirectTo("/#auth-error");
            reply({ error: "unavailable" });
        }
    }

    function account(req: IncomingMessage) {
        const user = who(req);
        const identity = profile(user);
        return user && identity ? { id: user.id, profile: identity } : undefined;
    }

    return {
        handle, account, store, reserved, recordRoom: results.room,
        dispose() {
            clearInterval(cleanup);
            mail?.close();
            challenges.clear();
            pending.clear();
            limits.clear();
            resendAfter.clear();
            db.close();
        }
    };
}
