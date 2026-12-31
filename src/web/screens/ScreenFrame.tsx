import { useId, useState } from "react";
import type { ReactElement, ReactNode, Ref, UIEvent } from "react";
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
    readonly subtitle?: string;
    readonly onBack: () => void;
    readonly children: ReactNode;
    readonly wide?: boolean;
    readonly showPreferences?: boolean;
    readonly contentRef?: Ref<HTMLDivElement>;
    readonly footerNavigation?: ReactNode;
    readonly primaryAction?: ReactNode;
};

export function ScreenFrame({ title, subtitle, onBack, children, wide = true, showPreferences = true, contentRef, footerNavigation, primaryAction }: ScreenFrameProps): ReactElement {
    const { t } = useTranslation();
    const { preferences: { appearance, accessibility } } = usePreferences();
    const titleId = useId();
    const [compactTitle, setCompactTitle] = useState(false);

    function handleScroll(event: UIEvent<HTMLDivElement>): void {
        const { scrollTop } = event.currentTarget;

        // Keep the thresholds apart so the height change cannot toggle the title back.
        // Разносим пороги, чтобы изменение высоты не переключало заголовок обратно.
        if (scrollTop >= 48)
            setCompactTitle(true);
        else if (scrollTop <= 1)
            setCompactTitle(false);
    }

    return (
        <main className="game-table setup-screen screen-frame" data-table-theme={appearance.theme} data-felt={appearance.felt}>
            <section className={`setup-panel screen-frame-panel${wide ? " results-panel" : ""}`}>
                <header className="setup-header screen-frame-header" data-compact={compactTitle}>
                    <h1 id={titleId} tabIndex={-1}>{title}</h1>
                    {subtitle !== undefined && <p>{subtitle}</p>}
                </header>
                <div ref={contentRef} className="screen-frame-content scroll-panel" role="region" aria-labelledby={titleId} tabIndex={0} onScroll={handleScroll}>
                    {children}
                </div>
                <footer className="screen-frame-footer">
                    {footerNavigation}
                    <div className="setup-actions">
                        <button type="button" className="setup-button" aria-keyshortcuts={accessibility.enableLetterShortcuts ? "Q" : undefined} onClick={onBack}>{t("back")}<KeyHint keyName="Q"/></button>
                        {primaryAction}
                    </div>
                </footer>
            </section>
            {showPreferences && <PreferencesPanel/>}
        </main>
    );
}
