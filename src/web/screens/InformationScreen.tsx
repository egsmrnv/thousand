import type { ReactElement } from "react";
import { useTranslation } from "../locale-context.ts";
import { ScreenFrame } from "./ScreenFrame.tsx";
import "./results.css";

// ##############
// Information screens.
// Информационные экраны.
// ##############

export function InformationScreen({ kind, onBack }: { readonly kind: "rules" | "about"; readonly onBack: () => void }): ReactElement {
    const { t } = useTranslation();

    return (
        <ScreenFrame title={t(kind === "rules" ? "gameRules" : "aboutGame")} onBack={onBack}>
            {kind === "rules" ? (
                <section className="results-section">
                    <p>{t("rulesIntro")}</p>
                    <p>{t("rulesDeck")}</p>
                    <p>{t("rulesBidding")}</p>
                    <p>{t("rulesBarrel")}</p>
                    <a href="https://github.com/egsmrnv/thousand/blob/main/RULES.md" target="_blank" rel="noopener noreferrer">{t("fullRules")}</a>
                </section>
            ) : (
                <section className="results-section">
                    <h2>Thousand · v0.5.0</h2>
                    <p>{t("aboutDescription")}</p>
                    <a href="https://egsmrnv.com" target="_blank" rel="noopener noreferrer">egsmrnv.com</a>
                    <a href="https://github.com/egsmrnv/thousand" target="_blank" rel="noopener noreferrer">GitHub</a>
                </section>
            )}
        </ScreenFrame>
    );
}
