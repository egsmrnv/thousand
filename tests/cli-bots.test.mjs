import assert from "node:assert/strict";
import test from "node:test";

import {
    GAME_PHASES, RANKS, SUITS, createGame, createGameRules, startRound,
    startBidding, passBid, raiseBid, declareContract, getMinContract, getPlayerLegalMoves,
    playCard, getVisibleTalon, getCardId
} from "thousand-game";

import { createBotSession, BOT_IDS } from "../src/bots/index.ts";
import { setupBotGame } from "../src/cli/bot-setup.ts";
import { attachBotSession, getBotSession } from "../src/cli/bot-session.ts";
import { handleBotTurn } from "../src/cli/bot-turn.ts";
import { runCLI } from "../src/cli/controller.ts";
import { runGame } from "../src/cli/game.ts";
import { handleBidding } from "../src/cli/bidding.ts";
import { formatPlayer, formatCard } from "../src/cli/render.ts";
import { messages, setLanguage } from "../src/cli/i18n.ts";
import { dealWithTalon, takeWinningTalon, finishExchange } from "./fixtures.mjs";

// ##############
// CLI integration helpers.
// Вспомогательные функции проверки CLI.
// ##############

function recordScreens(t, answer) {
    let lines = [];
    const screens = [];
    t.mock.method(console, "clear", () => { lines = []; });
    t.mock.method(console, "log", (...args) => lines.push(args.join(" ")));
    const input = {
        async question(prompt) {
            const screen = lines.join("\n");
            screens.push({ prompt, screen });
            return answer(prompt, screen);
        }
    };
    return { input, screens };
}

function seededRandom(seed) {
    let state = seed >>> 0;
    return () => {
        state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
        return state / 2 ** 32;
    };
}

function configsFor(game, humanId = 0) {
    const ids = ["virgo", "ophiuchus", "libra"];
    return game.players.filter(player => player.id !== humanId).map((player, index) => ({
        playerId: player.id, botId: ids[index]
    }));
}

function makePlayingGame(count) {
    const game = takeWinningTalon(count, { allowRedeal: false, allowBidBluff: false });
    const owner = finishExchange(game);
    declareContract(game, owner.id, 100);
    return game;
}

// ##############
// Session and profile tests.
// Проверки сессии и профилей.
// ##############

test("bot session rejects duplicate seats, duplicate identities and invalid players", () => {
    const game = createGame(3);
    assert.throws(() => createBotSession(game, [
        { playerId: 1, botId: "virgo" }, { playerId: 1, botId: "libra" }
    ], () => 0));
    assert.throws(() => createBotSession(game, [
        { playerId: 1, botId: "virgo" }, { playerId: 2, botId: "virgo" }
    ], () => 0));
    assert.throws(() => createBotSession(game, [{ playerId: 99, botId: "virgo" }], () => 0));
    assert.throws(() => createBotSession(game, [{ playerId: 1, botId: "toString" }], () => 0));
});

test("manual selection cannot assign the same identity twice", async t => {
    setLanguage("en");
    t.after(() => setLanguage("en"));
    const answers = ["4", "2", "1", "1", "1", "1"];
    const { input, screens } = recordScreens(t, () => {
        assert.ok(answers.length);
        return answers.shift();
    });
    const game = await setupBotGame(input, createGameRules(), () => 0, () => 0.9);
    assert.ok(game);
    assert.equal(answers.length, 0);
    const session = getBotSession(game);
    assert.equal(session.getBotId(0), undefined);
    assert.deepEqual([1, 2, 3].map(id => session.getBotId(id)), BOT_IDS.slice(0, 3));
    assert.match(screens.at(-1).screen, /Difficulty/);
    assert.match(formatPlayer(1, game), /Aries/);
    setLanguage("ru");
    assert.match(formatPlayer(1, game), /Овен/);
    assert.equal(formatPlayer(0, game), "Игрок 1");
    // (!) A separate Hot Seat game never inherits the identities.
    assert.equal(formatPlayer(1, createGame(3)), "Игрок 2");
});

test("random selection is reproducible and cancellation does not start a game", async t => {
    setLanguage("en");
    t.after(() => setLanguage("en"));
    const answers = ["3", "1", "1", "2", "0"];
    const { input } = recordScreens(t, () => answers.shift());
    const rules = createGameRules();
    const game = await setupBotGame(input, rules, () => 0, () => 0.9);
    assert.deepEqual([1, 2].map(id => getBotSession(game).getBotId(id)), BOT_IDS.slice(0, 2));
    assert.equal(await setupBotGame(input, rules), null);
    assert.equal(answers.length, 0);
});

// ##############
// Memory lifecycle.
// Жизненный цикл памяти.
// ##############

test("only the sending bot remembers transferred cards", () => {
    const game = takeWinningTalon(3, { allowRedeal: false });
    const sender = game.currentPlayerId;
    const other = game.players.find(player => player.id !== sender).id;
    const session = createBotSession(game, [
        { playerId: sender, botId: "virgo" }, { playerId: other, botId: "libra" }
    ], () => 0.9);
    const decision = session.decide(sender, "turn");
    assert.equal(decision.kind, "exchangeCards");
    session.apply(sender, decision);
    assert.deepEqual(session.getMemory(sender).knownOwners, decision.transfers);
    assert.deepEqual(session.getMemory(other).knownOwners, []);
    const snapshot = session.getMemory(sender);
    snapshot.knownOwners[0].card.rank = 999;
    assert.deepEqual(session.getMemory(sender).knownOwners, decision.transfers);
    // (!) A restart can preserve the round number.
    const number = game.roundNumber;
    session.resetMemory();
    assert.equal(session.getMemory(sender).roundNumber, number);
    assert.deepEqual(session.getMemory(sender).knownOwners, []);
});

for (const count of [2, 3, 4]) {
    test(`bot session remembers every public card at a ${count}-player table`, () => {
        const game = makePlayingGame(count);
        const configs = configsFor(game);
        const session = createBotSession(game, configs, seededRandom(123));
        let moves = 0;
        while (game.phase === GAME_PHASES.PLAYING) {
            assert.ok(++moves <= 24);
            const playerId = game.currentPlayerId;
            if (session.getBotId(playerId) !== undefined) {
                const decision = session.decide(playerId, "turn");
                assert.equal(decision.kind, "playCard");
                session.apply(playerId, decision);
            } else {
                const card = getPlayerLegalMoves(game, playerId)[0];
                session.recordPlay(playCard(game, playerId, card));
            }
        }
        assert.equal(game.phase, GAME_PHASES.SCORING);
        const expected = count === 2 ? 22 : 24;
        for (const config of configs) {
            const memory = session.getMemory(config.playerId);
            assert.equal(memory.playedCards.length, expected);
            assert.equal(new Set(memory.playedCards.map(play => getCardId(play.card))).size, expected);
        }
    });
}

// ##############
// Public output and private talon.
// Публичные действия и закрытый прикуп.
// ##############

for (const visible of [false, true]) {
    test(`bot talon selection respects ${visible ? "public" : "private"} visibility`, async t => {
        setLanguage("en");
        t.after(() => setLanguage("en"));
        const game = createGame(2, createGameRules({ alwaysRevealTalon: visible, allowRedeal: false }), () => 0);
        startRound(game);
        dealWithTalon(game);
        startBidding(game);
        while (game.phase === GAME_PHASES.BIDDING)
            passBid(game, game.currentPlayerId);
        const winnerId = game.currentPlayerId;
        const human = game.players.find(player => player.id !== winnerId).id;
        const session = attachBotSession(game, [{ playerId: winnerId, botId: "virgo" }], () => 0.99);
        const { input, screens } = recordScreens(t, () => "");
        assert.equal(await handleBotTurn(input, game, session, winnerId), true);
        const screen = screens[0].screen;
        assert.match(screen, /Virgo/);
        assert.equal(screen.includes(messages.publicTalon), visible);
        assert.equal(getVisibleTalon(game, human).length, visible ? 2 : 0);
        if (!visible) {
            for (const card of game.exchange.selectedTalon)
                assert.ok(!screen.includes(formatCard(card)));
        }
        assert.doesNotMatch(screen, /YOUR HAND/);
        const permitted = new Set(getVisibleTalon(game, human).map(getCardId));
        const allCards = [...game.players.flatMap(p => p.hand), ...game.talon, ...game.secondTalon];
        for (const card of allCards)
            assert.equal(screen.includes(formatCard(card)), permitted.has(getCardId(card)));

        await handleBotTurn(input, game, session, winnerId);
        for (const card of allCards)
            assert.ok(!screens.at(-1).screen.includes(formatCard(card)));
    });
}

test("bot action can be acknowledged with 0 to leave the game", async t => {
    const game = makePlayingGame(2);
    const playerId = game.currentPlayerId;
    const session = attachBotSession(game, [{ playerId, botId: "virgo" }], () => 0.9);
    const { input } = recordScreens(t, () => "0");
    assert.equal(await handleBotTurn(input, game, session, playerId), false);
});

test("a passed bot challenges once before the next bidding action", async t => {
    setLanguage("en");
    t.after(() => setLanguage("en"));
    const game = createGame(3, createGameRules({ allowBidBluff: true, enablePenalties: true }), () => 0);
    startRound(game);
    dealWithTalon(game, [{ suit: SUITS.SPADES, rank: RANKS.TEN }]);
    startBidding(game);
    const passedId = game.currentPlayerId;
    passBid(game, passedId);
    const bidderId = game.currentPlayerId;
    for (let amount = 105; amount <= 125; amount += 5)
        raiseBid(game, game.currentPlayerId, amount);
    assert.equal(game.bidding.challengeOpen, true);

    attachBotSession(game, [
        { playerId: passedId, botId: "cancer" },
        { playerId: bidderId, botId: "leo" }
    ], () => 0);

    const { input, screens } = recordScreens(t, prompt =>
        prompt === messages.botContinuePrompt ? "0" : "2");
    assert.equal(await handleBidding(input, game), false);
    assert.equal(game.phase, GAME_PHASES.BIDDING);
    assert.equal(game.bidding.challengeOpen, false);
    const action = messages.challengedNamed(formatPlayer(passedId, game), formatPlayer(bidderId, game));
    assert.equal(screens.filter(({ screen }) => screen.includes(action)).length, 1);
});

// ##############
// Mixed games.
// Интеграционные сценарии с человеком.
// ##############

for (const [count, lang] of [[2, "en"], [3, "en"], [4, "ru"]]) {
    test(`CLI completes a mixed round for ${count} players in ${lang}`, async t => {
        setLanguage(lang);
        t.after(() => setLanguage("en"));
        const game = createGame(count, createGameRules({
            allowRedeal: false, allowBidBluff: false, enableDangerZone: false
        }), seededRandom(42));
        const session = attachBotSession(game, configsFor(game), seededRandom(321));
        let questions = 0;
        let botActions = 0;
        const { input, screens } = recordScreens(t, (prompt, screen) => {
            assert.ok(++questions < 600, "Mixed round did not finish.");
            if (prompt === messages.botContinuePrompt) {
                botActions++;
                assert.ok(!screen.includes(messages.yourHand(formatPlayer(1, game))));
                for (const player of game.players.filter(player => player.id !== 0 && player.hand.length > 1))
                    assert.ok(!screen.includes(player.hand.map(formatCard).join("  ")));
                return "";
            }
            // (!) Single-human mode must never request a terminal handoff.
            assert.notEqual(prompt, messages.readyPrompt);
            if (prompt === messages.continuePrompt || prompt === messages.returnPrompt)
                return "";
            if (prompt === messages.cutPrompt(game.deck.length - 1)) {
                // Test harness chooses a valid cut. This is not a bot strategy.
                const index = game.deck.findIndex((card, index) =>
                    index < game.deck.length - 1 && card.rank !== RANKS.JACK && card.rank !== RANKS.NINE);
                assert.ok(index >= 0);
                return String(index + 1);
            }
            if (prompt === messages.talonPrompt || prompt === messages.cardPrompt)
                return "1";
            if (prompt === messages.contractPrompt)
                return String(getMinContract(game, game.currentPlayerId));
            if (prompt === messages.selectOption) {
                if (game.phase === GAME_PHASES.SCORING) return "0";
                if (game.phase === GAME_PHASES.BIDDING) return "2";
                return "1";
            }
            assert.fail(`Unexpected prompt: ${prompt}`);
        });
        await runGame(input, game);
        assert.equal(game.phase, GAME_PHASES.SCORING);
        assert.equal(game.roundResult.roundNumber, 1);
        assert.ok(botActions > 0);
        assert.ok(screens.at(-1).screen.includes(messages.roundResults(1)));
        const publicCardCount = game.players.reduce((sum, player) => sum + player.tricksWon, 0) * Math.min(count, 3);
        for (const player of game.players.filter(player => session.getBotId(player.id) !== undefined))
            assert.equal(session.getMemory(player.id).playedCards.length, publicCardCount);
    });
}

test("human DangerZone restart clears every observer and ignores a late trick from the previous attempt", () => {
    const game = takeWinningTalon(3, { enableDangerZone: true, enablePenalties: true });
    const owner = game.currentPlayerId;
    const session = createBotSession(game, configsFor(game, -1), () => 0.9);
    const others = game.players.filter(p => p.id !== owner);
    session.apply(owner, { kind: "exchangeCards", transfers: others.map((p, i) => ({
        recipientId: p.id, card: game.players[owner].hand[i]
    })) });
    declareContract(game, owner, 100);
    const attempt = game.dealAttempt;
    let lastTrick;
    while (game.phase === GAME_PHASES.PLAYING) {
        const player = game.players[game.currentPlayerId];
        const legal = getPlayerLegalMoves(game, player.id);
        const illegal = player.hand.find(card => !legal.includes(card));
        if (lastTrick && illegal) {
            assert.ok(session.getMemory(owner).playedCards.length);
            const penalty = playCard(game, player.id, illegal);
            assert.equal(penalty.outcome, 1);
            assert.equal(player.totalPoints, -100);
            assert.equal(game.roundNumber, 1);
            assert.equal(game.dealerId, 1);
            assert.equal(game.currentPlayerId, 2);
            assert.equal(game.dealAttempt, attempt + 1);
            // Even before explicit event delivery the session must see the new attempt.
            session.recordPlay(lastTrick);
            session.recordPlay(penalty);
            break;
        }
        const result = playCard(game, player.id, legal[0]);
        session.recordPlay(result);
        if (result.completedTrick) lastTrick = result;
    }
    assert.equal(game.phase, GAME_PHASES.CUTTING);
    for (const player of game.players) {
        const memory = session.getMemory(player.id);
        assert.deepEqual([memory.playedCards, memory.voidSuits, memory.knownOwners], [[], [], []]);
    }
});

test("delayed trick uses its own trump across a later marriage and the ace marriage preserves trump", () => {
    const { CLUBS, DIAMONDS, HEARTS, SPADES } = SUITS;
    const game = takeWinningTalon(2, { requireTrickBeforeMarriage: false, allowAceMarriage: true, mustTrump: true });
    const owner = finishExchange(game);
    declareContract(game, owner.id, 100);
    const defender = game.players.find(p => p !== owner);
    const card = (suit, rank) => ({ suit, rank });
    owner.hand = [card(CLUBS, RANKS.KING), card(CLUBS, RANKS.QUEEN), card(HEARTS, RANKS.KING),
        card(HEARTS, RANKS.QUEEN), card(DIAMONDS, RANKS.NINE), ...Object.values(SUITS).map(suit => card(suit, RANKS.ACE))];
    defender.hand = [card(SPADES, RANKS.JACK), card(SPADES, RANKS.NINE), card(HEARTS, RANKS.NINE), card(HEARTS, RANKS.JACK)];
    const session = createBotSession(game, configsFor(game), () => 0.9);
    const id = game.players.find(p => session.getBotId(p.id)).id;
    playCard(game, owner.id, card(CLUBS, RANKS.KING), true);
    session.recordPlay(playCard(game, defender.id, card(SPADES, RANKS.JACK)));
    playCard(game, owner.id, card(DIAMONDS, RANKS.NINE));
    const delayed = playCard(game, defender.id, card(SPADES, RANKS.NINE));
    playCard(game, owner.id, card(HEARTS, RANKS.KING), true);
    assert.equal(game.trump.suit, HEARTS);
    session.recordPlay(delayed);
    const voids = [CLUBS, DIAMONDS].map(suit => ({ playerId: defender.id, suit }));
    assert.deepEqual(session.getMemory(id).voidSuits, voids);
    session.recordPlay(playCard(game, defender.id, card(HEARTS, RANKS.NINE)));
    playCard(game, owner.id, card(HEARTS, RANKS.ACE), true);
    const last = playCard(game, defender.id, card(HEARTS, RANKS.JACK));
    assert.deepEqual(game.trump, { suit: HEARTS, playerId: owner.id });
    assert.equal(last.completedTrick.trumpSuit, HEARTS);
    session.recordPlay(last);
    assert.deepEqual(session.getMemory(id).voidSuits, voids);
});

test("main menu enters mixed setup and returns on cancel", async t => {
    setLanguage("ru");
    t.after(() => setLanguage("en"));
    const answers = ["4", "2", "0", "0"];
    const { input, screens } = recordScreens(t, () => {
        assert.ok(answers.length);
        return answers.shift();
    });
    await runCLI(input);
    assert.ok(screens.some(({ screen }) => screen.includes(messages.botSelection)));
    assert.ok(screens.at(-1).screen.includes(messages.mainMenu));
});

test("the bot's resignation is rendered and its localized name appears on the final scoreboard", async t => {
    setLanguage("ru");
    t.after(() => setLanguage("en"));
    const game = takeWinningTalon(2);
    const owner = finishExchange(game);
    const session = attachBotSession(game, [{ playerId: owner.id, botId: "cancer" }], () => 0);
    const { input, screens } = recordScreens(t, () => "");
    assert.equal(await handleBotTurn(input, game, session, owner.id), true);
    assert.ok(screens.at(-1).screen.includes(messages.contractResigned));
    // Exercise the final screen from the public game loop with a completed game fixture.
    game.phase = GAME_PHASES.FINISHED;
    game.winnerId = owner.id;
    owner.totalPoints = 1000;
    await runGame(input, game);
    assert.ok(screens.at(-1).screen.includes(messages.winner(formatPlayer(owner.id, game))));
});
