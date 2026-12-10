import type { ReactElement } from "react";
import type { CardFace, CardStyle, SuitIcon } from "../../src/web/PlayingCard.tsx";
import suitSprite from "./assets/suits.svg?url&no-inline";

function defaultSuitStyle(icon?: SuitIcon): CardStyle {
    return icon === "spade" || icon === "heart" ? "filled" : "outline";
}

export function StudioSuit({ icon, style = defaultSuitStyle(icon) }: { icon: SuitIcon; style?: CardStyle }): ReactElement {
    return <svg className="icon" aria-hidden="true" viewBox="0 0 28 28">
        <use href={`${suitSprite}#${style}-${icon}`} width="28" height="28" />
    </svg>;
}

interface StudioCardProps extends CardFace {
    style?: CardStyle;
    compact?: boolean;
}

export function StudioCard({ rank, suit, style = defaultSuitStyle("icon" in suit.mark ? suit.mark.icon : undefined), compact = false }: StudioCardProps): ReactElement {
    const rankLength = Array.from(rank).length;
    const cornerX = rankLength > 2 ? 36 : 27;
    const mark = "icon" in suit.mark
        ? <use href={`${suitSprite}#${style}-${suit.mark.icon}`} width="28" height="28" />
        : <text x="14" y="23" textAnchor="middle" fontSize="26"
            fill={style === "filled" ? "currentColor" : "none"} stroke="currentColor"
            strokeWidth={style === "filled" ? 0 : 0.7}
            textLength={Array.from(suit.mark.text).length > 1 ? 26 : undefined}
            lengthAdjust="spacingAndGlyphs">{suit.mark.text}</text>;
    const corner = <g>
        <text x={cornerX} y="37" fontSize="39" textAnchor="middle" fill="currentColor"
            textLength={rankLength > 2 ? 59 : rank === "10" ? 45 : undefined}
            lengthAdjust="spacingAndGlyphs">{rank}</text>
        <g transform={`translate(${cornerX - 14} 42)`}>{mark}</g>
    </g>;
    return <svg className="playing-card studio-card" data-ink={suit.red ? "red" : "black"}
        viewBox="0 0 112 156.8" role="img" aria-label={`${rank} · ${suit.name}`}>
        {compact ? <g fontWeight="500">
            <text x="56" y="73" fontSize="69" textAnchor="middle" fill="currentColor"
                textLength={rankLength > 2 ? 94 : undefined} lengthAdjust="spacingAndGlyphs">{rank}</text>
            <g transform="translate(27 86) scale(2.07)">{mark}</g>
        </g> : <g fontWeight="600">
            <g className="studio-card-index">{corner}</g>
            <g className="studio-card-decoration">
                <g transform="translate(77 1) scale(2.5)">{mark}</g>
                <g transform="rotate(180 56 78.4)">
                    {corner}
                    <g transform="translate(77 1) scale(2.5)">{mark}</g>
                </g>
            </g>
        </g>}
    </svg>;
}
