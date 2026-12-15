import type { ReactElement, ReactNode } from "react";

import { DEFAULT_GAME_RULES } from "thousand-game";
import type { Card } from "thousand-game";

import { Icon, PlayingCard } from "../PlayingCard.tsx";
import { toCardFace } from "../game/card-adapter.ts";
import { RULE_OPTIONS } from "../i18n.ts";
import { useTranslation } from "../locale-context.ts";
import { usePreferences } from "../preferences/context.ts";

export function RuleNote({ rule, labelSuffix, children }: { readonly rule: keyof typeof RULE_OPTIONS; readonly labelSuffix?: string; readonly children?: ReactNode }): ReactElement {
    const { language, t } = useTranslation();

    return (
        <div className="guide-rule">
            <div>
                <Icon name="settings"/>
                <strong>{RULE_OPTIONS[rule].label[language]}{labelSuffix}</strong>
                <small>{t(DEFAULT_GAME_RULES[rule] ? "guideOn" : "guideOff")}</small>
            </div>
            {children && <p>{children}</p>}
        </div>
    );
}

export function ExampleCard({ rank, suit, inHand = false }: Card & { readonly inHand?: boolean }): ReactElement {
    const { language } = useTranslation();
    const { preferences: { appearance, accessibility: { cardLayout } } } = usePreferences();

    return <PlayingCard {...toCardFace({ rank, suit }, language)} style={appearance.style} compact={inHand ? cardLayout === "compact" : cardLayout !== "full"}/>;
}
