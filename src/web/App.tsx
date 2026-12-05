import { useState } from "react";
import type { ReactElement } from "react";

import { GameScreen } from "./screens/GameScreen.tsx";

import { readDesign, storeDesign } from "./DesignSettings.tsx";
import type { Design } from "./DesignSettings.tsx";

import type { GameConfiguration } from "./game/types.ts";
import { MainMenu } from "./screens/MainMenu.tsx";

import { createGameRules } from "thousand-game";
import { BOT_IDS } from "../bots/index.ts";

import { ConfigurationScreen } from "./screens/ConfigurationScreen.tsx";
import type { GameSetup } from "./game/types.ts";

// ##############
// Application navigation.
// Навигация приложения.
// ##############

type AppScreen = | { readonly kind: "menu" } | { readonly kind: "game"; readonly configuration: GameConfiguration; } | { readonly kind: "configuration" };

// ##############
// Temporary game configuration.
// Временная конфигурация партии.
// ##############

const configuration: GameConfiguration = { playerCount: 3, opponents: ["aries", "taurus"] };

// ##############
// Browser application.
// Браузерное приложение.
// ##############

export function App(): ReactElement {
    const [screen, setScreen] = useState<AppScreen>({ kind: "menu" });
    const [design, setDesign] = useState(readDesign);
    const [setup, setSetup] = useState<GameSetup>(() => ({ playerCount: 3, rules: createGameRules() }));

    function updateDesign(next: Design): void { setDesign(next); storeDesign(next); }

    function openMenu(): void { setScreen({ kind: "menu" }); }

    function openGame(): void { setScreen({ kind: "game", configuration: { ...setup, opponents: BOT_IDS.slice(0, setup.playerCount - 1) } }); }

    switch (screen.kind) {
        case "menu":
            return (
                <MainMenu design={design} onDesignChange={updateDesign} onNewGame={() => setScreen({ kind: "configuration" })} />
            );

        case "game":
            return (
                <GameScreen configuration={screen.configuration} design={design} onDesignChange={updateDesign} onExit={openMenu} />
            );

        case "configuration":
            return (
                <ConfigurationScreen setup={setup} design={design} onDesignChange={updateDesign} onChange={setSetup} onContinue={openGame} onBack={openMenu}/>
            );
    }
}