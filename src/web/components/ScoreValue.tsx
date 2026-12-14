import type { ReactElement } from "react";

/**
 * Keeps the authoritative value in the layout and accessibility tree while the displayed value changes.
 * Сохраняет подтверждённое число в раскладке и дереве доступности во время визуального изменения.
 */
export function ScoreValue({ points }: { readonly points: number }): ReactElement {
    return (<span className="score-value"><span className="score-actual">{points}</span><span className="score-animated" aria-hidden="true"/></span>);
}
