import assert from "node:assert/strict";
import { once, on } from "node:events";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import { createGameRules } from "thousand-game";
import { createRoomStore } from "../src/server/room-store.ts";
import { WebSocket } from "ws";
import { DUEL_VERSION, DUEL_PATH } from "../src/multiplayer/protocol.ts";
import { attachNetwork } from "../src/server/network.ts";

test("Restart recovers lobby, private hands, move receipts and seat ownership without external services", { timeout: 20000 }, async t => {
    const directory = mkdtempSync(join(tmpdir(), "thousand-recovery-"));
    let server, origin;
    const clients = new Set();
    async function stop() {
        for (const socket of clients) socket.terminate();
        clients.clear();
        const closed = once(server, "close");
        server.close();
        await closed;
    }
    async function restart() {
        if (server) await stop();
        server = createServer();
        const api = attachNetwork(server, undefined, directory, undefined, {});
        server.on("request", (req, res) => api(req, res, () => res.end()));
        server.listen(0, "127.0.0.1");
        await once(server, "listening");
        origin = "http://127.0.0.1:" + server.address().port;
    }
    await restart();
    t.after(async () => {
        await stop();
        rmSync(directory, { recursive: true, force: true });
    });

    async function post(body, cookie = "") {
        const res = await fetch(origin + "/api/account", { method: "POST", headers: { origin, cookie, "content-type": "application/json" }, body: JSON.stringify(body) });
        return { cookie: res.headers.get("set-cookie")?.split(";")[0], ...await res.json() };
    }
    async function register(nickname) {
        const email = nickname + "@example.org";
        const { id } = await post({ kind: "request", email });
        const code = readFileSync(join(directory, "test-code.txt"), "utf8");
        const { cookie } = await post({ kind: "register", email, id, code, password: "local-recovery-test" });
        assert((await post({ kind: "save", nickname, avatar: "♣" }, cookie)).ok);
        return cookie;
    }
    async function open(cookie, hello) {
        const socket = new WebSocket(origin.replace("http:", "ws:") + DUEL_PATH, { origin, headers: { cookie } });
        clients.add(socket);
        const messages = on(socket, "message", { close: ["close"] });
        await once(socket, "open");
        function send(input) {
            socket.send(JSON.stringify({ protocol: DUEL_VERSION, ...input }));
        }
        send(hello);
        return { send, async read(kind) {
            const message = JSON.parse((await messages.next()).value[0]);
            assert.equal(message.kind, kind);
            return message;
        } };
    }
    const cookies = [await register("First"), await register("Second")];
    const first = await open(cookies[0], { kind: "create", count: 2, rules: { allowRedeal: false } });
    const tokens = [(await first.read("welcome")).token];
    const lobby = (await first.read("lobby")).lobby;
    const resume = seat => ({ kind: "resume", token: tokens[seat] });
    await restart();
    assert.equal((await post({ kind: "info" }, cookies[0])).signedIn, true);
    const wrong = await open(cookies[1], resume(0));
    assert.equal((await wrong.read("error")).reason, "auth");
    const host = await open(cookies[0], resume(0));
    assert.equal((await host.read("welcome")).token, tokens[0]);
    assert.deepEqual((await host.read("lobby")).lobby, lobby);
    const active = (await post({ kind: "info" }, cookies[0])).activeRoom;
    assert.equal(active.connected, true);
    assert.equal((await post({ kind: "info" }, cookies[1])).activeRoom, undefined);
    assert.equal((await post({ kind: "info" })).activeRoom, undefined);
    const transfer = { kind: "transfer", ticket: active.ticket };
    const stranger = await open(cookies[1], transfer);
    assert.equal((await stranger.read("error")).reason, "closed");
    const device = await open(cookies[0], transfer);
    const newKey = (await device.read("welcome")).token;
    assert.notEqual(newKey, tokens[0]);
    assert.deepEqual((await device.read("lobby")).lobby, lobby);
    assert.equal((await host.read("error")).reason, "replaced");
    assert.equal((await (await open(cookies[0], transfer)).read("error")).reason, "closed");
    const oldKey = tokens[0];
    tokens[0] = newKey;
    const guest = await open(cookies[1], { kind: "join", invite: lobby.invite.split("=")[1] });
    tokens.push((await guest.read("welcome")).token);
    const pair = [device, guest];
    async function snapshots(players) {
        return Promise.all(players.map(async player => (await player.read("game")).snapshot));
    }
    async function reconnect() {
        const players = [];
        for (const [seat, cookie] of cookies.entries()) {
            const player = await open(cookie, resume(seat));
            const welcome = await player.read("welcome");
            assert.equal(welcome.token, tokens[seat]);
            assert.deepEqual(welcome.appearance, { revision: 0, background: "personal", allowed: false });
            assert.deepEqual(welcome.presence.offline, seat ? [] : [1]);
            players.push(player);
        }
        return players;
    }
    const [start] = await snapshots(pair);
    // The transferred host keeps the controls. The journal only restores gameplay.
    // После переноса хост сохраняет права. Из журнала восстанавливается только игра.
    device.send({ kind: "setBackgroundPermission", gameId: start.gameId, revision: 0, allowed: true });
    for (const player of pair)
        assert.deepEqual((await player.read("appearance")).appearance, { revision: 1, background: "personal", allowed: true });
    guest.send({ kind: "setTableBackground", gameId: start.gameId, revision: 1, background: "graphite" });
    for (const player of pair)
        assert.deepEqual((await player.read("appearance")).appearance, { revision: 2, background: "graphite", allowed: true });

    const cutter = start.observation.currentPlayerId;
    const move = { kind: "move", move: { gameId: start.gameId, commandId: "cut", revision: start.revision, dealAttempt: start.observation.dealAttempt, command: { kind: "cut", count: 1 } } };
    pair[cutter].send(move);
    const cut = await snapshots(pair);
    assert.equal(cut[0].revision, 2);
    await restart();
    assert.equal((await (await open(cookies[0], { kind: "resume", token: oldKey })).read("error")).reason, "closed");
    assert.equal((await post({ kind: "info" }, cookies[0])).activeRoom.connected, false);
    const next = await reconnect();
    let views = await snapshots(next);
    assert.deepEqual((await next[0].read("presence")).presence.offline, []);
    assert.equal(views[0].gameId, start.gameId);
    assert(!views[0].batch);
    for (let i = 0; !views[0].observation.hand.length; i++) {
        assert(i < 16);
        const { observation, revision } = views[0];
        if (observation.phase === start.observation.phase)
            next[observation.currentPlayerId].send({ kind: "move", move: { ...move.move, commandId: "cut-" + i, revision, dealAttempt: observation.dealAttempt } });
        views = await snapshots(next);
    }
    assert.equal(new Set(views.flatMap(view => view.observation.hand.map(card => JSON.stringify(card)))).size, 20);
    await restart();
    const restored = await reconnect();
    const saved = await snapshots(restored);
    assert.deepEqual((await restored[0].read("presence")).presence.offline, []);
    for (const [index, snapshot] of saved.entries()) {
        const { batch, ...expected } = views[index];
        assert.deepEqual(snapshot, expected);
        assert.equal(snapshot.observation.rules.allowRedeal, false);
    }
    restored[cutter].send(move);
    restored[cutter].send({ ...move, move: { ...move.move, command: { kind: "pass" } } });
    assert.deepEqual((await restored[cutter].read("game")).snapshot, saved[cutter]);
    const file = join(directory, "test-players.sqlite");
    for (const key of [...tokens, ...cookies.map(cookie => cookie.split("=")[1])])
        assert(!readFileSync(file).includes(key));
    restored[1].send({ kind: "leave" });
    assert.equal((await restored[0].read("error")).reason, "closed");
    await post({ kind: "logout" }, cookies[1]);
    await restart();
    assert.equal((await post({ kind: "info" }, cookies[1])).signedIn, false);
    assert.equal((await (await open(cookies[0], resume(0))).read("error")).reason, "closed");
    assert.equal((await post({ kind: "info" }, cookies[0])).activeRoom, undefined);
    const db = new DatabaseSync(file);
    assert.equal(db.prepare("SELECT count(*) AS n FROM room_steps").get().n, 0);
    db.exec("UPDATE login_sessions SET expires=0");
    db.close();
    assert.equal((await post({ kind: "info" }, cookies[0])).signedIn, false);
    await restart();
    assert.equal((await post({ kind: "info" }, cookies[0])).signedIn, false);
});

test("Room deadlines survive repeated starts and newer formats are preserved", t => {
    const db = new DatabaseSync(":memory:");
    t.after(() => db.close());
    t.mock.timers.enable({ apis: ["Date"], now: 1000 });
    const store = createRoomStore(db, () => ({ nickname: "First", avatar: "♣" }));
    const invite = "b".repeat(36);
    const table = { invite, seed: "a".repeat(64), gameId: "b".repeat(32), rules: createGameRules(), members: [{ owner: 1, key: "c".repeat(64) }, null] };
    store.write(table, 2000);
    db.exec("INSERT INTO active_rooms VALUES ('future', 2, 1500, '{}')");
    assert.equal(store.load()[0].deadline, 2000);
    t.mock.timers.tick(999);
    assert.equal(store.load()[0].deadline, 2000);
    t.mock.timers.tick(1);
    assert.deepEqual(store.load(), []);
    assert.deepEqual(db.prepare("SELECT invite FROM active_rooms").all().map(row => row.invite), ["future"]);
});
