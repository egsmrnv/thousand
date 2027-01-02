import test from "node:test";
import assert from "node:assert/strict";
import { once, on } from "node:events";
import { createServer } from "node:http";
import { DatabaseSync } from "node:sqlite";
import { WebSocket } from "ws";
import { createRoomStore, deckRandom, RETURN_WINDOW } from "../src/server/room-store.ts";
import { createResults } from "../src/server/results.ts";
import { createHash } from "node:crypto";
import { createGameRules, GAME_PHASES } from "thousand-game";
import { attachRooms } from "../src/server/rooms.ts";
import { createRoom } from "../src/server/room.ts";
import { DUEL_VERSION, DUEL_PATH } from "../src/multiplayer/protocol.ts";

test("A receipt identifies its original revision even after later steps and ignores object property order", () => {
    const room = createRoom({}, { game: () => .99 });
    const first = room.read(0, -1);
    const seat = first.observation.currentPlayerId;
    const move = { gameId: first.gameId, revision: first.revision, dealAttempt: first.observation.dealAttempt, commandId: "cut", command: { kind: "cut", count: 1 } };
    assert.equal(room.move(seat, move), first.revision + 1);
    room.pendingStep()?.advance();
    const next = room.read(seat, -1);
    assert(next.revision > first.revision + 1);
    assert.equal(room.move(seat, { ...move, command: { count: 1, kind: "cut" } }), first.revision + 1);
    assert.throws(() => room.move(seat, { ...move, command: { kind: "cut", count: 2 } }));
    assert.deepEqual(room.read(seat, -1), next);
});

test("WebSocket returns the accepted revision after losing the response and restarting", { timeout: 5000 }, async t => {
    const db = new DatabaseSync(":memory:");
    const profile = owner => ({ nickname: "Seat" + owner, avatar: "♣" });
    const store = createRoomStore(db, profile);
    const server = createServer();
    let rooms;
    function setup() {
        return attachRooms(server, {
            allowed: () => true,
            account: request => ({ id: Number(request.headers.cookie), profile: profile(Number(request.headers.cookie)) }),
            recordRoom() {},
            store
        });
    }
    rooms = setup();
    t.after(() => { rooms.dispose(); server.close(); db.close(); });
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    async function open(owner, hello) {
        const socket = new WebSocket("ws://127.0.0.1:" + server.address().port + DUEL_PATH, { headers: { cookie: String(owner) } });
        const messages = on(socket, "message", { close: ["close"] });
        await once(socket, "open");
        const send = value => socket.send(JSON.stringify({ protocol: DUEL_VERSION, ...value }));
        async function read(kind) {
            const message = JSON.parse((await messages.next()).value[0]);
            assert.equal(message.kind, kind);
            return message;
        }
        send(hello);
        return { socket, send, read };
    }
    let host = await open(1, { kind: "create", count: 2, rules: {} });
    const hostToken = (await host.read("welcome")).token;
    const invite = (await host.read("lobby")).lobby.invite.split("=")[1];
    let guest = await open(2, { kind: "join", invite });
    const guestToken = (await guest.read("welcome")).token;
    const clients = [host, guest];
    const [before] = await Promise.all(clients.map(async client => (await client.read("game")).snapshot));
    const seat = before.observation.currentPlayerId;
    const move = { gameId: before.gameId, revision: before.revision, dealAttempt: before.observation.dealAttempt, commandId: "first-cut", command: { kind: "cut", count: 1 } };
    const rejected = { ...move, commandId: "rejected-cut", command: { kind: "cut", count: 0 } };
    clients[seat].send({ kind: "move", move: rejected });
    assert.deepEqual(await clients[seat].read("commandResult"), { protocol: DUEL_VERSION, kind: "commandResult", gameId: move.gameId, commandId: rejected.commandId, accepted: false, currentRevision: before.revision });
    clients[seat].send({ kind: "move", move: { ...move, commandId: rejected.commandId } });
    assert.equal((await clients[seat].read("commandResult")).accepted, false);
    clients[seat].send({ kind: "move", move });
    const [after] = await Promise.all(clients.map(async client => (await client.read("game")).snapshot));
    // The sender loses its response; a different player has already observed the committed move.
    assert.equal(after.revision, before.revision + 1);
    rooms.dispose();
    rooms = setup();
    host = await open(1, { kind: "resume", token: hostToken });
    await host.read("welcome");
    const hostSnapshot = (await host.read("game")).snapshot;
    guest = await open(2, { kind: "resume", token: guestToken });
    await guest.read("welcome");
    const guestSnapshot = (await guest.read("game")).snapshot;
    await host.read("presence");
    const restored = [host, guest][seat];
    const latest = [hostSnapshot, guestSnapshot][seat];
    assert.equal(latest.revision, after.revision);
    assert.equal(latest.batch, undefined);
    restored.send({ kind: "move", move: { ...move, commandId: rejected.commandId } });
    assert.equal((await restored.read("commandResult")).accepted, false);
    restored.send({ kind: "move", move });
    assert.deepEqual(await restored.read("commandResult"), { protocol: DUEL_VERSION, kind: "commandResult", gameId: move.gameId, commandId: move.commandId, accepted: true, revision: after.revision, currentRevision: latest.revision });
    restored.send({ kind: "move", move: { ...move, command: { kind: "cut", count: 2 } } });
    assert.deepEqual(await restored.read("commandResult"), { protocol: DUEL_VERSION, kind: "commandResult", gameId: move.gameId, commandId: move.commandId, accepted: false, currentRevision: latest.revision });
    assert.equal(db.prepare("SELECT count(*) AS n FROM room_steps").get().n, 1);
});

async function networkFixture(t) {
    const db = new DatabaseSync(":memory:");
    const profile = owner => ({ nickname: "Seat" + owner, avatar: "♣" });
    const store = createRoomStore(db, profile);
    const results = createResults(db);
    const server = createServer();
    let rooms;
    function restart() {
        rooms?.dispose();
        rooms = attachRooms(server, {
            allowed: () => true,
            account: request => ({ id: Number(request.headers.cookie), profile: profile(Number(request.headers.cookie)) }),
            recordRoom: results.room,
            store
        });
        return rooms;
    }
    restart();
    t.after(() => { rooms.dispose(); server.close(); db.close(); });
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    async function open(owner, hello) {
        const socket = new WebSocket("ws://127.0.0.1:" + server.address().port + DUEL_PATH, { headers: { cookie: String(owner) } });
        const messages = on(socket, "message", { close: ["close"] });
        const frames = [];
        socket.on("message", frame => frames.push(JSON.parse(frame)));
        await once(socket, "open");
        function send(body) { socket.send(JSON.stringify({ protocol: DUEL_VERSION, ...body })); }
        async function read(kind) {
            const message = JSON.parse((await messages.next()).value[0]);
            assert.equal(message.kind, kind);
            return message;
        }
        send(hello);
        return { socket, send, read, frames };
    }
    return { db, store, results, restart, open, get rooms() { return rooms; } };
}

async function waitFor(check) {
    for (let i = 0; i < 1000; i++) {
        if (check()) return;
        await new Promise(resolve => setImmediate(resolve));
    }
    assert.fail("Server did not handle the request.");
}

async function joinPair(open) {
    const host = await open(1, { kind: "create", count: 2, rules: {} });
    const token = (await host.read("welcome")).token;
    const { lobby } = await host.read("lobby");
    const guest = await open(2, { kind: "join", invite: lobby.invite.split("=")[1] });
    const guestToken = (await guest.read("welcome")).token;
    const clients = [host, guest];
    const tokens = [token, guestToken];
    const snapshots = await Promise.all(clients.map(async client => (await client.read("game")).snapshot));
    return { clients, tokens, snapshots };
}

async function resumePair(open, tokens) {
    const host = await open(1, { kind: "resume", token: tokens[0] });
    await host.read("welcome");
    const hostSnapshot = (await host.read("game")).snapshot;
    const guest = await open(2, { kind: "resume", token: tokens[1] });
    await guest.read("welcome");
    const guestSnapshot = (await guest.read("game")).snapshot;
    if (hostSnapshot.observation.phase !== GAME_PHASES.FINISHED)
        await host.read("presence");
    return { clients: [host, guest], snapshots: [hostSnapshot, guestSnapshot] };
}

for (const crash of [false, true]) {
    test(crash ? "Failure before commit and restart leave the move unapplied" : "A failed SQLite write retries the record only and withholds snapshots and receipts", { timeout: 7000 }, async t => {
        const env = await networkFixture(t);
        let { clients, tokens, snapshots } = await joinPair(env.open);
        const before = snapshots[0];
        const seat = before.observation.currentPlayerId;
        const move = { gameId: before.gameId, revision: before.revision, dealAttempt: before.observation.dealAttempt, commandId: "sqlite-cut", command: { kind: "cut", count: 1 } };
        t.mock.timers.enable({ apis: ["setTimeout"] });
        env.db.exec("CREATE TRIGGER fail_step BEFORE INSERT ON room_steps BEGIN SELECT RAISE(ABORT, 'temporary write failure'); END");
        const timers = env.rooms.resources().timers;
        const frames = clients.map(client => client.frames.length);
        clients[seat].send({ kind: "move", move });
        await waitFor(() => env.rooms.resources().timers > timers);
        assert.deepEqual(clients.map(client => client.frames.length), frames);
        assert.equal(env.store.load()[0].game.revision, before.revision);
        assert.deepEqual(env.rooms.resources().receipts, 1);
        env.db.exec("DROP TRIGGER fail_step");
        if (crash) {
            env.restart();
            ({ clients, snapshots } = await resumePair(env.open, tokens));
            for (const [index, snapshot] of snapshots.entries()) {
                assert.equal(snapshot.revision, before.revision);
                assert.equal(snapshot.batch, undefined);
                assert.equal(snapshot.observation.playerId, index);
            }
            assert.equal(env.rooms.resources().receipts, 0);
            clients[seat].send({ kind: "move", move });
        } else
            t.mock.timers.tick(5000);

        const updated = await Promise.all(clients.map(async client => (await client.read("game")).snapshot));
        assert.equal(updated[0].revision, before.revision + 1);
        const receipt = await clients[seat].read("commandResult");
        assert.equal(receipt.accepted, true);
        assert.equal(receipt.revision, updated[0].revision);
        clients[seat].send({ kind: "move", move });
        assert.deepEqual(await clients[seat].read("commandResult"), receipt);
        assert.equal(env.db.prepare("SELECT count(*) AS n FROM room_steps").get().n, 1);
    });
}

function chooseMove(view) {
    const { phase, actions, hand } = view;
    if (view.handReviewPlayerId !== null) return { kind: "reviewHand", redeal: false };
    if (view.challengePlayerId !== null) return { kind: "challenge", check: false };
    if (view.resignationPlayerId !== null) return { kind: "reviewResignation", resign: false };
    if (phase === GAME_PHASES.CUTTING) return { kind: "cut", count: 10 };
    if (phase === GAME_PHASES.BIDDING) return { kind: "pass" };
    if (phase === GAME_PHASES.EXCHANGING && actions.talonChoices.length) return { kind: "take", index: 0 };
    if (phase === GAME_PHASES.EXCHANGING) return { kind: "exchange", transfers: actions.exchangeRecipients.map((recipientId, i) => ({ recipientId, card: hand[i] })) };
    if (phase === GAME_PHASES.CONTRACT) return { kind: "order", amount: actions.minContract };
    if (phase === GAME_PHASES.PLAYING) return { kind: "play", card: actions.marriageMoves[0] ?? actions.legalMoves[0], declareMarriage: actions.marriageMoves.length > 0 };
    return { kind: "start" };
}

test("The final step, result and receipts survive a restart without reserving the nickname of another game", { timeout: 7000 }, async t => {
    const env = await networkFixture(t);
    t.mock.timers.enable({ apis: ["setTimeout", "Date"], now: 1000 });
    const invite = "b".repeat(36);
    const seed = "c".repeat(64);
    const gameId = "d".repeat(32);
    const rules = createGameRules();
    const tokens = ["first-terminal", "second-terminal"];
    const members = tokens.map((token, index) => ({ owner: index + 1, key: createHash("sha256").update(token).digest("hex") }));
    env.store.write({ invite, gameId, seed, rules, members }, Date.now() + RETURN_WINDOW);
    const game = createRoom(rules, { game: deckRandom(seed) }, 2, gameId);
    let latestMove;
    for (let i = 0; i < 20000 && !game.finished; i++) {
        const pending = game.pendingStep();
        let step = null;
        if (pending)
            pending.advance();
        else {
            const { observation: view, revision } = game.read(0, -1);
            const seat = view.handReviewPlayerId ?? view.challengePlayerId ?? view.resignationPlayerId ?? view.currentPlayerId ?? 0;
            const move = { gameId, revision, dealAttempt: view.dealAttempt, commandId: String(i), command: chooseMove(game.read(seat, -1).observation) };
            game.move(seat, move);
            step = latestMove = { seat, move };
        }
        if (!game.finished)
            env.store.append(invite, game.revision, step);
    }
    assert(game.finished && latestMove);
    const previous = env.store.load()[0].game;
    assert.equal(previous.revision, game.revision - 1);
    env.db.exec("CREATE TRIGGER fail_result BEFORE INSERT ON game_results WHEN NEW.owner=2 BEGIN SELECT RAISE(ABORT, 'temporary write failure'); END");
    env.restart();
    const first = await resumePair(env.open, tokens);
    const frames = first.clients.map(client => client.frames.length);
    t.mock.timers.tick(5000);
    assert.equal(env.rooms.active.size, 2);
    assert(env.rooms.activeRoom(1));
    assert.equal(env.store.load()[0].game.finished, false);
    assert.deepEqual(env.results.history(1), []);
    assert.deepEqual(env.results.history(2), []);
    assert.deepEqual(first.clients.map(client => client.frames.length), frames);
    env.db.exec("DROP TRIGGER fail_result");
    t.mock.timers.tick(5000);
    const finished = await Promise.all(first.clients.map(async client => (await client.read("game")).snapshot));
    assert.equal(env.rooms.active.size, 0);
    assert.equal(env.rooms.activeRoom(1), undefined);
    assert.equal(env.results.history(1).length, 1);
    assert.equal(env.results.history(2).length, 1);
    for (const [seat, view] of finished.entries()) {
        const { profiles, ...observation } = view.observation;
        assert.deepEqual(observation, game.read(seat, -1).observation);
    }
    const newer = await env.open(1, { kind: "create", count: 2, rules: {} });
    const newerToken = (await newer.read("welcome")).token;
    await newer.read("lobby");

    env.restart();
    assert.equal(env.rooms.active.size, 1);
    const restored = await resumePair(env.open, tokens);
    for (const [seat, view] of restored.snapshots.entries()) {
        const { batch, ...expected } = finished[seat];
        assert.deepEqual(view, expected);
    }
    const { seat, move } = latestMove;
    restored.clients[seat].send({ kind: "move", move });
    assert.deepEqual(await restored.clients[seat].read("commandResult"), { protocol: DUEL_VERSION, kind: "commandResult", gameId, commandId: move.commandId, accepted: true, revision: move.revision + 1, currentRevision: game.revision });

    restored.clients[0].send({ kind: "leave" });
    assert.equal((await restored.clients[0].read("error")).reason, "closed");
    assert.equal(env.rooms.active.size, 1);
    env.restart();
    assert.equal(env.rooms.active.size, 1);
    assert.equal((await (await env.open(1, { kind: "resume", token: tokens[0] })).read("error")).reason, "closed");
    const activeHost = await env.open(1, { kind: "resume", token: newerToken });
    await activeHost.read("welcome");
    await activeHost.read("lobby");
    const terminalGuest = await env.open(2, { kind: "resume", token: tokens[1] });
    await terminalGuest.read("welcome");
    assert.equal((await terminalGuest.read("game")).snapshot.revision, game.revision);
    terminalGuest.send({ kind: "leave" });
    assert.equal((await terminalGuest.read("error")).reason, "closed");
    assert.equal(env.db.prepare("SELECT count(*) AS n FROM room_steps").get().n, 0);
    assert.equal(env.rooms.resources().controllers, 0);
    assert.equal(env.rooms.resources().receipts, 0);
    for (const owner of [1, 2]) assert.equal(env.results.history(owner).length, 1);
});
