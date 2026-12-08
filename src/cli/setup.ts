import { messages } from "./i18n.ts";
import { createGame, createGameRules } from "thousand-game";
import { askChoice } from "./input.ts";
import { clearScreen, renderHDR, renderMNU } from "./render.ts";
import type { GameState, GameRules } from "thousand-game";
import type { CLIInput } from "./input.ts";

// ##############
// Game and rule setup.
// Настройка партии и правил.
// ##############

type RuleOption = {
    readonly key: keyof GameRules;
    readonly requires?: keyof GameRules;
};

// CLI representation of existing game rules.
// > Default values are defined in the engine.
const RULE_OPTIONS: readonly RuleOption[] = [
    { key: "allowRedeal" },
    { key: "allowAceMarriage" },
    { key: "mustTrump" },
    { key: "allowForeignTrumpLead" },
    { key: "mustBeat" },
    { key: "requireTrickBeforeMarriage" },
    { key: "enablePenalties" },
    { key: "allowBidBluff", requires: "enablePenalties" },
    { key: "enableScoreReset" },
    { key: "enableBolts" },
    { key: "enableBananas", requires: "allowRedeal" },
    { key: "alwaysRevealTalon" },
    { key: "enableDangerZone", requires: "enablePenalties" }
];

/**
 * Формирует текстовое представление настройки.
 * Formats a game rule for display.
 */
function formatRule(option: RuleOption, rules: Readonly<GameRules>): string {
    const enabled = rules[option.key] === true;

    if (!enabled)
        return messages.off;

    if (option.requires !== undefined && !rules[option.requires])
        return messages.inactive;

    return messages.on;
}

/**
 * Изменение настроек партии.
 * Game rules change.
 */
export async function configureRules(input: CLIInput, initialRules: Readonly<GameRules>): Promise<GameRules> {
    let rules = createGameRules(initialRules);
    const choices = RULE_OPTIONS.map((_, index) => String(index + 1));

    while (true) {
        clearScreen();
        renderHDR();

        const options = RULE_OPTIONS.map((option, index) => `${index + 1}. ${messages.rules[option.key]}: ${formatRule(option, rules)}`);

        renderMNU(messages.settings, [
            ...options,
            "",
            messages.resetRules,
            messages.saveRules
        ]);

        const choice = await askChoice(input, messages.selectOption, [...choices, "r", "0"]);

        // (!) Save current settings.
        if (choice === "0")
            return rules;

        // (!) Restore engine defaults.
        if (choice === "r") {
            rules = createGameRules();
            continue;
        }

        const option = RULE_OPTIONS[Number(choice) - 1];

        // Toggle the selected rule.
        rules[option.key] = !rules[option.key];
    }
}

/**
 * Подготовить новую партию.
 * New game setup.
 */
export async function setupGame(input: CLIInput, rules: Readonly<GameRules>): Promise<GameState | null> {
    clearScreen();
    renderHDR();

    renderMNU(messages.newGame, [
        messages.twoPlayers,
        messages.threePlayers,
        messages.fourPlayers,
        "",
        messages.back
    ]);

    const choice = await askChoice(input, messages.playerCount, ["2", "3", "4", "0"]);

    if (choice === "0")
        return null;

    const playerCount = choice === "2" ? 2 : choice === "3" ? 3 : 4;

    return createGame(playerCount, rules);
}
