import type { KeyboardEvent, ReactElement } from "react";

import { PlayingCard, suits } from "../PlayingCard.tsx";
import { KeyHint } from "../components/KeyHint.tsx";
import { CardBack } from "../components/CardComponents.tsx";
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
    readonly activeGame: { readonly playerCount: number; readonly roundNumber: number; readonly score: number } | null;
    readonly onContinue: () => void;
    readonly onTraining: () => void;
    readonly onNewGame: () => void;
    readonly onHistory: () => void;
    readonly onRules: () => void;
    readonly onAbout: () => void;
};

// ##############
// Main menu.
// Главное меню.
// ##############

export function MainMenu({ activeGame, onContinue, onTraining, onNewGame, onHistory, onRules, onAbout }: MainMenuProps): ReactElement {
    const { t } = useTranslation();
    const { preferences, onChange } = usePreferences();
    const { appearance, general, accessibility: { showCardDecorations } } = preferences;

    function handleMenuKey(event: KeyboardEvent<HTMLElement>): void {
        if ((event.key !== "ArrowUp" && event.key !== "ArrowDown") || event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey || event.nativeEvent.isComposing)
            return;

        const menu = event.currentTarget;
        if (menu.querySelector("dialog[open]"))
            return;

        const buttons = Array.from(menu.querySelectorAll<HTMLButtonElement>("button:not(:disabled, dialog *, [hidden], [hidden] *, [inert] *)"));
        const index = buttons.findIndex(button => button === event.target);
        if (index < 0)
            return;

        event.preventDefault();
        const offset = event.key === "ArrowUp" ? -1 : 1;
        buttons[(index + offset + buttons.length) % buttons.length]?.focus();
    }

    return (
        <main className="game-table main-menu" data-table-theme={appearance.theme} data-felt={appearance.felt} aria-label={t("mainMenu")}>
            <header className="menu-toolbar">
                <label className="menu-language">
                    <svg className="icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"><circle cx="12" cy="12" r="9"/><ellipse cx="12" cy="12" rx="4" ry="9"/><path d="M3 12h18"/></svg>
                    <select aria-label={t("language")} value={general.language} onChange={event => onChange({ ...preferences, general: { language: event.target.value === "en" ? "en" : "ru" } })}>
                        <option value="ru">Русский (Russian)</option>
                        <option value="en">English (Английский)</option>
                    </select>
                </label>
            </header>
            <section className="menu-content">
                <div className="menu-emblem" data-theme={appearance.deck === "auto" ? appearance.theme : appearance.deck} data-card-decorations={showCardDecorations} data-card-back-pattern={appearance.showCardBackPattern} aria-hidden="true">
                    <CardBack/>
                    <PlayingCard rank="K" suit={suits.clubs} style={appearance.style}/>
                    <PlayingCard rank="Q" suit={suits.heart} style={appearance.style}/>
                </div>
                <header className="menu-title">
                    <h1>Thousand</h1>
                    <p>{t("cardGame")}</p>
                </header>

                <nav className="menu-actions" aria-label={t("gameMenu")} onKeyDown={handleMenuKey}>
                    <button type="button" className="menu-button start-menu-button" aria-keyshortcuts="Enter" aria-label={t(activeGame === null ? "newGame" : "continueGame")} aria-describedby={activeGame === null ? undefined : "menu-session-summary"} onClick={activeGame === null ? onNewGame : onContinue}>
                        <span className="menu-action-title"><svg className="icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round"><path d="M9 5l11 7l-11 7z"/></svg>{t(activeGame === null ? "newGame" : "continueGame")}<KeyHint keyName="Enter" stacked/></span>
                        {activeGame !== null && (<small id="menu-session-summary" className="menu-session-summary">{t("menuGameSummary", { count: activeGame.playerCount, number: activeGame.roundNumber })}<span className="menu-session-score">{t("menuGameScore", { score: activeGame.score })}</span></small>)}
                    </button>
                    {activeGame !== null && (<button type="button" className="menu-button menu-secondary" onClick={onNewGame}><svg className="icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round"><path d="M12 5v14M5 12h14"/></svg>{t("newGame")}</button>)}
                    <button type="button" className="menu-button menu-secondary" onClick={onTraining}><svg className="icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round"><path d="m2 9 10-5 10 5-10 5zM6 11v6q6 5 12 0v-6M22 9v7"/></svg>{t("startTraining")}</button>
                    <button type="button" className="menu-button menu-secondary" onClick={onHistory}><svg className="icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d="M3 11a9 9 0 1 1 2.6 7.4M3 5v6h6M12 7v5l3 2"/></svg>{t("gameHistory")}</button>
                    <PreferencesPanel showLabel/>
                    <button type="button" className="menu-button menu-secondary" onClick={onRules}><svg className="icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d="M12 6c-3-2-6-2-9-1v14c3-1 6-1 9 1 3-2 6-2 9-1V5c-3-1-6-1-9 1v14"/></svg>{t("gameRules")}</button>
                    <button type="button" className="menu-about" onClick={onAbout}>{t("aboutGame")}</button>
                </nav>
            </section>
            <footer className="menu-footer">
                <span>v0.5.1-dev.2 · Browser Edition</span>
                <a href="https://egsmrnv.com" target="_blank" rel="noopener noreferrer">egsmrnv.com</a>
            </footer>
        </main>
    );
}
