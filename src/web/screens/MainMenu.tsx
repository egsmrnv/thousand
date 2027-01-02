import { useMemo, useState } from "react";
import type { KeyboardEvent, ReactElement } from "react";

import type { AccountInfo } from "../../multiplayer/profile.ts";
import { drawMenuCards } from "../game/table-model.ts";
import { toCardFace } from "../game/card-adapter.ts";
import { Icon, PlayingCard } from "../PlayingCard.tsx";
import { KeyHint } from "../components/KeyHint.tsx";
import { CardBack } from "../components/CardComponents.tsx";
import { usePreferences } from "../preferences/context.ts";
import { PreferencesPanel } from "../preferences/PreferencesPanel.tsx";
import { surfaceStyle } from "../preferences/background-image.ts";

import { useTranslation } from "../locale-context.ts";
import { WEB_VERSION } from "../version.ts";

import "../table.css";
import "./menu.css";

// ##############
// Main menu properties.
// Свойства главного меню.
// ##############

type MainMenuProps = {
    readonly account?: AccountInfo;
    readonly onAccount?: () => void;
    readonly warning?: string;
    readonly activeGame: { readonly playerCount: number; readonly roundNumber: number; readonly score: number } | null;
    readonly onContinue: () => void;
    readonly onTraining: () => void;
    readonly onDuel?: () => void;
    readonly onNewGame: () => void;
    readonly onHistory: () => void;
    readonly onRules: () => void;
    readonly onAbout: () => void;
};

// ##############
// Main menu.
// Главное меню.
// ##############

export function MainMenu({ account, onAccount, warning, activeGame, onContinue, onTraining, onDuel, onNewGame, onHistory, onRules, onAbout }: MainMenuProps): ReactElement {
    const { t } = useTranslation();
    const lockReason = account?.profile ? undefined : t(account?.signedIn ? "roomNeedProfile" : "roomSignIn");
    const [cards] = useState(() => drawMenuCards(() => crypto.getRandomValues(new Uint32Array(1))[0] / 2 ** 32));
    const { personalBackground, preferences, onChange } = usePreferences();
    const { appearance, general, accessibility: { showCardDecorations } } = preferences;
    const surface = useMemo(() => surfaceStyle(personalBackground), [personalBackground]);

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
        <main className="game-table main-menu" data-table-theme={appearance.theme} data-felt={appearance.felt} data-surface={surface && personalBackground?.background} style={surface} aria-label={t("mainMenu")}>
            <header className="menu-toolbar">
                {onAccount && (
                    <button className="menu-account" type="button" onClick={onAccount} title={t(account?.signedIn ? "accountTitle" : "accountLogin")}>
                        {!account?.signedIn && (
                            <svg className="login-beam" aria-hidden="true" width="100%" height="100%" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                                <rect width="100%" height="100%" rx="11" pathLength="100" strokeDasharray="24 76" opacity=".24"/>
                                <rect width="100%" height="100%" rx="11" pathLength="100" strokeDasharray="16 84" opacity=".55"/>
                                <rect width="100%" height="100%" rx="11" pathLength="100" strokeDasharray="8 92"/>
                            </svg>
                        )}
                        {account?.profile?.photo ? <img src={account.profile.photo} referrerPolicy="no-referrer" alt=""/> : account?.profile ? <span aria-hidden="true">{account.profile.avatar}</span> : <svg className="icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><circle cx="12" cy="8" r="4"/><path d="M4 21a8 7 0 0 1 16 0"/></svg>}
                        <strong>{account?.profile?.nickname ?? t(account?.signedIn ? "accountTitle" : "roomLogin")}</strong>
                    </button>
                )}
                <label className="menu-language">
                    <svg className="icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"><circle cx="12" cy="12" r="9"/><ellipse cx="12" cy="12" rx="4" ry="9"/><path d="M3 12h18"/></svg>
                    {onAccount && <span className="menu-locale" aria-hidden="true">{general.language.toUpperCase()}</span>}
                    <select aria-label={t("language")} value={general.language} onChange={event => onChange({ ...preferences, general: { language: event.target.value === "en" ? "en" : "ru" } })}>
                        <option value="ru">Русский (Russian)</option>
                        <option value="en">English (Английский)</option>
                    </select>
                </label>
            </header>
            <section className="menu-content">
                {warning && <p className="menu-warning" role="alert">{warning}</p>}
                <header className="menu-title">
                    <h1>
                        <picture>
                            {appearance.theme === "dark" && (<source srcSet={`${import.meta.env.BASE_URL}assets/thousand-logo-primary-white.svg`}/>)}
                            <img src={`${import.meta.env.BASE_URL}assets/thousand-logo-primary.svg`} alt="Thousand" width="7264" height="3691"/>
                        </picture>
                    </h1>
                </header>

                <nav className="menu-actions" aria-label={t("gameMenu")} onKeyDown={handleMenuKey}>
                    <div className="menu-start">
                        <div className="menu-emblem" data-theme={appearance.deck === "auto" ? appearance.theme : appearance.deck} data-card-decorations={showCardDecorations} data-card-back-pattern={appearance.showCardBackPattern} aria-hidden="true">
                            <CardBack/>
                            {cards.map((card, index) => (<PlayingCard key={index} {...toCardFace(card, general.language)} style={appearance.style}/>))}
                        </div>
                        <button type="button" className="menu-button start-menu-button" aria-keyshortcuts="Enter" aria-label={t(activeGame === null ? "newGame" : "continueGame")} aria-describedby={activeGame === null ? undefined : "menu-session-summary"} onClick={activeGame === null ? onNewGame : onContinue}>
                            <span className="menu-action-title"><svg className="icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round"><path d="M9 5l11 7l-11 7z"/></svg>{t(activeGame === null ? "newGame" : "continueGame")}<KeyHint keyName="Enter" stacked/></span>
                            {activeGame !== null && (<small id="menu-session-summary" className="menu-session-summary"><span>{t("menuPlayers", { count: activeGame.playerCount })}</span><span>{t("roundNumber", { number: activeGame.roundNumber })}</span><span className="menu-session-score">{t("menuGameScore", { score: activeGame.score })}</span></small>)}
                        </button>
                    </div>
                    {activeGame !== null && (<button type="button" className="menu-button menu-secondary" onClick={onNewGame}><svg className="icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round"><path d="M12 5v14M5 12h14"/></svg>{t("newGame")}</button>)}
                    <button type="button" className="menu-button menu-secondary" onClick={onTraining}><svg className="icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round"><path d="m2 9 10-5 10 5-10 5zM6 11v6q6 5 12 0v-6M22 9v7"/></svg>{t("startTraining")}</button>
                    {onDuel && (<button type="button" className="menu-button menu-secondary menu-multiplayer" disabled={!!lockReason} title={lockReason} aria-describedby={lockReason ? "menu-lock" : undefined} onClick={onDuel}><svg className="icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round"><circle cx="8" cy="8" r="3.5"/><path d="M2 20v-1a6 6 0 0 1 12 0v1M15 5a3.5 3.5 0 0 1 0 7m2 2c3 .5 5 2.5 5 6"/></svg>{t("localDuel")}{lockReason && <svg aria-hidden="true" className="icon menu-lock" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"><rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3m-4 4v3"/></svg>}</button>)}
                    {onDuel && lockReason && <span id="menu-lock" hidden>{lockReason}</span>}
                    <button type="button" className="menu-button menu-secondary" onClick={onHistory}><Icon name="history"/>{t("gameHistory")}</button>
                    <PreferencesPanel showLabel/>
                    <button type="button" className="menu-button menu-secondary" onClick={onRules}><Icon name="rules"/>{t("gameRules")}</button>
                    <button type="button" className="menu-about" onClick={onAbout}>{t("aboutGame")}</button>
                </nav>
            </section>
            <footer className="menu-footer">
                <span className="menu-version"><span>{WEB_VERSION}</span><span>Browser Edition</span></span>
                <a href="https://egsmrnv.com" target="_blank" rel="noopener noreferrer">egsmrnv.com</a>
            </footer>
        </main>
    );
}
