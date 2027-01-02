import assert from "node:assert/strict";
import test from "node:test";
import { createHash } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { createGameRules, GAME_PHASES } from "thousand-game";
import { createRoom } from "../src/server/room.ts";
import { createRoomStore, deckRandom, RETURN_WINDOW } from "../src/server/room-store.ts";
import { createResults } from "../src/server/results.ts";

function action(view) {
    const { phase, actions, hand } = view;
    if (view.handReviewPlayerId !== null) return { kind: "reviewHand", redeal: false };
    if (view.challengePlayerId !== null) return { kind: "challenge", check: false };
    if (view.resignationPlayerId !== null) return { kind: "reviewResignation", resign: false };
    if (phase === GAME_PHASES.CUTTING) return { kind: "cut", count: Math.min(10, actions.maxCutCount) };
    if (phase === GAME_PHASES.BIDDING) return actions.canPass ? { kind: "pass" } : { kind: "raise", amount: actions.nextBid };
    if (phase === GAME_PHASES.EXCHANGING && actions.talonChoices.length) return { kind: "take", index: actions.talonChoices[0] };
    if (phase === GAME_PHASES.EXCHANGING) return { kind: "exchange", transfers: actions.exchangeRecipients.map((recipientId, index) => ({ recipientId, card: hand[index] })) };
    if (phase === GAME_PHASES.CONTRACT) return { kind: "order", amount: actions.minContract };
    if (phase === GAME_PHASES.PLAYING) return { kind: "play", card: actions.marriageMoves[0] ?? actions.legalMoves[0], declareMarriage: actions.marriageMoves.length > 0 };
    return { kind: "start" };
}

for (const count of [2, 3, 4]) {
    test(`Reopen the SQLite journal across every gameplay stage at a ${count}-player table`, t => {
        const directory = mkdtempSync(join(tmpdir(), "thousand-restart-matrix-"));
        const file = join(directory, "rooms.sqlite");
        const digest = value => createHash("sha256").update(value).digest("hex");
        const seed = digest("restart-matrix:" + count);
        const gameId = digest("game:" + count).slice(0, 32);
        const invite = `00000000-0000-0000-0000-00000000000${count}`;
        const rules = createGameRules({ allowRedeal: false, requireTrickBeforeMarriage: false, enableScoreReset: false, enableBolts: false });
        const members = Array.from({ length: count }, (_, index) => ({ owner: index + 1, key: digest("seat:" + index) }));
        const profile = owner => ({ nickname: "Seat" + owner, avatar: "♣" });
        const seats = members.map((_, seat) => seat);
        const deadline = Date.now() + RETURN_WINDOW;
        let db, store, results;
        function openDatabase() {
            db?.close();
            db = new DatabaseSync(file);
            store = createRoomStore(db, profile);
            results = createResults(db);
        }
        t.after(() => { db?.close(); rmSync(directory, { recursive: true, force: true }); });
        openDatabase();

        const header = { invite, seed, gameId, rules, members };
        const lobby = [members[0], ...Array(count - 1).fill(null)];
        store.write({ ...header, members: lobby }, deadline);
        openDatabase();
        const [restoredLobby] = store.load();
        assert.equal(restoredLobby.game, undefined);
        assert.equal(restoredLobby.gameId, gameId);
        assert.deepEqual(restoredLobby.rules, rules);
        assert.deepEqual(restoredLobby.members.map(member => member && ({ owner: member.owner, key: member.key })), lobby);

        store.write(header, deadline);
        const reference = createRoom(rules, { game: deckRandom(seed) }, count, gameId);
        const journal = [];
        const stages = new Set();

        function verify(stage) {
            if (stages.has(stage)) return;
            stages.add(stage);
            const expected = seats.map(seat => reference.read(seat, -1));
            openDatabase();
            const rooms = store.load();
            assert.equal(rooms.length, 1, stage);
            const room = rooms[0];
            assert.equal(room.gameId, gameId, stage);
            assert.equal(room.seed, seed, stage);
            assert.equal(room.count, count, stage);
            assert.equal(room.deadline, deadline, stage);
            assert.deepEqual(room.rules, rules, stage);
            assert.deepEqual(room.members.map(member => ({ owner: member.owner, key: member.key, profile: member.profile, index: member.index })), members.map((member, index) => ({ ...member, profile: profile(member.owner), index })), stage);
            assert.deepEqual(seats.map(seat => room.game.read(seat, -1)), expected, stage);
            assert.equal(room.game.pendingStep()?.delay, reference.pendingStep()?.delay, stage);

            // Every committed command retains its original receipt on the restored controller.
            // Все зафиксированные команды сохраняют исходное подтверждение после восстановления.
            for (const { revision, step } of journal)
                if (step !== null) assert.equal(room.game.move(step.seat, step.move), revision, stage);
            assert.equal(room.game.receiptCount, reference.receiptCount, stage);
            assert.deepEqual(seats.map(seat => room.game.read(seat, -1)), expected, stage);
            assert.deepEqual(db.prepare("SELECT revision, step FROM room_steps WHERE invite=? ORDER BY revision").all(invite).map(row => ({ revision: row.revision, step: JSON.parse(row.step) })), journal, stage);
            for (const view of expected) assert.equal(view.batch, undefined, stage);
        }

        for (let index = 0; index < 20000; index++) {
            const views = seats.map(seat => reference.read(seat, -1));
            const table = views[0].observation;
            if (table.phase === GAME_PHASES.CUTTING) verify("cutting");
            if (table.phase === GAME_PHASES.DEALING && table.deckCount > 0) verify("dealing");
            if (table.phase === GAME_PHASES.BIDDING) verify("bidding");
            if (table.phase === GAME_PHASES.EXCHANGING && views.some(view => view.observation.actions.exchangeRecipients.length)) verify("talon taken and exchange pending");
            if (table.phase === GAME_PHASES.CONTRACT) verify("exchange completed");
            if (table.lastMarriage !== null) verify("marriage declared");
            if (table.phase === GAME_PHASES.PLAYING && table.currentTrick.length > 0) verify("incomplete trick");
            if (table.phase === GAME_PHASES.SCORING && table.lastTrick !== null) verify("last trick");
            if (table.phase === GAME_PHASES.SCORING && table.lastTrick === null && table.roundResult === null) verify("scoring pending");
            if (table.phase === GAME_PHASES.SCORING && table.roundResult !== null) verify("round scored");
            if (reference.finished) {
                verify("finished");
                break;
            }

            let step = null;
            const pending = reference.pendingStep();
            if (pending) pending.advance();
            else {
                const seat = table.handReviewPlayerId ?? table.challengePlayerId ?? table.resignationPlayerId ?? table.currentPlayerId ?? 0;
                const view = views[seat];
                const move = { gameId, revision: view.revision, dealAttempt: view.observation.dealAttempt, commandId: "command-" + index, command: action(view.observation) };
                step = { seat, move };
                assert.equal(reference.move(seat, move), view.revision + 1);
            }
            journal.push({ revision: reference.revision, step });
            const persist = () => store.append(invite, reference.revision, step);
            if (reference.finished) results.room(reference, members.map(member => member.owner), persist);
            else persist();
        }

        assert.deepEqual([...stages].sort(), ["cutting", "dealing", "bidding", "talon taken and exchange pending", "exchange completed", "marriage declared", "incomplete trick", "last trick", "scoring pending", "round scored", "finished"].sort());
        const finished = store.load()[0].game;
        assert(finished.finished);
        const histories = members.map(member => results.history(member.owner));
        assert(histories.every(entries => entries.length === 1 && entries[0].id === gameId));
        const final = journal.at(-1);
        results.room(finished, members.map(member => member.owner), () => store.append(invite, final.revision, final.step));
        assert.deepEqual(members.map(member => results.history(member.owner)), histories);
    });
}
