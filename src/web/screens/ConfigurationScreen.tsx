import type { ReactElement } from "react";

import { createGameRules } from "thousand-game";
import type { GameRules } from "thousand-game";

import { DesignSettings } from "../DesignSettings.tsx";
import type { Design } from "../DesignSettings.tsx";
import { KeyHint } from "../components/KeyHint.tsx";
import { TABLE_DISTRIBUTION } from "../game/types.ts";
import type { GameSetup } from "../game/types.ts";

import { RULE_OPTIONS } from "../i18n.ts";
import { useTranslation } from "../locale-context.ts";

import "../table.css";
import "./setup.css";

// ##############
// Rule presentation.
// Представление игровых правил.
// ##############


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
    const { language, t } = useTranslation();
    const distribution = TABLE_DISTRIBUTION[setup.playerCount];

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
                    <h1 tabIndex={-1}>{t("newGame")}</h1>
                    <p>{t("configureRules")}</p>
                </header>

                <fieldset className="setup-group">
                    <legend>{t("playerCount")}</legend>

                    <div className="segments">
                        {PLAYER_COUNTS.map(count => (
                            <label key={count}>
                                <input type="radio" name="player-count" checked={setup.playerCount === count} onChange={() => onChange({ ...setup, playerCount: count })}/>
                                <span>{count}</span>
                            </label>
                        ))}
                    </div>
                    <ul className="table-distribution" aria-live="polite" aria-label={t("tableDistribution")}>
                        <li><span aria-hidden="true">{"● ".repeat(distribution.active)}</span>{t("activeDistribution", { players: distribution.active, cards: distribution.hand })}</li>
                        {distribution.dealer && (<li><span aria-hidden="true">◇</span>{t("dealerDistribution")}</li>)}
                        <li><span aria-hidden="true">{"▣ ".repeat(distribution.talons)}</span>{t(distribution.talons === 2 ? "twoTalonDistribution" : "talonDistribution", { cards: distribution.talonSize })}</li>
                    </ul>
                </fieldset>

                <fieldset className="setup-group">
                    <legend>{t("gameRules")}</legend>

                    {RULE_KEYS.map(key => {
                        const option = RULE_OPTIONS[key];
                        const disabled = option.requires !== undefined && !setup.rules[option.requires];

                        return (
                            <label key={key} className="rule-option" data-warning={key === "enableDangerZone"}>
                                <div className="rule-description">
                                    <strong>{key === "enableDangerZone" && (<span aria-hidden="true">⚠ </span>)}{option.label[language]}</strong>
                                    <small>{option.description[language]}</small>
                                    {disabled && option.requires !== undefined && (<small>{t("ruleRequires", { rule: RULE_OPTIONS[option.requires].label[language] })}</small>)}
                                </div>
                                <input type="checkbox" checked={setup.rules[key] === true} disabled={disabled} onChange={() => changeRule(key)}/>
                            </label>
                        );
                    })}
                </fieldset>

                <button type="button" className="setup-button" aria-keyshortcuts="R" onClick={resetRules}>{t("resetRules")}{design.showKeyHints && <KeyHint keyName="R"/>}</button>

                <footer className="setup-actions">
                    <button type="button" className="setup-button" aria-keyshortcuts="Q" onClick={onBack}>{t("back")}{design.showKeyHints && <KeyHint keyName="Q"/>}</button>
                    <button type="button" className="setup-button primary" aria-keyshortcuts="Enter" onClick={onContinue}>{t("next")}{design.showKeyHints && <KeyHint keyName="Enter"/>}</button>
                </footer>

            </section>

            <DesignSettings design={design} onChange={onDesignChange}/>
        </main>
    );
}
