import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { once, on } from "node:events";
import { createRoom } from "../src/server/room.ts";
import sharp from "sharp";
import { WebSocket } from "ws";
import { attachRooms } from "../src/server/rooms.ts";
import { DUEL_VERSION, DUEL_PATH } from "../src/multiplayer/protocol.ts";
import { GAME_PHASES, getCardId, findMarriages, findAceMarriage } from "thousand-game";
import { createRoomControllers } from "../src/web/game/controller.ts";

function openDuel() {
    const seats = createRoomControllers(2, {}, { game: () => .99 });
    seats[0].start();
    const cutter = seats[0].getObservation().currentPlayerId;
    seats[cutter].cut(1);
    seats[0].deal();
    return seats;
}

test("Two seats share a deal but cannot see or act on each other's hand", () => {
    const seats = openDuel();
    const hands = seats.map(seat => seat.getObservation());
    assert.deepEqual(hands.map(hand => hand.playerId), [0, 1]);
    assert.deepEqual(hands.map(hand => hand.hand.length), [10, 10]);
    assert.equal(new Set(hands.flatMap(hand => hand.hand.map(getCardId))).size, 20);
    const first = hands[0].handReviewPlayerId;
    const cursor = seats[0].getEventCursor();
    assert.throws(() => seats[1 - first].reviewHand(false));
    assert.deepEqual(seats.map(seat => seat.getObservation()), hands);
    assert.equal(seats[1].getEventCursor(), cursor);
    seats[first].reviewHand(false);
    assert.equal(seats[0].getEventCursor(), cursor);
    const update = seats[1 - first].reviewHand(false);
    assert.equal(update.observation.playerId, 1 - first);
    assert.equal(update.observation.phase, GAME_PHASES.BIDDING);
    seats[update.observation.currentPlayerId].pass();
    const bidder = seats[0].getObservation().currentPlayerId;
    const talon = seats[bidder].take(0);
    assert.equal(talon.observation.playerId, bidder);
    assert.equal(talon.observation.visibleTalon.length, 2);
    assert.deepEqual(seats[1 - bidder].getObservation().visibleTalon, []);
    assert.deepEqual(talon.observation, seats[bidder].getObservation());
});

test("Room rejects stale, repeated, malformed and out-of-turn input without advancing the game", () => {
    const room = createRoom({}, { game: () => .99 });
    const first = room.read(0, -1);
    const player = first.observation.currentPlayerId;
    const move = { gameId: first.gameId, revision: first.revision, dealAttempt: first.observation.dealAttempt, commandId: "test-cut", command: { kind: "cut", count: 1 } };
    assert.throws(() => room.move(1 - player, move));
    for (const change of [{ gameId: "unknown" }, { revision: 0 }, { dealAttempt: -1 }, { command: { kind: "deal" } }, { command: { kind: "cut", count: 1, playerId: 1 } }, { command: { kind: "cut", count: "1" } }])
        assert.throws(() => room.move(player, { ...move, ...change }));
    assert.deepEqual(room.read(0, -1), first);
    room.move(player, move);
    const after = room.read(0, first.revision);
    assert.equal(after.batch.sequence, first.cursor + 1);
    room.move(player, move);
    assert.throws(() => room.move(player, { ...move, command: { kind: "cut", count: 2 } }));
    assert.throws(() => room.move(player, { ...move, commandId: "later" }));
    assert.deepEqual(room.read(0, first.revision), after);
    assert.equal(room.read(0, -1).batch, undefined);
});

test("A two-human game reaches victory with independent histories and one score per round", () => {
    let seed = 115;
    const game = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32);
    const room = createRoom({}, { game });
    const pairs = [[], []];
    let rounds = 0;
    for (let i = 0; i < 12000 && !room.finished; i++) {
        const step = room.pendingStep();
        if (step) {
            const revision = room.revision;
            step.advance();
            step.advance();
            assert.equal(room.revision, revision + 1);
            continue;
        }

        const { observation: table } = room.read(0, -1);
        const player = table.handReviewPlayerId ?? table.challengePlayerId ?? table.resignationPlayerId ?? table.currentPlayerId ?? 0;
        const { observation: view, revision, gameId } = room.read(player, -1);
        const { actions, hand, phase } = view;
        assert.equal(view.playerId, player);
        let command;
        if (view.handReviewPlayerId !== null) command = { kind: "reviewHand", redeal: false };
        else if (view.challengePlayerId !== null) command = { kind: "challenge", check: false };
        else if (view.resignationPlayerId !== null) command = { kind: "reviewResignation", resign: false };
        else if (phase === GAME_PHASES.CUTTING) command = { kind: "cut", count: 10 };
        else if (phase === GAME_PHASES.BIDDING) command = { kind: "pass" };
        else if (phase === GAME_PHASES.EXCHANGING && actions.talonChoices.length) command = { kind: "take", index: i % 2 };
        else if (phase === GAME_PHASES.EXCHANGING) command = { kind: "exchange", transfers: [{ recipientId: 1 - player, card: hand[0] }] };
        else if (phase === GAME_PHASES.CONTRACT) command = { kind: "order", amount: actions.minContract };
        else if (phase === GAME_PHASES.PLAYING) {
            const card = actions.marriageMoves[0] ?? actions.legalMoves[0];
            command = { kind: "play", card, declareMarriage: actions.marriageMoves.length > 0 };
        } else if (phase === GAME_PHASES.SCORING) {
            rounds++;
            for (const seat of [0, 1]) {
                const history = room.read(seat, -1).observation.roundHistory;
                assert.equal(history.length, rounds);
                assert.deepEqual(history.at(-1).ownMarriages.map(pair => pair.kind), pairs[seat]);
            }
            command = { kind: "start" };
        } else assert.fail("Unexpected phase " + phase);

        room.move(player, { gameId, revision, dealAttempt: view.dealAttempt, commandId: String(i), command });
        if (command.kind === "take" || command.kind === "exchange") {
            const seat = command.kind === "take" ? player : 1 - player;
            const cards = room.read(seat, -1).observation.hand;
            pairs[seat] = findMarriages(cards);
            if (findAceMarriage(cards)) pairs[seat].push("ace");
        }
    }

    assert(room.finished);
    const [host, guest] = [0, 1].map(seat => room.read(seat, -1).observation);
    assert.equal(host.winnerId, guest.winnerId);
    assert.equal(host.roundHistory.length, rounds + 1);
    assert.deepEqual(host.players, guest.players);
    assert(guest.roundHistory.some((round, index) => JSON.stringify(round.ownMarriages) !== JSON.stringify(host.roundHistory[index].ownMarriages)));
});

test("WebSocket invitations assign private seats, resume a session and expire on exit", { timeout: 8000 }, async t => {
    t.mock.timers.enable({ apis: ["Date", "setTimeout"], now: 1000 });
    const server = createServer();
    const accounts = new Map(["Host", "Second", "Третий", "Extra"].map((nickname, id) => [nickname === "Третий" ? "third" : nickname, { id: id + 1, profile: { nickname, avatar: "♠" } }]));
    const sockets = attachRooms(server, {
        allowed: request => request.headers.origin === origin,
        account: request => accounts.get(request.headers.cookie)
    });
    t.after(() => {
        sockets.dispose();
        server.close();
    });
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    const origin = "http://127.0.0.1:" + server.address().port;
    const url = origin.replace("http:", "ws:") + DUEL_PATH;
    async function connect(data, cookie = "Host") {
        const socket = new WebSocket(url, { origin, headers: { cookie } });
        const messages = on(socket, "message", { close: ["close"] });
        await once(socket, "open");
        function send(value) {
            socket.send(JSON.stringify({ protocol: DUEL_VERSION, ...value }));
        }
        async function read(kind) {
            const message = JSON.parse((await messages.next()).value[0]);
            assert.equal(message.protocol, DUEL_VERSION);
            assert.equal(message.kind, kind);
            return message;
        }
        send(data);
        return { send, read, disconnect: () => socket.terminate() };
    }
    async function rejected(data, reason, cookie) {
        const connection = await connect(data, cookie);
        assert.equal((await connection.read("error")).reason, reason);
    }

    await assert.rejects(once(new WebSocket(url, { origin: "https://example.org" }), "open"));
    const create = { kind: "create", count: 3, rules: { allowRedeal: false } };
    await rejected(create, "auth", "anonymous");
    await rejected({ ...create, nickname: "Guest", avatar: "♠", account: false }, "auth", "anonymous");
    for (const change of [{ protocol: 0 }, { count: 1 }, { count: 5 }, { avatar: "yandex" }, { account: true }, { rules: { allowRedeal: "no" } }])
        await rejected({ ...create, ...change }, "invalid");
    await rejected({ kind: "resume", token: "unknown" }, "closed");

    const host = await connect(create);
    const welcome = await host.read("welcome");
    const token = welcome.token;
    const initial = { revision: 0, background: "personal", allowed: false };
    assert.deepEqual(welcome.appearance, initial);
    const lobby = (await host.read("lobby")).lobby;
    const invite = lobby.invite.split("#room=")[1];
    assert(invite && !lobby.invite.includes(token));
    assert.deepEqual(lobby.players, [{ nickname: "Host", avatar: "♠" }, null, null]);
    await rejected({ kind: "resume", token: invite }, "closed");
    const join = { kind: "join", invite };
    await rejected(join, "auth", "anonymous");
    await rejected(join, "taken", "Host");
    await rejected({ ...join, nickname: "Reserved" }, "invalid", "Second");
    const guest = await connect(join, "Second");
    const guestToken = (await guest.read("welcome")).token;
    assert.notEqual(guestToken, token);
    assert.equal((await guest.read("lobby")).lobby.seat, 1);
    assert.equal((await host.read("lobby")).lobby.players[1].nickname, "Second");
    const last = await connect(join, "third");
    const lastToken = (await last.read("welcome")).token;
    const clients = [host, guest, last];
    const views = await Promise.all(clients.map(async client => (await client.read("game")).snapshot));
    const { gameId, revision, observation } = views[0];
    for (const [seat, view] of views.entries()) {
        assert.equal(view.observation.playerId, seat);
        assert.equal(view.observation.rules.allowRedeal, false);
        assert.equal(view.gameId, gameId);
        assert.equal(view.batch, undefined);
        for (const key of [token, guestToken, lastToken])
            assert(!JSON.stringify(view).includes(key));
    }
    await rejected(join, "closed", "Extra");

    const change = { kind: "setTableBackground", gameId, revision: 0, background: "jade" };
    const allow = { kind: "setBackgroundPermission", gameId, revision: 0, allowed: true };
    async function refused(client, input, expected) {
        client.send(input);
        const message = await client.read("appearance");
        assert.equal(message.rejected, true);
        assert.deepEqual(message.appearance, expected);
    }
    async function accepted(client, input, expected) {
        client.send(input);
        for (const participant of clients) {
            const message = await participant.read("appearance");
            assert(!message.rejected);
            assert.deepEqual(message.appearance, expected);
        }
    }
    const file = await sharp({ create: { width: 640, height: 360, channels: 3, background: "#4c82b2" } }).withMetadata().jpeg().toBuffer();
    const upload = { kind: "uploadBackground", gameId, revision: 0, jpeg: file.toString("base64") };
    await refused(guest, upload, initial);
    await refused(host, { ...upload, jpeg: Buffer.from("<svg/>").toString("base64") }, initial);
    await refused(guest, change, initial);
    await refused(guest, allow, initial);
    for (const invalid of [{ ...change, background: "https://example.org" }, { ...change, gameId: "other" }, { ...change, seat: 0 }, { ...allow, allowed: 1 }, { ...change, revision: "0" }])
        await refused(host, invalid, initial);
    const enabled = { ...initial, revision: 1, allowed: true };
    await accepted(host, allow, enabled);
    const chosen = { ...enabled, revision: 2, background: "jade" };
    await accepted(guest, { ...change, revision: 1 }, chosen);
    await refused(last, { ...change, revision: 1, background: "wine" }, chosen);
    const locked = { ...chosen, revision: 3, allowed: false };
    await accepted(host, { ...allow, revision: 2, allowed: false }, locked);
    await refused(guest, { ...change, revision: 3, background: "wine" }, locked);
    await refused(guest, { ...upload, revision: 3 }, locked);
    await refused(host, { ...change, revision: 3, background: "uploaded" }, locked);
    t.mock.timers.tick(5000);
    host.send({ ...upload, revision: 3 });
    const finalStyle = (await host.read("appearance")).appearance;
    assert.equal(finalStyle.revision, 4);
    assert.equal(finalStyle.background, "uploaded");
    assert.notEqual(finalStyle.jpeg, upload.jpeg);
    const info = await sharp(Buffer.from(finalStyle.jpeg, "base64")).metadata();
    assert.equal(info.width, 640);
    assert.equal(info.exif, undefined);
    for (const recipient of [guest, last])
        assert.deepEqual((await recipient.read("appearance")).appearance, finalStyle);
    await refused(host, { ...upload, revision: 4 }, { revision: 4, background: "uploaded", allowed: false });
    const move = { kind: "move", move: { gameId, revision, dealAttempt: observation.dealAttempt, commandId: "cut", command: { kind: "cut", count: 2 } } };
    const other = (observation.currentPlayerId + 1) % clients.length;
    clients[other].send(move);
    assert.deepEqual(await clients[other].read("commandResult"), { protocol: DUEL_VERSION, kind: "commandResult", gameId, commandId: "cut", accepted: false, currentRevision: revision });
    clients[observation.currentPlayerId].send(move);
    for (const client of clients)
        assert.equal((await client.read("game")).snapshot.revision, revision + 1);
    assert.deepEqual(await clients[observation.currentPlayerId].read("commandResult"), { protocol: DUEL_VERSION, kind: "commandResult", gameId, commandId: "cut", accepted: true, revision: revision + 1, currentRevision: revision + 1 });

    await rejected({ kind: "resume", token: guestToken }, "auth", "anonymous");
    await rejected({ kind: "resume", token: guestToken }, "auth", "Extra");
    const reconnect = await connect({ kind: "resume", token: guestToken }, "Second");
    assert.equal((await guest.read("error")).reason, "replaced");
    const resumedWelcome = await reconnect.read("welcome");
    assert.equal(resumedWelcome.token, guestToken);
    assert.deepEqual(resumedWelcome.appearance, finalStyle);
    const resumed = (await reconnect.read("game")).snapshot;
    assert.equal(resumed.observation.playerId, 1);
    assert.equal(resumed.revision, revision + 1);
    assert.equal(resumed.batch, undefined);
    accounts.delete("Second");
    reconnect.send({ kind: "leave" });
    assert.equal((await reconnect.read("error")).reason, "auth");
    for (const client of [host, last])
        assert.deepEqual((await client.read("presence")).presence.offline, [1]);
    assert.equal(sockets.active.size, 3);
    host.send({ kind: "leave" });
    assert.equal((await last.read("error")).reason, "closed");
    assert.equal(sockets.active.size, 0);
    await rejected({ kind: "resume", token: guestToken }, "closed");

    await t.test("Several lost seats share one deadline through a partial transfer and room expiry", async () => {
        const waiting = await connect({ ...create, count: 4 });
        assert.deepEqual((await waiting.read("welcome")).appearance, initial);
        const { lobby } = await waiting.read("lobby");
        const join = { kind: "join", invite: lobby.invite.split("=")[1] };
        const one = await connect(join, "Extra");
        const key = (await one.read("welcome")).token;
        await one.read("lobby");
        await waiting.read("lobby");
        const two = await connect(join, "third");
        await two.read("welcome");
        for (const client of [waiting, one, two]) await client.read("lobby");

        one.disconnect();
        assert.deepEqual((await waiting.read("presence")).presence, { offline: [1], remainingMs: 1800000 });
        t.mock.timers.tick(65000);
        two.disconnect();
        assert.deepEqual((await waiting.read("presence")).presence, { offline: [1, 2], remainingMs: 1735000 });
        const { ticket } = sockets.activeRoom(accounts.get("Extra").id);
        await rejected({ kind: "transfer", ticket, seat: 2 }, "invalid", "Extra");
        const transfer = await connect({ kind: "transfer", ticket }, "Extra");
        const welcome = await transfer.read("welcome");
        assert.notEqual(welcome.token, key);
        assert.deepEqual(welcome.presence, { offline: [2], remainingMs: 1735000 });
        assert.deepEqual((await waiting.read("presence")).presence, welcome.presence);
        for (const client of [waiting, transfer]) await client.read("lobby");
        t.mock.timers.tick(1734999);
        assert(sockets.activeRoom(accounts.get("Extra").id));
        t.mock.timers.tick(1);
        for (const client of [waiting, transfer])
            assert.equal((await client.read("error")).reason, "closed");
        assert.equal(sockets.activeRoom(accounts.get("Extra").id), undefined);
        assert.equal(sockets.active.size, 0);
    });
});

for (const count of [3, 4]) {
    test(`Human table with ${count} seats deals, trades two cards and scores for everyone`, () => {
        let seed = count;
        const game = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32);
        const room = createRoom({}, { game }, count);
        let exchanged = false;
        for (let i = 0; i < 140; i++) {
            const step = room.pendingStep();
            if (step) {
                step.advance();
                continue;
            }

            const { observation: table } = room.read(0, -1);
            assert.equal(table.players.length, count);
            if (table.roundResult) {
                assert(exchanged);
                for (let seat = 0; seat < count; seat++)
                    assert.deepEqual(room.read(seat, -1).observation.roundResult, table.roundResult);
                return;
            }

            const player = table.handReviewPlayerId ?? table.resignationPlayerId ?? table.currentPlayerId;
            const { observation: view, revision, gameId } = room.read(player, -1);
            const { actions, hand, phase } = view;
            assert.equal(view.playerId, player);
            let command;
            if (view.handReviewPlayerId !== null) command = { kind: "reviewHand", redeal: false };
            else if (view.resignationPlayerId !== null) command = { kind: "reviewResignation", resign: false };
            else if (phase === GAME_PHASES.CUTTING) command = { kind: "cut", count: 10 };
            else if (phase === GAME_PHASES.BIDDING) command = { kind: "pass" };
            else if (phase === GAME_PHASES.EXCHANGING && actions.talonChoices.length) command = { kind: "take", index: 0 };
            else if (phase === GAME_PHASES.EXCHANGING) {
                assert.equal(actions.exchangeRecipients.length, 2);
                command = { kind: "exchange", transfers: actions.exchangeRecipients.map((recipientId, index) => ({ recipientId, card: hand[index] })) };
                exchanged = true;
            } else if (phase === GAME_PHASES.CONTRACT) command = { kind: "order", amount: actions.minContract };
            else if (phase === GAME_PHASES.PLAYING) command = { kind: "play", card: actions.legalMoves[0], declareMarriage: false };
            else assert.fail("Unexpected phase " + phase);
            room.move(player, { gameId, revision, dealAttempt: view.dealAttempt, commandId: String(i), command });
        }
        assert.fail("No score");
    });
}
