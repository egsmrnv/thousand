import type { ReactElement } from "react";

import { createGameRules } from "thousand-game";
import type { GameRules } from "thousand-game";

import { DesignSettings } from "../DesignSettings.tsx";
import type { Design } from "../DesignSettings.tsx";
import type { GameSetup } from "../game/types.ts";

import "../table.css";
import "./setup.css";

// ##############
// Rule presentation.
// Представление игровых правил.
// ##############

type RuleOption = {
    readonly label: string;
    readonly description: string;
    readonly requires?: keyof GameRules;
};

const RULE_OPTIONS: Record<keyof GameRules, RuleOption> = {
    allowRedeal: {
        label: "Пересдачи",
        description: "Разрешить пересдачу при предусмотренных правилами условиях."
    },
    allowAceMarriage: {
        label: "Тузовый марьяж",
        description: "Четыре туза дают 200 очков."
    },
    mustTrump: {
        label: "Обязательный козырь",
        description: "При отсутствии нужной масти необходимо положить козырь, если он есть."
    },
    allowForeignTrumpLead: {
        label: "Заход с чужого козыря",
        description: "Разрешить открывать взятку чужим козырем."
    },
    mustBeat: {
        label: "Обязательно перебивать",
        description: "При возможности необходимо перебивать выигрывающую карту."
    },
    requireTrickBeforeMarriage: {
        label: "Взятка до марьяжа",
        description: "Перед объявлением марьяжа необходимо взять хотя бы одну взятку."
    },
    enablePenalties: {
        label: "Штрафы",
        description: "Включить систему игровых штрафов."
    },
    allowBidBluff: {
        label: "Блеф в торгах",
        description: "Разрешить необоснованные ставки и их оспаривание.",
        requires: "enablePenalties"
    },
    enableScoreReset: {
        label: "Самосвал",
        description: "Обнулить счёт при достижении ровно 555 или -555 очков."
    },
    enableBolts: {
        label: "Болты",
        description: "Учитывать раздачи без единой взятки."
    },
    enableDrums: {
        label: "Барабаны",
        description: "Ограничить количество разрешённых пересдач.",
        requires: "allowRedeal"
    },
    alwaysRevealTalon: {
        label: "Открытый прикуп",
        description: "Всегда показывать выбранный прикуп всем игрокам."
    },
    enableDangerZone: {
        label: "DangerZone",
        description: "Штрафовать за недопустимые игровые ходы.",
        requires: "enablePenalties"
    }
};

const RULE_KEYS = Object.keys(RULE_OPTIONS) as (keyof GameRules)[];

const PLAYER_COUNTS = [2, 3, 4] as const;

// ##############
// Configuration screen properties.
// Свойства экрана настроек.
// ##############

type ConfigurationScreenProps = {
    readonly setup: GameSetup;

    readonly design: Design;
    readonly onDesignChange: (design: Design) => void;

    readonly onChange: (setup: GameSetup) => void;
    readonly onContinue: () => void;
    readonly onBack: () => void;
};

// ##############
// Configuration screen.
// Экран настройки партии.
// ##############

export function ConfigurationScreen({ setup, design, onDesignChange, onChange, onContinue, onBack }: ConfigurationScreenProps): ReactElement {

    function changeRule(key: keyof GameRules): void {
        onChange({ ...setup, rules: { ...setup.rules, [key]: !setup.rules[key] } });
    }

    function resetRules(): void {
        onChange({ ...setup, rules: createGameRules() });
    }

    return (
        <main className="game-table setup-screen" data-table-theme={design.theme} data-felt={design.felt}>
            <section className="setup-panel">

                <header className="setup-header">
                    <h1>Новая партия</h1>
                    <p>Настройте правила игры</p>
                </header>

                <fieldset className="setup-group">
                    <legend>Количество игроков</legend>

                    <div className="segments">
                        {PLAYER_COUNTS.map(count => (
                            <label key={count}>
                                <input type="radio" name="player-count" checked={setup.playerCount === count} onChange={() => onChange({ ...setup, playerCount: count })}/>
                                <span>{count}</span>
                            </label>
                        ))}
                    </div>
                </fieldset>

                <fieldset className="setup-group">
                    <legend>Правила игры</legend>

                    {RULE_KEYS.map(key => {
                        const option = RULE_OPTIONS[key];
                        const disabled = option.requires !== undefined && !setup.rules[option.requires];

                        return (
                            <label key={key} className="rule-option">
                                <div className="rule-description">
                                    <strong>{option.label}</strong>
                                    <small>{option.description}</small>
                                    { disabled && (<small>Неактивно: требуется «{ RULE_OPTIONS[option.requires!].label }»</small> )}
                                </div>
                                <input type="checkbox" checked={setup.rules[key] === true} disabled={disabled} onChange={() => changeRule(key)}/>
                            </label>
                        );
                    })}
                </fieldset>

                <button type="button" className="setup-button" onClick={resetRules}>Сбросить правила</button>

                <footer className="setup-actions">
                    <button type="button" className="setup-button" onClick={onBack}>Назад</button>
                    <button type="button" className="setup-button primary" onClick={onContinue}>Далее</button>
                </footer>

            </section>

            <DesignSettings design={design} onChange={onDesignChange}/>
        </main>
    );
}