import test from "node:test";
import assert from "node:assert/strict";

import { GAME_PHASES, createGameRules } from "thousand-game";

import { MESSAGES, RULE_OPTIONS, DEFAULT_LANGUAGE, translate, getPhaseName } from "../src/web/i18n.ts";

import { createGameController } from "../src/web/game/controller.ts";
import { getTablePlayers } from "../src/web/game/table-model.ts";

// ##############
// Browser localization tests.
// Проверка локализации браузерного клиента.
// ##############

test("Default browser language is Russian", () => {
    assert.equal(DEFAULT_LANGUAGE, "ru");
});

test("Every translation supports both languages", () => {
    for (const [key, message] of Object.entries(MESSAGES)) {
        assert.equal(typeof message.ru, "string", key);
        assert.equal(typeof message.en, "string", key);

        assert.ok(message.ru.trim().length > 0, key);
        assert.ok(message.en.trim().length > 0, key);
    }
});

test("Translation placeholders match across languages", () => {
    function getPlaceholders(message) {
        return [...message.matchAll(/\{(\w+)\}/g)].map(match => match[1]).sort();
    }

    for (const [key, message] of Object.entries(MESSAGES)) {
        assert.deepEqual(getPlaceholders(message.ru), getPlaceholders(message.en), key);
    }
});

test("Browser translates static messages", () => {
    assert.equal(translate("ru", "newGame"), "Новая партия");
    assert.equal(translate("en", "newGame"), "New game");
});

test("Browser translates dynamic messages", () => {
    assert.equal(translate("ru", "player", { number: 2 }), "Игрок 2");
    assert.equal(translate("en", "player", { number: 2 }), "Player 2");

    assert.equal(translate("ru", "botPlay", { name: "Овен" }), "Овен выбирает карту");
    assert.equal(translate("en", "botPlay", { name: "Aries" }), "Aries is choosing a card");

    assert.equal(translate("ru", "selected", { count: 2, total: 3 }), "Выбрано: 2 / 3");
    assert.equal(translate("en", "selected", { count: 2, total: 3 }), "Selected: 2 / 3");
});

test("Every game phase has a localized name", () => {
    for (const phase of Object.values(GAME_PHASES)) {
        assert.ok(getPhaseName(phase, "ru"));
        assert.ok(getPhaseName(phase, "en"));
    }

    assert.equal(getPhaseName(GAME_PHASES.PLAYING, "ru"), "Розыгрыш");
    assert.equal(getPhaseName(GAME_PHASES.PLAYING, "en"), "Playing");
});

test("Every game rule has localized presentation", () => {
    const rules = createGameRules();

    assert.deepEqual(Object.keys(RULE_OPTIONS).sort(), Object.keys(rules).sort());

    for (const option of Object.values(RULE_OPTIONS)) {
        assert.ok(option.label.ru);
        assert.ok(option.label.en);
        assert.ok(option.description.ru);
        assert.ok(option.description.en);

        if (option.requires !== undefined)
            assert.ok(Object.hasOwn(rules, option.requires));
    }
});

// ##############
// Localized player presentation.
// Локализация представления игроков.
// ##############

function createController() {
    return createGameController(
        { playerCount: 3, opponents: ["aries", "taurus"] },
        { game: () => 0.99, bots: () => 0.5 }
    );
}

test("Table displays localized player names", () => {
    const controller = createController();
    const observation = controller.getObservation();

    const russian = getTablePlayers(observation, controller.getBotId, "ru");
    const english = getTablePlayers(observation, controller.getBotId, "en");

    assert.deepEqual(russian.map(player => player.name), ["Вы", "Овен", "Телец"]);
    assert.deepEqual(english.map(player => player.name), ["You", "Aries", "Taurus"]);
});

test("Default table language preserves Russian player names", () => {
    const controller = createController();

    const players = getTablePlayers(controller.getObservation(), controller.getBotId);

    assert.equal(players[0].name, "Вы");
    assert.equal(players[1].name, "Овен");
});

test("Localization does not modify player identities or game state", () => {
    const controller = createController();

    controller.start();
    controller.cut(1);
    controller.deal();

    const before = controller.getObservation();

    const russian = getTablePlayers(before, controller.getBotId, "ru");
    const english = getTablePlayers(before, controller.getBotId, "en");

    assert.deepEqual(russian.map(({ name, ...player }) => player), english.map(({ name, ...player }) => player));

    assert.deepEqual(controller.getObservation(), before);
});