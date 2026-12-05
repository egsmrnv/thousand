import { useState } from "react";
import type { ReactElement } from "react";

import { GameScreen } from "./screens/GameScreen.tsx";

import { readDesign, storeDesign } from "./DesignSettings.tsx";
import type { Design } from "./DesignSettings.tsx";

import type { GameConfiguration } from "./game/types.ts";
import { MainMenu } from "./screens/MainMenu.tsx";

// ##############
// Application navigation.
// Навигация приложения.
// ##############

type AppScreen = | { readonly kind: "menu" } | { readonly kind: "game"; readonly configuration: GameConfiguration; };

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

    function updateDesign(next: Design): void { setDesign(next); storeDesign(next); }

    function openMenu(): void { setScreen({ kind: "menu" }); }

    function openGame(): void { setScreen({ kind: "game", configuration }); }

    switch (screen.kind) {
        case "menu":
            return (
                <MainMenu design={design} onDesignChange={updateDesign} onNewGame={openGame} />
            );

        case "game":
            return (
                <GameScreen configuration={screen.configuration} design={design} onDesignChange={updateDesign} onExit={openMenu} />
            );
    }
}