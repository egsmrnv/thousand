import { useState } from "react";
import type { ReactElement } from "react";

import { BOT_IDS, getBotProfile, pickBotIds } from "../../bots/index.ts";

import type { BotId } from "../../bots/index.ts";

import { PreferencesPanel } from "../preferences/PreferencesPanel.tsx";
import { usePreferences } from "../preferences/context.ts";
import { KeyHint } from "../components/KeyHint.tsx";
import type { GameSetup } from "../game/types.ts";

import { useTranslation } from "../locale-context.ts";
import type { MessageKey } from "../i18n.ts";

import "../table.css";
import "./setup.css";

// ##############
// Bot characteristics presentation.
// Представление характеристик ботов.
// ##############

const DIFFICULTY_LABELS = ["difficultyEasy", "difficultyNormal", "difficultyHard"] as const satisfies readonly MessageKey[];
const RISK_LABELS = ["riskLow", "riskMedium", "riskHigh"] as const satisfies readonly MessageKey[];
const BLUFF_LABELS = ["bluffNever", "bluffOccasional", "bluffFrequent"] as const satisfies readonly MessageKey[];

// ##############
// Opponent selection properties.
// Свойства экрана выбора соперников.
// ##############

type OpponentSelectionProps = {
    readonly setup: GameSetup;

    readonly onContinue: (opponents: readonly BotId[]) => void;
    readonly onBack: () => void;
};

// ##############
// Independent identity random source.
// Независимый источник выбора персонажей.
// ##############

function identityRandom(): number {
    const values = new Uint32Array(1);

    crypto.getRandomValues(values);

    return values[0] / 2 ** 32;
}

// ##############
// Opponent selection.
// Выбор компьютерных соперников.
// ##############

export function OpponentSelection({ setup, onContinue, onBack }: OpponentSelectionProps): ReactElement {
    const { language, t } = useTranslation();
    const { preferences: { appearance, accessibility } } = usePreferences();
    const [selected, setSelected] = useState<BotId[]>([]);

    const requiredCount = setup.playerCount - 1;
    const isReady = selected.length === requiredCount;

    // ##############
    // Manual selection.
    // Ручной выбор.
    // ##############

    function toggleBot(botId: BotId): void {
        setSelected(current => {
            if (current.includes(botId))
                return current.filter(id => id !== botId);

            if (current.length >= requiredCount)
                return current;

            return [...current, botId];
        });
    }

    // ##############
    // Random selection.
    // Случайный выбор.
    // ##############

    function randomize(): void {
        setSelected(pickBotIds(requiredCount, identityRandom));
    }

    function confirmSelection(): void {
        if (isReady)
            onContinue([...selected]);
    }

    return (
        <main className="game-table setup-screen" data-table-theme={appearance.theme} data-felt={appearance.felt}>
            <section className="setup-panel scroll-panel">
                <header className="setup-header"><h1 tabIndex={-1}>{t("opponents")}</h1><p>{t("selectOpponents")}</p></header>
                <div className="opponent-selection-header">
                    <span aria-live="polite">{t("selected", { count: selected.length, total: requiredCount })}</span>
                    <button type="button" className="setup-button" aria-keyshortcuts={accessibility.enableLetterShortcuts ? "R" : undefined} onClick={randomize}>{t("random")}<KeyHint keyName="R"/></button>
                </div>
                <div className="opponent-grid">
                    {BOT_IDS.map(botId => {
                        const profile = getBotProfile(botId);
                        const isSelected = selected.includes(botId);

                        return (
                            <button type="button" key={botId} className="opponent-card" aria-pressed={isSelected} disabled={!isSelected && isReady} onClick={() => toggleBot(botId)}>
                                <span className="opponent-symbol">{profile.symbol}</span>
                                <strong className="opponent-name">{profile.name[language]}</strong>
                                <div className="opponent-traits">
                                    <small>{t("difficulty")}: <span data-level={profile.difficulty}>{t(DIFFICULTY_LABELS[profile.difficulty])}</span></small>
                                    <small>{t("risk")}: <span data-level={profile.risk}>{t(RISK_LABELS[profile.risk])}</span></small>
                                    <small>{t("bluff")}: <span data-level={profile.bluff}>{t(BLUFF_LABELS[profile.bluff])}</span></small>
                                </div>
                            </button>
                        );
                    })}
                </div>
                <footer className="setup-actions">
                    <button type="button" className="setup-button" aria-keyshortcuts={accessibility.enableLetterShortcuts ? "Q" : undefined} onClick={onBack}>{t("back")}<KeyHint keyName="Q"/></button>
                    <button type="button" className="setup-button primary" aria-keyshortcuts="Enter" disabled={!isReady} onClick={confirmSelection}>{t("createGame")}<KeyHint keyName="Enter"/></button>
                </footer>
            </section>
            <PreferencesPanel/>
        </main>
    );
}
