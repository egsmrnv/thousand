import type { ReactElement, ReactNode } from "react";
import { usePreferences } from "../preferences/context.ts";
import { PreferencesPanel } from "../preferences/PreferencesPanel.tsx";
import { KeyHint } from "../components/KeyHint.tsx";
import { useTranslation } from "../locale-context.ts";
import "../table.css";
import "./setup.css";

// ##############
// Common secondary screen.
// Общий дополнительный экран.
// ##############

type ScreenFrameProps = {
    readonly title: string;
    readonly onBack: () => void;
    readonly children: ReactNode;
};

export function ScreenFrame({ title, onBack, children }: ScreenFrameProps): ReactElement {
    const { t } = useTranslation();
    const { preferences: { appearance, accessibility } } = usePreferences();

    return (
        <main className="game-table setup-screen" data-table-theme={appearance.theme} data-felt={appearance.felt}>
            <section className="setup-panel results-panel scroll-panel">
                <header className="setup-header"><h1 tabIndex={-1}>{title}</h1></header>
                {children}
                <footer className="setup-actions">
                    <button type="button" className="setup-button" aria-keyshortcuts={accessibility.enableLetterShortcuts ? "Q" : undefined} onClick={onBack}>{t("back")}<KeyHint keyName="Q"/></button>
                </footer>
            </section>
            <PreferencesPanel/>
        </main>
    );
}
