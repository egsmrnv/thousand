import { useState } from "react";
import type { ReactElement } from "react";

import { BOT_IDS, getBotProfile, pickBotIds } from "../../bots/index.ts";

import type { BotId } from "../../bots/index.ts";

import { DesignSettings } from "../DesignSettings.tsx";
import type { Design } from "../DesignSettings.tsx";
import type { GameSetup } from "../game/types.ts";

import "../table.css";
import "./setup.css";

// ##############
// Bot characteristics presentation.
// Представление характеристик ботов.
// ##############

const DIFFICULTY_LABELS = [
    "Лёгкая",
    "Средняя",
    "Высокая"
] as const;

const RISK_LABELS = [
    "Низкий",
    "Средний",
    "Высокий"
] as const;

const BLUFF_LABELS = [
    "Никогда",
    "Иногда",
    "Часто"
] as const;

// ##############
// Opponent selection properties.
// Свойства экрана выбора соперников.
// ##############

type OpponentSelectionProps = {
    readonly setup: GameSetup;

    readonly design: Design;
    readonly onDesignChange: (design: Design) => void;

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

export function OpponentSelection({ setup, design, onDesignChange, onContinue, onBack }: OpponentSelectionProps): ReactElement {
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
        <main className="game-table setup-screen" data-table-theme={design.theme} data-felt={design.felt}>
            <section className="setup-panel">
                <header className="setup-header"><h1>Соперники</h1><p>Выберите компьютерных игроков</p></header>
                <div className="opponent-selection-header">
                    <span aria-live="polite">Выбрано: {selected.length} / {requiredCount}</span>
                    <button type="button" className="setup-button" onClick={randomize}>Случайно</button>
                </div>
                <div className="opponent-grid">
                    {BOT_IDS.map(botId => {
                        const profile = getBotProfile(botId);
                        const isSelected = selected.includes(botId);

                        return (
                            <button type="button" key={botId} className="opponent-card" aria-pressed={isSelected} disabled={!isSelected && isReady} onClick={() => toggleBot(botId)}>
                                <span className="opponent-symbol">{profile.symbol}</span>
                                <strong className="opponent-name">{profile.name.ru}</strong>
                                <div className="opponent-traits">
                                    <small>Сложность: { DIFFICULTY_LABELS[profile.difficulty] }</small>
                                    <small>Риск: { RISK_LABELS[profile.risk] }</small>
                                    <small>Блеф: { BLUFF_LABELS[profile.bluff] }</small>
                                </div>
                            </button>
                        );
                    })}
                </div>
                <footer className="setup-actions">
                    <button type="button" className="setup-button" onClick={onBack}>Назад</button>
                    <button type="button" className="setup-button primary" disabled={!isReady} onClick={confirmSelection}>Создать партию</button>
                </footer>
            </section>
            <DesignSettings design={design}onChange={onDesignChange}/>
        </main>
    );
}