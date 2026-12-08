import { useState, useEffect } from "react";
import type { ReactElement } from "react";

import { createGameRules } from "thousand-game";
import type { BotId } from "../bots/index.ts";

import { MainMenu } from "./screens/MainMenu.tsx";
import { ConfigurationScreen } from "./screens/ConfigurationScreen.tsx";
import { OpponentSelection } from "./screens/OpponentSelection.tsx";
import { GameScreen } from "./screens/GameScreen.tsx";

import { readDesign, storeDesign } from "./DesignSettings.tsx";
import type { Design } from "./DesignSettings.tsx";

import { DEFAULT_PLAYER_COUNT } from "./game/types.ts";
import type { GameConfiguration, GameSetup } from "./game/types.ts";

import { LanguageContext } from "./locale-context.ts";
import { translate } from "./i18n.ts";

// ##############
// Application navigation.
// Навигация приложения.
// ##############

type AppScreen = | { readonly kind: "menu" } | { readonly kind: "configuration" } | { readonly kind: "opponents" } | { readonly kind: "game"; readonly configuration: GameConfiguration; };

// ##############
// Browser application.
// Браузерное приложение.
// ##############

export function App(): ReactElement {
    const [screen, setScreen] = useState<AppScreen>({ kind: "menu" });
    const [design, setDesign] = useState(readDesign);
    const [setup, setSetup] = useState<GameSetup>(() => ({ playerCount: DEFAULT_PLAYER_COUNT, rules: createGameRules() }));
    const [gameVersion, setGameVersion] = useState(0);

    // ##############
    // Document localization.
    // Локализация документа.
    // ##############

    useEffect(() => {
        document.documentElement.lang = design.language;
        document.title = translate(design.language, "pageTitle");
    }, [design.language]);

    useEffect(() => {
        document.querySelector<HTMLElement>("main h1")?.focus();
    }, [screen.kind]);

    // ##############
    // Design preferences.
    // Настройки оформления.
    // ##############

    function updateDesign(next: Design): void {
        setDesign(next);
        storeDesign(next);
    }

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
                return (<MainMenu design={design} onDesignChange={updateDesign} onNewGame={openConfiguration}/>);

            case "configuration":
                return (<ConfigurationScreen setup={setup} design={design} onDesignChange={updateDesign} onChange={setSetup} onContinue={openOpponents} onBack={openMenu}/>);

            case "opponents":
                return (<OpponentSelection setup={setup} design={design} onDesignChange={updateDesign} onContinue={openGame} onBack={openConfiguration}/>);

            case "game":
                return (<GameScreen key={gameVersion} configuration={screen.configuration} design={design} onDesignChange={updateDesign} onExit={openMenu} onReplay={replayGame}/>);
        }
    }

    return (
        <LanguageContext.Provider value={design.language}>
            {renderScreen()}
        </LanguageContext.Provider>
    );
}