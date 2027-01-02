import assert from "node:assert/strict";
import { once, on } from "node:events";
import { mkdtempSync, rmSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { WebSocket } from "ws";
import sharp from "sharp";
import { attachRooms } from "../src/server/rooms.ts";
import { createRoomStore } from "../src/server/room-store.ts";
import { createResults } from "../src/server/results.ts";
import { DUEL_VERSION, DUEL_PATH } from "../src/multiplayer/protocol.ts";

const count = Number(process.argv[2] ?? 300);
const patternsOnly = process.argv.includes("--patterns-only");
if (!Number.isSafeInteger(count) || count <= 0)
    throw new Error("Specify a positive number of rooms.");

const directory = mkdtempSync(join(tmpdir(), "thousand-resources-"));
const db = new DatabaseSync(join(directory, "rooms.sqlite"));
const profile = owner => ({ nickname: "Seat" + owner, avatar: "♣" });
const store = createRoomStore(db, profile);
const results = createResults(db);
const counts = ["active_rooms", "room_steps", "room_rejections"].map(table => db.prepare("SELECT count(*) AS n FROM " + table));
const server = createServer();
const rooms = attachRooms(server, {
    allowed: () => true,
    account: request => ({ id: Number(request.headers.cookie), profile: profile(Number(request.headers.cookie)) }),
    recordRoom: results.room,
    store
});
server.listen(0, "127.0.0.1");
await once(server, "listening");

const jpeg = patternsOnly ? undefined : (await sharp({ create: { width: 640, height: 360, channels: 3, background: "#5288aa" } }).jpeg().toBuffer()).toString("base64");
async function connect(owner, hello) {
    const socket = new WebSocket("ws://127.0.0.1:" + server.address().port + DUEL_PATH, { headers: { cookie: String(owner) } });
    const messages = on(socket, "message", { close: ["close"] });
    await once(socket, "open");
    const send = body => socket.send(JSON.stringify({ protocol: DUEL_VERSION, ...body }));
    async function read(kind) {
        const message = JSON.parse((await messages.next()).value[0]);
        assert.equal(message.kind, kind);
        return message;
    }
    send(hello);
    const welcome = await read("welcome");
    return { socket, send, read, token: welcome.token };
}

const empty = { tables: 0, seats: 0, active: 0, sockets: 0, timers: 1, receipts: 0, controllers: 0, appearances: 0, uploads: 0 };

async function cycle(index) {
    let host = await connect(1, { kind: "create", count: 2, rules: {} });
    const invite = (await host.read("lobby")).lobby.invite.split("=")[1];
    const guest = await connect(2, { kind: "join", invite });
    let [snapshot] = await Promise.all([host, guest].map(async client => (await client.read("game")).snapshot));
    if (index % 5 === 0) {
        const previous = host;
        const closing = once(previous.socket, "close");
        host = await connect(1, { kind: "transfer", ticket: rooms.activeRoom(1).ticket });
        assert.equal((await previous.read("error")).reason, "replaced");
        await closing;
        snapshot = (await host.read("game")).snapshot;
    }

    const upload = jpeg !== undefined && index % 10 === 0;
    if (upload)
        host.send({ kind: "uploadBackground", gameId: snapshot.gameId, revision: 0, jpeg });
    else
        host.send({ kind: "setTableBackground", gameId: snapshot.gameId, revision: 0, background: "jade" });
    for (const client of [host, guest]) {
        const { appearance } = await client.read("appearance");
        assert.equal(appearance.background, upload ? "uploaded" : "jade");
    }

    const clients = [host, guest];
    const { gameId, revision, observation } = snapshot;
    const seat = observation.currentPlayerId;
    const move = { gameId, revision, dealAttempt: observation.dealAttempt, commandId: "cut", command: { kind: "cut", count: 1 } };
    clients[seat].send({ kind: "move", move: { ...move, commandId: "rejected", command: { kind: "cut", count: 0 } } });
    assert.equal((await clients[seat].read("commandResult")).accepted, false);
    clients[seat].send({ kind: "move", move });
    for (const client of clients)
        assert.equal((await client.read("game")).snapshot.revision, revision + 1);
    assert.equal((await clients[seat].read("commandResult")).accepted, true);
    assert.equal(rooms.resources().controllers, 1);
    assert.equal(rooms.resources().receipts, 1);
    assert.equal(rooms.resources().appearances, 1);
    const closed = clients.map(client => once(client.socket, "close"));
    host.send({ kind: "leave" });
    for (const client of clients) assert.equal((await client.read("error")).reason, "closed");
    await Promise.all(closed);
    for (let i = 0; i < 100 && rooms.resources().sockets !== 0; i++)
        await new Promise(resolve => setImmediate(resolve));
    assert.deepEqual(rooms.resources(), empty);
    for (const countRows of counts)
        assert.equal(countRows.get().n, 0);
}

function memory() {
    global.gc?.();
    const { rss, heapUsed, external, arrayBuffers } = process.memoryUsage();
    return Object.fromEntries(Object.entries({ rss, heapUsed, external, arrayBuffers }).map(([key, bytes]) => [key, Number((bytes / 1024 / 1024).toFixed(2))]));
}

try {
    for (let i = 0; i < 10; i++)
        await cycle(i);
    const baseline = { rooms: 0, memoryMiB: memory(), resources: rooms.resources(), processResources: process.getActiveResourcesInfo() };
    const samples = [baseline];
    for (let i = 1; i <= count; i++) {
        await cycle(i);
        if (i % 50 === 0 || i === count)
            samples.push({ rooms: i, memoryMiB: memory(), resources: rooms.resources(), processResources: process.getActiveResourcesInfo() });
    }
    rooms.dispose();
    assert.deepEqual(rooms.resources(), { ...empty, timers: 0 });
    console.log(JSON.stringify({ gc: !!global.gc, patternsOnly, warmup: 10, samples, imageCache: sharp.cache(), afterDispose: rooms.resources() }, null, 2));
} finally {
    rooms.dispose();
    await new Promise(resolve => server.close(resolve));
    db.close();
    rmSync(directory, { recursive: true, force: true });
}
