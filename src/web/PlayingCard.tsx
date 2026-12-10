import type { ReactElement } from "react";
import "./playing-card.css";

export type CardStyle = "mixed" | "outline" | "filled";
export type SuitIcon = "spade" | "heart" | "diamonds" | "clubs";
type SuitStyle = Exclude<CardStyle, "mixed">;
type IconName = SuitIcon | "cards" | "sun" | "moon" | "plus" | "chevron-down" | "settings" | "x";

export interface VisualSuit {
    name: string;
    red?: boolean;
    mark: { icon: SuitIcon } | { text: string };
}

export interface CardFace {
    rank: string;
    suit: VisualSuit;
}

export const suits: Record<SuitIcon, VisualSuit> = {
    spade: { name: "Пики", mark: { icon: "spade" } },
    heart: { name: "Черви", red: true, mark: { icon: "heart" } },
    diamonds: { name: "Бубны", red: true, mark: { icon: "diamonds" } },
    clubs: { name: "Трефы", mark: { icon: "clubs" } }
};

function isSuitIcon(name: IconName): name is SuitIcon {
    return Object.hasOwn(suits, name);
}

function getSuitStyle(style: CardStyle, icon?: SuitIcon): SuitStyle {
    if (style !== "mixed")
        return style;

    return icon === "spade" || icon === "heart" ? "filled" : "outline";
}

function suitPath(name: SuitIcon, style: SuitStyle): string {
    return `${import.meta.env.BASE_URL}assets/suits.svg#${style}-${name}`;
}

export function Icon({ name, style = "mixed" }: { name: IconName; style?: CardStyle }): ReactElement {
    const suitIcon = isSuitIcon(name);
    const size = suitIcon ? 28 : 24;
    const href = suitIcon ? suitPath(name, getSuitStyle(style, name)) : `${import.meta.env.BASE_URL}assets/tabler.svg#${getSuitStyle(style)}-${name}`;

    return <svg className="icon" aria-hidden="true" viewBox={`0 0 ${size} ${size}`}>
        <use href={href} width={size} height={size}/>
    </svg>;
}

// The same SVG scales from a deck thumbnail to the full table.
// Единый SVG масштабируется от миниатюры до карты на столе.
interface PlayingCardProps extends CardFace {
    style?: CardStyle;
    compact?: boolean;
}

export function PlayingCard({ rank, suit, style = "mixed", compact = false }: PlayingCardProps): ReactElement {
    const rankLength = Array.from(rank).length;
    const cornerX = rankLength > 2 ? 36 : 27;
    const suitStyle = getSuitStyle(style, "icon" in suit.mark ? suit.mark.icon : undefined);
    const mark = "icon" in suit.mark
        ? <use href={suitPath(suit.mark.icon, suitStyle)} width="28" height="28"/>
        : <text x="14" y="23" textAnchor="middle" fontSize="26" fill={suitStyle === "filled" ? "currentColor" : "none"} stroke="currentColor" strokeWidth={suitStyle === "filled" ? 0 : 0.7} textLength={Array.from(suit.mark.text).length > 1 ? 26 : undefined} lengthAdjust="spacingAndGlyphs">{suit.mark.text}</text>;
    // Widen the corner inset for custom labels so they stay on the face.
    // Длинным подписям даём дополнительный отступ от края.
    const corner = <g>
        <text x={cornerX} y="37" fontSize="39" textAnchor="middle" fill="currentColor" textLength={rankLength > 2 ? 59 : rank === "10" ? 45 : undefined} lengthAdjust="spacingAndGlyphs">{rank}</text>
        <g transform={`translate(${cornerX - 14} 42)`}>{mark}</g>
    </g>;
    return <svg className="playing-card" data-ink={suit.red ? "red" : "black"} viewBox="0 0 112 156.8" role="img" aria-label={`${rank} · ${suit.name}`}>
        {compact ? <g fontWeight="500">
            <text x="56" y="73" fontSize="69" textAnchor="middle" fill="currentColor" textLength={rankLength > 2 ? 94 : undefined} lengthAdjust="spacingAndGlyphs">{rank}</text>
            <g transform="translate(27 86) scale(2.07)">{mark}</g>
        </g> : <g fontWeight="600">
            <g className="card-index">{corner}</g>
            <g className="card-decoration">
                <g transform="translate(77 1) scale(2.5)">{mark}</g>
                <g transform="rotate(180 56 78.4)">
                    {corner}
                    <g transform="translate(77 1) scale(2.5)">{mark}</g>
                </g>
            </g>
        </g>}
    </svg>;
}
