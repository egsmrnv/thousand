import type { ReactElement } from "react";

import { createGameRules } from "thousand-game";

import { usePreferences } from "../preferences/context.ts";
import { KeyHint } from "../components/KeyHint.tsx";
import { PLAYER_COUNTS, TABLE_DISTRIBUTION } from "../game/types.ts";
import type { GameSetup } from "../game/types.ts";

import { RuleOptions } from "../components/RuleOptions.tsx";
import { useTranslation } from "../locale-context.ts";
import { ScreenFrame } from "./ScreenFrame.tsx";

// ##############
// Configuration screen properties.
// Свойства экрана настроек.
// ##############

type ConfigurationScreenProps = {
    readonly setup: GameSetup;

    readonly onChange: (setup: GameSetup) => void;
    readonly onContinue: () => void;
    readonly onBack: () => void;
};

// ##############
// Configuration screen.
// Экран настройки партии.
// ##############

export function ConfigurationScreen({ setup, onChange, onContinue, onBack }: ConfigurationScreenProps): ReactElement {
    const { t } = useTranslation();
    const { preferences: { accessibility } } = usePreferences();
    const distribution = TABLE_DISTRIBUTION[setup.playerCount];

    function resetRules(): void {
        onChange({ ...setup, rules: createGameRules() });
    }

    const resetButton = (<button type="button" className="setup-button" aria-keyshortcuts={accessibility.enableLetterShortcuts ? "R" : undefined} onClick={resetRules}>{t("resetRules")}<KeyHint keyName="R"/></button>);
    const nextButton = (<button type="button" className="setup-button primary" aria-keyshortcuts="Enter" onClick={onContinue}>{t("next")}<KeyHint keyName="Enter"/></button>);

    return (
        <ScreenFrame title={t("newGame")} subtitle={t("configureRules")} onBack={onBack} wide={false} footerNavigation={resetButton} primaryAction={nextButton}>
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

            <RuleOptions rules={setup.rules} label={t("gameRules")} onChange={rules => onChange({ ...setup, rules })}/>
        </ScreenFrame>
    );
}
