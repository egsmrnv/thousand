
import { createGame, createGameRules } from "thousand-game";
import { askChoice } from "./input.ts";
import { clearScreen, renderHDR, renderMNU } from "./render.ts";
import type { GameState, GameRules } from "thousand-game";
import type { Interface } from "node:readline/promises";

// ##############
// Game and rule setup.
// Настройка партии и правил.
// ##############

type RuleOption = {
    readonly key: keyof GameRules;
    readonly label: string;
    readonly requires?: keyof GameRules;
};

// CLI representation of existing game rules.
// > Default values are defined in the engine.
const RULE_OPTIONS: readonly RuleOption[] = [
    { key: "allowRedeal", label: "Allow redeals" },
    { key: "allowAceMarriage", label: "Ace marriage" },
    { key: "mustTrump", label: "Mandatory trump" },
    { key: "allowForeignTrumpLead", label: "Foreign trump lead" },
    { key: "mustBeat", label: "Mandatory overtake" },
    { key: "requireTrickBeforeMarriage", label: "Trick before marriage" },
    { key: "enablePenalties", label: "Penalties" },
    { key: "allowBidBluff", label: "Bidding bluff", requires: "enablePenalties" },
    { key: "enableScoreReset", label: "Score reset (+/-555)" },
    { key: "enableBolts", label: "Bolts" },
    { key: "enableDrums", label: "Drums", requires: "allowRedeal" },
    { key: "alwaysRevealTalon", label: "Always reveal talon" },
    { key: "enableDangerZone", label: "DangerZone", requires: "enablePenalties" }
];

/**
 * Формирует текстовое представление настройки.
 * Formats a game rule for display.
 */
function formatRule(option: RuleOption, rules: Readonly<GameRules>): string {
    const enabled = rules[option.key] === true;

    if (!enabled)
        return "OFF";

    if (option.requires !== undefined && !rules[option.requires])
        return "ON (inactive)";

    return "ON";
}

/**
 * Изменение настроек партии.
 * Game rules change.
 */
export async function configureRules(input: Interface, initialRules: Readonly<GameRules>): Promise<GameRules> {
    let rules = createGameRules(initialRules);
    const choices = RULE_OPTIONS.map((_, index) => String(index + 1));

    while (true) {
        clearScreen();
        renderHDR();

        const options = RULE_OPTIONS.map((option, index) => `${index + 1}. ${option.label}: ${formatRule(option, rules)}`);

        renderMNU("GAME SETTINGS", [
            ...options,
            "",
            "r. Reset to defaults",
            "0. Save and return"
        ]);

        const choice = await askChoice(input, "Select option: ", [...choices, "r", "0"]);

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
export async function setupGame(input: Interface, rules: Readonly<GameRules>): Promise<GameState | null> {
    clearScreen();
    renderHDR();

    renderMNU("NEW GAME", [
        "2. Two players",
        "3. Three players",
        "4. Four players",
        "",
        "0. Back"
    ]);

    const choice = await askChoice(input, "Number of players: ", ["2", "3", "4", "0"]);

    if (choice === "0")
        return null;

    const playerCount = choice === "2" ? 2 : choice === "3" ? 3 : 4;

    return createGame(playerCount, rules);
}
