import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { once, on } from "node:events";
import { WebSocket } from "ws";
import { DUEL_PATH, DUEL_VERSION } from "../src/multiplayer/protocol.ts";
import { attachRooms } from "../src/server/rooms.ts";
import { DatabaseSync } from "node:sqlite";
import { createGameRules, GAME_PHASES } from "thousand-game";
import { BOT_IDS } from "../src/bots/index.ts";
import { createGameController } from "../src/web/game/controller.ts";
import { createArchiveEntry, getLocalProfile } from "../src/web/game/archive.ts";
import { getAutomaticAction, runAutomaticAction } from "../src/web/game/automation.ts";
import { soloRandom } from "../src/multiplayer/solo.ts";
import { createRoom, execute } from "../src/server/room.ts";
import { createRoomStore, deckRandom } from "../src/server/room-store.ts";
import { createResults } from "../src/server/results.ts";

function choose(view) {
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

function playSolo() {
    const configuration = { playerCount: 2, opponents: [BOT_IDS.at(-1)], rules: {} };
    const game = createGameController(configuration, soloRandom(78, 123));
    const commands = [];
    for (let i = 0; i < 20000; i++) {
        const view = game.getObservation();
        if (view.phase === GAME_PHASES.FINISHED)
            return { replay: { id: game.sessionId, configuration, deck: 78, bots: 123, commands }, entry: createArchiveEntry(game.sessionId, view, game.getBotId) };
        const automatic = getAutomaticAction(view);
        if (automatic) runAutomaticAction(game, automatic);
        else {
            const command = choose(view);
            execute(game, command);
            commands.push(command);
        }
    }
    assert.fail("Unfinished solo game");
}

test("A replay counts only a complete solo game once, including all personal statistics", t => {
    const db = new DatabaseSync(":memory:");
    t.after(() => db.close());
    const results = createResults(db);
    const { replay, entry } = playSolo();
    for (const change of [{ commands: [] }, { commands: replay.commands.slice(0, -1) }, { commands: [...replay.commands, { kind: "start" }] }, { deck: -1 }, { configuration: { ...replay.configuration, opponents: ["missing"] } }])
        assert.throws(() => results.solo(1, { ...replay, ...change }));
    assert.equal(results.history(1).length, 0);
    results.solo(1, replay);
    results.solo(1, replay);
    assert.deepEqual(getLocalProfile(results.history(1)), getLocalProfile([entry]));
    assert.deepEqual(results.history(2), []);

    const room = createRoom({}, soloRandom(37, 3), 3);
    const accounts = [1, undefined, 2];
    assert.throws(() => results.room(room, accounts));
    for (let i = 0; i < 20000 && !room.finished; i++) {
        const step = room.pendingStep();
        if (step) {
            step.advance();
            continue;
        }
        const { observation: table } = room.read(0, -1);
        const seat = table.handReviewPlayerId ?? table.challengePlayerId ?? table.resignationPlayerId ?? table.currentPlayerId ?? 0;
        const { observation, gameId, revision } = room.read(seat, -1);
        room.move(seat, { gameId, revision, dealAttempt: observation.dealAttempt, commandId: String(i), command: choose(observation) });
    }
    assert(room.finished);
    db.exec("CREATE TRIGGER reject_second BEFORE INSERT ON game_results WHEN NEW.owner=2 BEGIN SELECT RAISE(ABORT, 'unavailable'); END");
    assert.throws(() => results.room(room, accounts));
    assert.deepEqual(getLocalProfile(results.history(1)), getLocalProfile([entry]));
    db.exec("DROP TRIGGER reject_second");
    results.room(room, accounts);
    results.room(room, accounts);
    for (const [seat, owner] of [[0, 1], [2, 2]]) {
        const { gameId, observation } = room.read(seat, -1);
        const expected = createArchiveEntry(gameId, observation, () => undefined);
        assert.deepEqual(getLocalProfile(results.history(owner)), getLocalProfile(owner === 1 ? [entry, expected] : [expected]));
        assert.equal(results.history(owner).filter(game => game.mode === "room").length, 1);
    }
    assert.equal(results.history(3).length, 0);
});

test("WebSocket completion credits each authenticated seat across a reconnect", { timeout: 10000 }, async t => {
    const db = new DatabaseSync(":memory:");
    const results = createResults(db);
    const server = createServer();
    const rooms = attachRooms(server, {
        allowed: () => true,
        account: request => {
            const id = request.headers.cookie === "host" ? 11 : request.headers.cookie === "other" ? 22 : 44;
            return { id, profile: { nickname: "User" + id, avatar: "♦" } };
        },
        recordRoom: results.room
    }, () => soloRandom(37, 3));
    t.after(() => {
        rooms.dispose();
        server.close();
        db.close();
    });
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    async function open(cookie) {
        const socket = new WebSocket("ws://127.0.0.1:" + server.address().port + DUEL_PATH, { headers: { cookie } });
        const messages = on(socket, "message", { close: ["close"] });
        await once(socket, "open");
        return {
            socket,
            send: value => socket.send(JSON.stringify({ protocol: DUEL_VERSION, ...value })),
            async next(kind) {
                let message = JSON.parse((await messages.next()).value[0]);
                while (message.kind === "commandResult" && kind !== "commandResult")
                    message = JSON.parse((await messages.next()).value[0]);
                assert.equal(message.kind, kind);
                return message;
            }
        };
    }
    const host = await open("host");
    const guest = await open("guest");
    const other = await open("other");
    host.send({ kind: "create", count: 3, rules: {} });
    await host.next("welcome");
    const { lobby } = await host.next("lobby");
    const invite = lobby.invite.split("=")[1];
    assert.deepEqual(lobby.players[0], { nickname: "User11", avatar: "♦" });
    guest.send({ kind: "join", invite });
    await guest.next("welcome");
    await guest.next("lobby");
    await host.next("lobby");
    other.send({ kind: "join", invite });
    const { token: pinned } = await other.next("welcome");
    t.mock.timers.enable({ apis: ["setTimeout"] });
    const clients = [host, guest, other];
    let disconnected = false;
    for (let i = 0; i < 20000; i++) {
        const views = await Promise.all(clients.map(async client => (await client.next("game")).snapshot));
        const table = views[0].observation;
        if (table.phase === GAME_PHASES.FINISHED) break;
        const action = getAutomaticAction(table);
        if (action === "deal" || action === "continueTrick" || action === "score") {
            if (action === "score" && !disconnected) {
                // A disconnected socket must not remove the owner from the server's transaction.
                // Отключение не должно исключать владельца места из записи итогов.
                const offline = clients.pop();
                offline.socket.terminate();
                await once(offline.socket, "close");
                for (const client of clients) {
                    const { presence } = await client.next("presence");
                    assert.deepEqual(presence.offline, [2]);
                    assert(presence.remainingMs > 0 && presence.remainingMs <= 1800000);
                }
                const resumed = await open("other");
                resumed.send({ kind: "resume", token: pinned });
                await resumed.next("welcome");
                await resumed.next("game");
                for (const client of clients)
                    assert.deepEqual((await client.next("presence")).presence, { offline: [], remainingMs: 0 });
                clients.push(resumed);
                disconnected = true;
            }
            t.mock.timers.tick(10000);
            continue;
        }
        const seat = table.handReviewPlayerId ?? table.challengePlayerId ?? table.resignationPlayerId ?? table.currentPlayerId ?? 0;
        const { observation, gameId, revision } = views[seat];
        clients[seat].send({ kind: "move", move: { gameId, revision, dealAttempt: observation.dealAttempt, commandId: String(i), command: choose(observation) } });
    }
    assert(disconnected);
    assert.equal(results.history(11)[0].humanPlayerId, 0);
    assert.equal(results.history(22)[0].humanPlayerId, 2);
    assert.equal(results.history(11)[0].id, results.history(22)[0].id);
    assert.equal(results.history(44)[0].humanPlayerId, 1);
    assert.deepEqual(results.history(33), []);
});

test("Restoring a room replays automatic steps and receipts, then commits scores and the terminal journal together", t => {
    const db = new DatabaseSync(":memory:");
    t.after(() => db.close());
    const results = createResults(db);
    const store = createRoomStore(db, id => ({ nickname: "Seat" + id, avatar: "♦" }));
    const invite = "a".repeat(36);
    const seed = "d".repeat(64);
    const gameId = "7".repeat(32);
    const rules = createGameRules();
    const owners = [11, 12, 13];
    const members = owners.map(owner => ({ owner, key: String(owner).repeat(32) }));
    store.write({ invite, seed, gameId, rules, members }, Date.now() + 600000);
    let room = createRoom(rules, { game: deckRandom(seed) }, 3, gameId);
    let first, finalStep, checked = false;
    for (let i = 0; i < 20000 && !room.finished; i++) {
        const automatic = room.pendingStep();
        let step = null;
        if (automatic)
            automatic.advance();
        else {
            const { observation: table, revision } = room.read(0, -1);
            const seat = table.handReviewPlayerId ?? table.challengePlayerId ?? table.resignationPlayerId ?? table.currentPlayerId ?? 0;
            const move = { gameId, revision, dealAttempt: table.dealAttempt, commandId: String(i), command: choose(room.read(seat, -1).observation) };
            room.move(seat, move);
            step = { seat, move };
            first ??= step;
        }
        if (room.finished) {
            finalStep = step;
            break;
        }
        store.append(invite, room.revision, step);
        if (!checked && room.read(0, -1).observation.roundHistory.length) {
            const before = owners.map((_, seat) => room.read(seat, -1));
            room = store.load()[0].game;
            room.move(first.seat, first.move);
            assert.deepEqual(owners.map((_, seat) => room.read(seat, -1)), before);
            checked = true;
        }
    }
    assert(checked && room.finished);
    db.exec("CREATE TRIGGER reject_final BEFORE INSERT ON room_steps BEGIN SELECT RAISE(ABORT, 'busy'); END");
    const commitFinal = () => store.append(invite, room.revision, finalStep);
    assert.throws(() => results.room(room, owners, commitFinal));
    for (const owner of owners) assert.deepEqual(results.history(owner), []);
    db.exec("DROP TRIGGER reject_final");
    const recovered = store.load()[0].game;
    recovered.pendingStep().advance();
    assert(recovered.finished);
    assert.deepEqual(recovered.read(0, -1), room.read(0, -1));
    results.room(recovered, owners, commitFinal);
    results.room(recovered, owners, commitFinal);
    for (const owner of owners) assert.equal(results.history(owner).length, 1);
    const terminal = store.load()[0].game;
    assert(terminal.finished);
    assert.deepEqual(terminal.read(0, -1), recovered.read(0, -1));
    assert.equal(terminal.move(first.seat, first.move), first.move.revision + 1);
    store.remove(invite);
    assert.deepEqual(store.load(), []);
    assert.equal(db.prepare("SELECT count(*) AS n FROM room_steps").get().n, 0);
});
