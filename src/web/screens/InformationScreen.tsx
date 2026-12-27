import type { ReactElement } from "react";
import { useTranslation } from "../locale-context.ts";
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
                <h2>Thousand · v0.5.1-dev.3</h2>
                <p>{t("aboutDescription")}</p>
                <a href="https://egsmrnv.com" target="_blank" rel="noopener noreferrer">egsmrnv.com</a>
                <a href="https://github.com/egsmrnv/thousand" target="_blank" rel="noopener noreferrer">GitHub</a>
            </section>
            <section className="results-section">
                <h2>{t("soundCredits")}</h2>
                <p>{t("interfaceSoundCredits")}</p>
                <p>{t("cardSoundCredits")} <a href="https://anipixels.itch.io/crisp-cards" target="_blank" rel="noopener noreferrer">Crisp Cards · Anipixels</a>. {t("cardSoundDesign")}</p>
                <p>{t("deckSoundCredits")} <a href="https://breathinghuman.itch.io/tabletop-tactile-50-card-board-game-sfx" target="_blank" rel="noopener noreferrer">Tabletop Tactile · breathinghuman</a>.</p>
                <p>{t("eventSoundCredits")}</p>
            </section>
        </ScreenFrame>
    );
}
