import type { ReactElement } from "react";
import "./playing-card.css";

export type CardStyle = "outline" | "filled";
export type SuitIcon = "spade" | "heart" | "diamonds" | "clubs";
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

function iconPath(name: IconName, style: CardStyle): string {
    return `${import.meta.env.BASE_URL}assets/tabler.svg#${style}-${name}`;
}

export function Icon({ name, style = "outline" }: { name: IconName; style?: CardStyle }): ReactElement {
    return <svg className="icon" aria-hidden="true" viewBox="0 0 24 24">
        <use href={iconPath(name, style)} width="24" height="24" />
    </svg>;
}

// The same 100 × 140 face scales from a deck thumbnail to the full table.
// Единый рисунок 100 × 140 масштабируется от миниатюры до карты на столе.
interface PlayingCardProps extends CardFace {
    style?: CardStyle;
    compact?: boolean;
}

export function PlayingCard({ rank, suit, style = "outline", compact = false }: PlayingCardProps): ReactElement {
    const rankLength = Array.from(rank).length;
    const mark = "icon" in suit.mark
        ? <use href={iconPath(suit.mark.icon, style)} width="24" height="24" />
        : <text x="12" y="19" textAnchor="middle" fontSize="20" fill={style === "filled" ? "currentColor" : "none"}
            stroke="currentColor" strokeWidth={style === "filled" ? 0 : 0.7}
            textLength={Array.from(suit.mark.text).length > 1 ? 22 : undefined}
            lengthAdjust="spacingAndGlyphs">{suit.mark.text}</text>;
    const corner = <g>
        <text x="15" y="21" textAnchor="middle" fontSize="20" fill="currentColor"
            textLength={rankLength > 1 ? Math.min(36, 11 * rankLength) : undefined}
            lengthAdjust="spacingAndGlyphs">{rank}</text>
        <g transform="translate(7 25) scale(.67)">{mark}</g>
    </g>;
    // Widen the corner inset for custom labels so they stay on the face.
    // Длинным подписям даём дополнительный отступ от края.
    const inset = rankLength > 2 ? 7 : 0;
    return <svg className="playing-card" data-ink={suit.red ? "red" : "black"}
        viewBox="0 0 100 140" role="img" aria-label={`${rank} · ${suit.name}`}>
        {compact ? <g>
            <text x="50" y="57" fontSize="45" textAnchor="middle" fill="currentColor"
                textLength={rankLength > 2 ? 80 : undefined} lengthAdjust="spacingAndGlyphs">{rank}</text>
            <g transform="translate(28 68) scale(1.83)">{mark}</g>
        </g> : <g>
            <g transform={`translate(${inset} 0)`}>{corner}</g>
            <g transform="translate(27 47) scale(1.917)">{mark}</g>
            <g transform={`rotate(180 50 70) translate(${inset} 0)`}>{corner}</g>
        </g>}
    </svg>;
}
