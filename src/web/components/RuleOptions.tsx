import type { ReactElement } from "react";
import type { GameRules } from "thousand-game";

import { RULE_OPTIONS } from "../i18n.ts";
import { useTranslation } from "../locale-context.ts";

const RULE_KEYS = Object.keys(RULE_OPTIONS) as (keyof GameRules)[];

export function RuleOptions({ rules, label, onChange, showLegend = true }: { readonly rules: Readonly<GameRules>; readonly label: string; readonly onChange: (rules: GameRules) => void; readonly showLegend?: boolean }): ReactElement {
    const { language, t } = useTranslation();

    return (
        <fieldset className="setup-group" aria-label={showLegend ? undefined : label}>
            {showLegend && <legend>{label}</legend>}
            {RULE_KEYS.map(key => {
                const option = RULE_OPTIONS[key];
                const disabled = option.requires !== undefined && !rules[option.requires];

                return (
                    <label key={key} className="rule-option" data-warning={key === "enableDangerZone"}>
                        <div className="rule-description">
                            <strong>{key === "enableDangerZone" && (<span aria-hidden="true">⚠ </span>)}{option.label[language]}</strong>
                            <small>{option.description[language]}</small>
                            {disabled && option.requires !== undefined && (<small>{t("ruleRequires", { rule: RULE_OPTIONS[option.requires].label[language] })}</small>)}
                        </div>
                        <input type="checkbox" checked={rules[key] === true} disabled={disabled} onChange={event => onChange({ ...rules, [key]: event.target.checked })}/>
                    </label>
                );
            })}
        </fieldset>
    );
}
