import type { ReactElement } from "react";
import { useTranslation } from "../locale-context.ts";
import { WEB_VERSION } from "../version.ts";
import { ScreenFrame } from "./ScreenFrame.tsx";
import { GameRules } from "./GameRules.tsx";
import "./results.css";

// ##############
// Information screens.
// Информационные экраны.
// ##############

export function InformationScreen({ kind, onBack }: { readonly kind: "rules" | "about"; readonly onBack: () => void }): ReactElement {
    const { t } = useTranslation();

    if (kind === "rules")
        return (<GameRules onBack={onBack}/>);

    return (
        <ScreenFrame title={t("aboutGame")} onBack={onBack}>
            <section className="results-section">
                <h2>Thousand · {WEB_VERSION}</h2>
                <p>{t("aboutDescription")}</p>
                <a href="https://egsmrnv.com" target="_blank" rel="noopener noreferrer">egsmrnv.com</a>
                <a href="https://github.com/egsmrnv/thousand" target="_blank" rel="noopener noreferrer">GitHub</a>
            </section>
            <section className="results-section">
                <h2>{t("soundCredits")}</h2>
                <p>{t("originalSoundCredits")}</p>
            </section>
        </ScreenFrame>
    );
}
