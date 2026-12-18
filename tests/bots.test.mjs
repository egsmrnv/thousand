import assert from "node:assert/strict";
import test from "node:test";

import {
    GAME_PHASES,
    createGame,
    createGameRules,
    startRound,
    startBidding,
    raiseBid,
    passBid,
    declareContract,
    getActivePlayers,
    getPlayerLegalMoves,
    playCard
} from "thousand-game";

import {
    BOT_IDS,
    BOT_PROFILES,
    BOT_DIFFICULTIES,
    getBotProfile,
    getBotName,
    getBotSymbol,
    pickBotIds,
    createPlayerObservation
} from "../src/bots/index.ts";

import {
    dealWithTalon,
    takeWinningTalon,
    finishExchange
} from "./fixtures.mjs";

// ##############
// Computer player profile tests.
// Тесты профилей компьютерных игроков.
// ##############

test("all 13 computer opponents have unique identities", () => {
    assert.equal(BOT_IDS.length, 13);
    assert.equal(new Set(BOT_IDS).size, 13);

    const englishNames = new Set();
    const russianNames = new Set();

    for (const id of BOT_IDS)
    {
        const profile = getBotProfile(id);

        assert.ok(profile.name.en.length > 0);
        assert.ok(profile.name.ru.length > 0);
        assert.ok(profile.symbol.length > 0);

        englishNames.add(profile.name.en);
        russianNames.add(profile.name.ru);
    }

    assert.equal(englishNames.size, 13);
    assert.equal(russianNames.size, 13);
});

test("Ophiuchus is included in the bot catalog", () => {
    assert.ok(BOT_IDS.includes("ophiuchus"));

    assert.equal(
        getBotName("ophiuchus", "en"),
        "Ophiuchus"
    );

    assert.equal(
        getBotName("ophiuchus", "ru"),
        "Змееносец"
    );

    assert.equal(
        getBotSymbol("ophiuchus"),
        "⛎"
    );
});

test("all bot characteristics are within the supported range", () => {
    for (const id of BOT_IDS)
    {
        const profile = getBotProfile(id);

        assert.ok([0, 1, 2].includes(profile.difficulty));
        assert.ok([0, 1, 2].includes(profile.risk));
        assert.ok([0, 1, 2].includes(profile.bluff));
    }
});

test("bot difficulty distribution is balanced", () => {
    const profiles = Object.values(BOT_PROFILES);

    const easy = profiles.filter(
        bot => bot.difficulty === BOT_DIFFICULTIES.EASY
    );

    const normal = profiles.filter(
        bot => bot.difficulty === BOT_DIFFICULTIES.NORMAL
    );

    const hard = profiles.filter(
        bot => bot.difficulty === BOT_DIFFICULTIES.HARD
    );

    assert.equal(easy.length, 4);
    assert.equal(normal.length, 5);
    assert.equal(hard.length, 4);
});

test("permanent bot profiles cannot be modified", () => {
    const profile = getBotProfile("leo");

    assert.ok(Object.isFrozen(BOT_PROFILES));
    assert.ok(Object.isFrozen(BOT_IDS));
    assert.ok(Object.isFrozen(profile));
    assert.ok(Object.isFrozen(profile.name));

    assert.throws(() => {
        profile.difficulty = 0;
    }, TypeError);

    assert.throws(() => {
        profile.name.ru = "Other name";
    }, TypeError);

    assert.equal(profile.difficulty, 2);
    assert.equal(profile.name.ru, "Лев");
});

// ##############
// Bot selection tests.
// Тесты выбора компьютерных соперников.
// ##############

test("bot selection does not produce duplicates", () => {
    const selected = pickBotIds(13, () => 0);

    assert.equal(selected.length, 13);
    assert.equal(new Set(selected).size, 13);

    for (const id of selected)
        assert.ok(BOT_IDS.includes(id));
});

test("bot selection is deterministic with an injected random source", () => {
    const first = pickBotIds(3, () => 0.5);
    const second = pickBotIds(3, () => 0.5);

    assert.deepEqual(first, second);
});

test("bot selection preserves the original catalog", () => {
    const before = [...BOT_IDS];

    pickBotIds(3, () => 0);

    assert.deepEqual(BOT_IDS, before);
});

test("zero bots can be selected", () => {
    assert.deepEqual(pickBotIds(0), []);
});

test("invalid bot counts and random values are rejected", () => {
    for (const count of [-1, 14, 1.5, NaN, Infinity])
        assert.throws(() => pickBotIds(count));

    for (const sample of [-0.1, 1, NaN, Infinity])
        assert.throws(() => pickBotIds(1, () => sample));
});

// ##############
// Observation privacy tests.
// Тесты приватности игрового наблюдения.
// ##############

test("observation rejects an unknown player", () => {
    const game = createGame(3);

    assert.throws(
        () => createPlayerObservation(game, 999),
        /Observation player not found/
    );
});

test("observation does not expose the hidden deck or talons", () => {
    const game = createGame(3, undefined, () => 0);

    startRound(game);

    const playerId = game.currentPlayerId;

    const observation = createPlayerObservation(
        game,
        playerId
    );

    assert.equal("deck" in observation, false);
    assert.equal("talon" in observation, false);
    assert.equal("secondTalon" in observation, false);
    assert.equal("exchange" in observation, false);

    assert.deepEqual(observation.visibleTalon, []);
});

test("hidden deck order does not affect player observation", () => {
    const game = createGame(3, undefined, () => 0);

    startRound(game);

    const playerId = game.currentPlayerId;

    const before = createPlayerObservation(
        game,
        playerId
    );

    // (!) Modify hidden information in a test fixture.
    game.deck = [...game.deck].reverse();

    const after = createPlayerObservation(
        game,
        playerId
    );

    assert.deepEqual(after, before);
});

test("observation contains only the player's own hand", () => {
    const game = createGame(3, undefined, () => 0);

    startRound(game);
    dealWithTalon(game);
    startBidding(game);

    for (const player of game.players)
    {
        const observation = createPlayerObservation(
            game,
            player.id
        );

        assert.deepEqual(observation.hand, player.hand);

        assert.notStrictEqual(
            observation.hand,
            player.hand
        );

        assert.notStrictEqual(
            observation.hand[0],
            player.hand[0]
        );

        for (const entry of observation.players)
            assert.equal("hand" in entry, false);
    }
});

test("opponents' hidden cards do not affect observation", () => {
    const game = createGame(3, undefined, () => 0);

    startRound(game);
    dealWithTalon(game);
    startBidding(game);

    const player = game.players[0];

    const opponents = game.players.filter(
        opponent => opponent.id !== player.id
    );

    const before = createPlayerObservation(
        game,
        player.id
    );

    // (!) Exchange the opponents' hidden hands.
    // > All card counts and public information remain unchanged.
    const firstHand = opponents[0].hand;

    opponents[0].hand = opponents[1].hand;
    opponents[1].hand = firstHand;

    const after = createPlayerObservation(
        game,
        player.id
    );

    assert.deepEqual(after, before);
});

test("creating an observation does not modify the game", () => {
    const game = createGame(3, undefined, () => 0);

    startRound(game);
    dealWithTalon(game);
    startBidding(game);

    const before = structuredClone(game);

    for (const player of game.players)
        createPlayerObservation(game, player.id);

    assert.deepEqual(game, before);
});

test("modifying an observation does not modify the original game", () => {
    const game = createGame(3, undefined, () => 0);

    startRound(game);
    dealWithTalon(game);
    startBidding(game);

    const before = structuredClone(game);

    const observation = createPlayerObservation(
        game,
        game.currentPlayerId
    );

    // (!) JavaScript intentionally bypasses readonly types.
    observation.hand[0].rank = 999;
    observation.hand.length = 0;

    observation.rules.mustTrump =
        !observation.rules.mustTrump;

    observation.players[0].totalPoints = 999;

    observation.cutting.jackCount = 999;

    observation.bidding.currentBid = 999;
    observation.bidding.passedPlayerIds.push(999);

    assert.deepEqual(game, before);
});

// ##############
// Talon visibility tests.
// Тесты видимости прикупа.
// ##############

test("private talon is visible only to the winning bidder", () => {
    const game = takeWinningTalon(2, {
        alwaysRevealTalon: false
    });

    const winnerId = game.currentPlayerId;

    const winner = createPlayerObservation(
        game,
        winnerId
    );

    const opponent = createPlayerObservation(
        game,
        1 - winnerId
    );

    assert.equal(winner.visibleTalon.length, 2);
    assert.equal(opponent.visibleTalon.length, 0);
});

test("public talon is visible to every player including the dealer", () => {
    const game = takeWinningTalon(4, {
        alwaysRevealTalon: true
    });

    for (const player of game.players)
    {
        const observation = createPlayerObservation(
            game,
            player.id
        );

        assert.equal(observation.visibleTalon.length, 3);
    }
});

test("a raised bid reveals the selected talon to opponents", () => {
    const game = takeWinningTalon(
        3,
        { alwaysRevealTalon: false },
        [],
        0,
        true
    );

    for (const player of game.players)
    {
        const observation = createPlayerObservation(
            game,
            player.id
        );

        assert.deepEqual(
            observation.visibleTalon,
            game.exchange.selectedTalon
        );
    }
});

test("the unselected talon is not exposed to the winner", () => {
    const game = takeWinningTalon(2);

    const observation = createPlayerObservation(
        game,
        game.currentPlayerId
    );

    assert.deepEqual(
        observation.visibleTalon,
        game.exchange.selectedTalon
    );

    assert.equal(observation.visibleTalon.length, 2);
    assert.equal("secondTalon" in observation, false);
});

test("visible talon cards are independent copies", () => {
    const game = takeWinningTalon(3);

    const before = structuredClone(game);

    const observation = createPlayerObservation(
        game,
        game.currentPlayerId
    );

    observation.visibleTalon[0].rank = 999;
    observation.visibleTalon.length = 0;

    assert.deepEqual(game, before);
});

// ##############
// Available action tests.
// Тесты доступных игровых действий.
// ##############

test("only the cutter receives available cutting actions", () => {
    const game = createGame(3, undefined, () => 0);

    startRound(game);

    for (const player of game.players)
    {
        const observation = createPlayerObservation(
            game,
            player.id
        );

        assert.equal(
            observation.actions.maxCutCount,
            player.id === game.currentPlayerId ? 23 : null
        );
    }
});

test("only the current bidder can raise or pass", () => {
    const game = createGame(3, undefined, () => 0);

    startRound(game);
    dealWithTalon(game);
    startBidding(game);

    for (const player of game.players)
    {
        const observation = createPlayerObservation(
            game,
            player.id
        );

        if (player.id === game.currentPlayerId)
        {
            assert.equal(observation.actions.nextBid, 105);
            assert.equal(observation.actions.canPass, true);
        }
        else
        {
            assert.equal(observation.actions.nextBid, null);
            assert.equal(observation.actions.canPass, false);
        }
    }
});

test("a passed player can still challenge a bid", () => {
    const game = createGame(
        3,
        createGameRules({
            allowBidBluff: true,
            enablePenalties: true
        }),
        () => 0
    );

    startRound(game);
    dealWithTalon(game);
    startBidding(game);

    const passedPlayerId = game.currentPlayerId;

    passBid(game, passedPlayerId);
    for (let amount = 105; amount <= 125; amount += 5)
        raiseBid(game, game.currentPlayerId, amount);

    const observation = createPlayerObservation(
        game,
        passedPlayerId
    );

    assert.equal(observation.actions.canChallenge, true);
    assert.equal(observation.actions.canPass, false);
    assert.equal(observation.actions.nextBid, null);
});

test("the highest bidder cannot challenge their own bid", () => {
    const game = createGame(
        3,
        createGameRules({
            allowBidBluff: true,
            enablePenalties: true
        }),
        () => 0
    );

    startRound(game);
    dealWithTalon(game);
    startBidding(game);

    for (let amount = 105; amount <= 125; amount += 5)
        raiseBid(game, game.currentPlayerId, amount);

    const bidderId = game.bidding.highestBidderId;

    const observation = createPlayerObservation(
        game,
        bidderId
    );

    assert.equal(observation.actions.canChallenge, false);
});

test("the inactive dealer does not receive player actions", () => {
    const game = takeWinningTalon(4);

    const observation = createPlayerObservation(
        game,
        game.dealerId
    );

    const dealer = observation.players.find(
        player => player.playerId === game.dealerId
    );

    assert.equal(dealer.isActive, false);
    assert.equal(observation.hand.length, 0);

    assert.equal(observation.actions.canRequestRedeal, false);
    assert.equal(observation.actions.canPass, false);
    assert.equal(observation.actions.canChallenge, false);
    assert.equal(observation.actions.canResign, false);

    assert.deepEqual(observation.actions.legalMoves, []);
    assert.deepEqual(observation.actions.talonChoices, []);
    assert.deepEqual(observation.actions.exchangeRecipients, []);
});

test("exchange recipients exclude the winner and inactive dealer", () => {
    const game = takeWinningTalon(4);

    const playerId = game.currentPlayerId;

    const observation = createPlayerObservation(
        game,
        playerId
    );

    const expected = getActivePlayers(game)
        .filter(player => player.id !== playerId)
        .map(player => player.id);

    assert.deepEqual(
        observation.actions.exchangeRecipients,
        expected
    );

    assert.equal(
        observation.actions.exchangeRecipients.length,
        2
    );

    assert.ok(
        !observation.actions.exchangeRecipients.includes(
            game.dealerId
        )
    );
});

test("observation provides the available contract range", () => {
    const game = takeWinningTalon(3);

    const owner = finishExchange(game);

    const observation = createPlayerObservation(
        game,
        owner.id
    );

    assert.equal(observation.phase, GAME_PHASES.CONTRACT);
    assert.equal(observation.actions.minContract, 100);

    assert.ok(
        observation.actions.maxContract >=
        observation.actions.minContract
    );
});

test("observation exposes the same legal moves as the engine", () => {
    const game = takeWinningTalon(3);

    const owner = finishExchange(game);

    declareContract(game, owner.id, 100);

    const observation = createPlayerObservation(
        game,
        owner.id
    );

    assert.deepEqual(
        observation.actions.legalMoves,
        getPlayerLegalMoves(game, owner.id)
    );

    for (const card of observation.actions.marriageMoves)
        assert.ok(
            observation.actions.legalMoves.some(
                legal => legal.suit === card.suit &&
                    legal.rank === card.rank
            )
        );
});

test("players outside their turn receive no legal moves", () => {
    const game = takeWinningTalon(3);

    const owner = finishExchange(game);

    declareContract(game, owner.id, 100);

    for (const player of game.players)
    {
        if (player.id === owner.id)
            continue;

        const observation = createPlayerObservation(
            game,
            player.id
        );

        assert.deepEqual(
            observation.actions.legalMoves,
            []
        );

        assert.deepEqual(
            observation.actions.marriageMoves,
            []
        );
    }
});

test("DangerZone does not expose illegal moves as legal actions", () => {
    const game = takeWinningTalon(3, {
        enableDangerZone: true,
        enablePenalties: true
    });

    const owner = finishExchange(game);

    declareContract(game, owner.id, 100);

    const observation = createPlayerObservation(
        game,
        owner.id
    );

    assert.deepEqual(
        observation.actions.legalMoves,
        getPlayerLegalMoves(game, owner.id)
    );
});

test("current trick and legal moves are independent copies", () => {
    const game = takeWinningTalon(3);

    const owner = finishExchange(game);

    declareContract(game, owner.id, 100);

    const firstCard = getPlayerLegalMoves(
        game,
        owner.id
    )[0];

    playCard(game, owner.id, firstCard);

    const before = structuredClone(game);

    const observation = createPlayerObservation(
        game,
        game.currentPlayerId
    );

    assert.equal(observation.currentTrick.length, 1);

    observation.currentTrick[0].card.rank = 999;
    observation.currentTrick.length = 0;

    observation.actions.legalMoves[0].rank = 999;

    assert.deepEqual(game, before);
});