import type { ReactElement } from "react";

import { PlayingCard, suits } from "../PlayingCard.tsx";
import { DesignSettings } from "../DesignSettings.tsx";
import type { Design } from "../DesignSettings.tsx";

import { useTranslation } from "../locale-context.ts";

import "../table.css";
import "./menu.css";

// ##############
// Main menu properties.
// Свойства главного меню.
// ##############

type MainMenuProps = {
    readonly design: Design;
    readonly onDesignChange: (design: Design) => void;
    readonly onNewGame: () => void;
};

// ##############
// Main menu.
// Главное меню.
// ##############

export function MainMenu({ design, onDesignChange, onNewGame }: MainMenuProps): ReactElement {
    const { t } = useTranslation();
    return (
        <main className="game-table main-menu" data-table-theme={design.theme} data-felt={design.felt} aria-label={t("mainMenu")}>
            <section className="menu-content">
                <div className="menu-emblem" data-theme={ design.deck === "auto" ? design.theme : design.deck } aria-hidden="true">
                    <PlayingCard rank="K" suit={suits.spade} style={design.style}/>
                    <PlayingCard rank="Q" suit={suits.heart} style={design.style}/>
                </div>
                <header className="menu-title">
                    <h1>Thousand</h1>
                    <p>{t("cardGame")}</p>
                </header>

                <nav className="menu-actions" aria-label={t("gameMenu")}>
                    <button type="button" className="menu-button" onClick={onNewGame}>{t("newGame")}</button>
                    <DesignSettings design={design} onChange={onDesignChange} showLabel/>
                    <p>{t("localGame")}</p>
                </nav>
            </section>
            <footer className="menu-footer">
                Browser Edition · egsmrnv
            </footer>
        </main>
    );
}
