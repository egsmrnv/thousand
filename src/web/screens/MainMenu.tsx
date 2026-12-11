import type { ReactElement } from "react";

import { PlayingCard, suits } from "../PlayingCard.tsx";
import { KeyHint } from "../components/KeyHint.tsx";
import { usePreferences } from "../preferences/context.ts";
import { PreferencesPanel } from "../preferences/PreferencesPanel.tsx";

import { useTranslation } from "../locale-context.ts";

import "../table.css";
import "./menu.css";

// ##############
// Main menu properties.
// Свойства главного меню.
// ##############

type MainMenuProps = {
    readonly onNewGame: () => void;
};

// ##############
// Main menu.
// Главное меню.
// ##############

export function MainMenu({ onNewGame }: MainMenuProps): ReactElement {
    const { t } = useTranslation();
    const { preferences: { appearance, accessibility: { showCardDecorations } } } = usePreferences();
    return (
        <main className="game-table main-menu" data-table-theme={appearance.theme} data-felt={appearance.felt} aria-label={t("mainMenu")}>
            <section className="menu-content">
                <div className="menu-emblem" data-theme={appearance.deck === "auto" ? appearance.theme : appearance.deck} data-card-decorations={showCardDecorations} aria-hidden="true">
                    <PlayingCard rank="K" suit={suits.spade} style={appearance.style}/>
                    <PlayingCard rank="Q" suit={suits.heart} style={appearance.style}/>
                </div>
                <header className="menu-title">
                    <h1>Thousand</h1>
                    <p>{t("cardGame")}</p>
                </header>

                <nav className="menu-actions" aria-label={t("gameMenu")}>
                    <button type="button" className="menu-button start-menu-button" aria-keyshortcuts="Enter" onClick={onNewGame}>{t("mainStart")}<KeyHint keyName="Enter" stacked/></button>
                    <PreferencesPanel showLabel/>
                    <p>{t("localGame")}</p>
                </nav>
            </section>
            <footer className="menu-footer">
                Browser Edition · egsmrnv
            </footer>
        </main>
    );
}
