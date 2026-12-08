import { useState, useEffect } from "react";
import type { ReactElement } from "react";

import type { BotId } from "../bots/index.ts";

import { MainMenu } from "./screens/MainMenu.tsx";
import { ConfigurationScreen } from "./screens/ConfigurationScreen.tsx";
import { OpponentSelection } from "./screens/OpponentSelection.tsx";
import { GameScreen } from "./screens/GameScreen.tsx";

import type { GameConfiguration, GameSetup } from "./game/types.ts";

import { PreferencesContext } from "./preferences/context.ts";
import { readPreferences, storePreferences } from "./preferences/storage.ts";
import type { UserPreferences } from "./preferences/types.ts";
import { translate } from "./i18n.ts";

// ##############
// Application navigation.
// Навигация приложения.
// ##############

type AppScreen = | { readonly kind: "menu" } | { readonly kind: "configuration" } | { readonly kind: "opponents" } | { readonly kind: "game"; readonly configuration: GameConfiguration; };

function handleShortcut(event: KeyboardEvent): void {
    if (event.defaultPrevented || event.isComposing || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey)
        return;

    const main = document.querySelector("main");
    const target = event.target instanceof HTMLElement ? event.target : null;
    if (event.repeat)
    {
        if (event.key === "Enter" && target?.closest("button"))
            event.preventDefault();

        return;
    }

    if (main === null || target?.closest("input:not([type=radio], [type=checkbox]), select:not(.cut-controls select), textarea, [contenteditable]"))
        return;

    let shortcut: string;
    switch (event.code) {
        case "KeyQ": shortcut = "Q"; break;
        case "KeyR": shortcut = "R"; break;
        case "KeyS": shortcut = "S"; break;
        case "KeyH": shortcut = "H"; break;
        case "KeyM":
            if (!target?.closest(".card-actions")) return;
            shortcut = "M";
            break;
        default:
            if (event.key !== "Enter" || target?.closest("button, a[href], summary")) return;
            shortcut = "Enter";
    }

    const button = main.querySelector<HTMLButtonElement>(`button[aria-keyshortcuts="${shortcut}"]:not(:disabled)`);
    const openPopover = main.querySelector(":popover-open");
    if (button === null || (openPopover !== null && button.popoverTargetElement !== openPopover))
        return;

    event.preventDefault();
    if (button.popoverTargetElement !== null && openPopover === null)
        button.focus();
    button.click();
}

// ##############
// Browser application.
// Браузерное приложение.
// ##############

export function App(): ReactElement {
    const [screen, setScreen] = useState<AppScreen>({ kind: "menu" });
    const [preferences, setPreferences] = useState(readPreferences);
    const [setup, setSetup] = useState<GameSetup>(() => createSetup(preferences));
    const [gameVersion, setGameVersion] = useState(0);
    const { general: { language }, accessibility: { reducedMotion } } = preferences;

    // ##############
    // Document localization.
    // Локализация документа.
    // ##############

    useEffect(() => {
        document.documentElement.lang = language;
        document.title = translate(language, "pageTitle");
    }, [language]);

    useEffect(() => {
        document.documentElement.toggleAttribute("data-reduced-motion", reducedMotion);
    }, [reducedMotion]);

    useEffect(() => {
        const selector = screen.kind === "menu" ? ".start-menu-button" : "main h1";
        document.querySelector<HTMLElement>(selector)?.focus();
    }, [screen.kind]);

    useEffect(() => {
        document.addEventListener("keydown", handleShortcut);
        return () => document.removeEventListener("keydown", handleShortcut);
    }, []);

    // ##############
    // User preferences.
    // Пользовательские настройки.
    // ##############

    useEffect(() => {
        storePreferences(preferences);
    }, [preferences]);

    // ##############
    // Application navigation.
    // Навигация приложения.
    // ##############

    function openMenu(): void {
        setScreen({ kind: "menu" });
    }

    function openConfiguration(): void {
        setScreen({ kind: "configuration" });
    }

    function openNewGame(): void {
        setSetup(createSetup(preferences));
        openConfiguration();
    }

    function openOpponents(): void {
        setScreen({ kind: "opponents" });
    }

    function openGame(opponents: readonly BotId[]): void {
        setScreen({ kind: "game", configuration: { playerCount: setup.playerCount, rules: { ...setup.rules }, opponents: [...opponents] } });
    }

    /**
     * Creates a new game session with the same configuration.
     * Создаёт новую игровую сессию с прежней конфигурацией.
     */
    function replayGame(): void {
        setGameVersion(current => current + 1);
    }

    // ##############
    // Screen rendering.
    // Отображение экранов.
    // ##############

    function renderScreen(): ReactElement {
        switch (screen.kind) {
            case "menu":
                return (<MainMenu onNewGame={openNewGame}/>);

            case "configuration":
                return (<ConfigurationScreen setup={setup} onChange={setSetup} onContinue={openOpponents} onBack={openMenu}/>);

            case "opponents":
                return (<OpponentSelection setup={setup} onContinue={openGame} onBack={openConfiguration}/>);

            case "game":
                return (<GameScreen key={gameVersion} configuration={screen.configuration} onExit={openMenu} onReplay={replayGame}/>);
        }
    }

    return (
        <PreferencesContext.Provider value={{ preferences, onChange: setPreferences }}>
            {renderScreen()}
        </PreferencesContext.Provider>
    );
}

function createSetup({ gameplay }: UserPreferences): GameSetup {
    return { playerCount: gameplay.defaultPlayerCount, rules: { ...gameplay.preferredRules } };
}
