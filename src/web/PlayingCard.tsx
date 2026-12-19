import type { ReactElement } from "react";
import gameIconsUrl from "./assets/game-icons.svg?url&no-inline";
import "./playing-card.css";

export type CardStyle = "mixed" | "outline" | "filled";
export type SuitIcon = "spade" | "heart" | "diamonds" | "clubs";
type SuitStyle = Exclude<CardStyle, "mixed">;

const GAME_ICON_NAMES = ["gameBidLeader", "gameBidLeader2", "gameContractor", "gameDealer", "gameMarriage"] as const;

type GameIconName = (typeof GAME_ICON_NAMES)[number];
const NAVIGATION_PATHS = {
    history: "M3 11a9 9 0 1 1 2.6 7.4M3 5v6h6M12 7v5l3 2",
    rules: "M12 6c-3-2-6-2-9-1v14c3-1 6-1 9 1 3-2 6-2 9-1V5c-3-1-6-1-9 1v14",
    exit: "M14 5H5v14h9M10 12h11m-4-4 4 4-4 4"
};

type IconName = keyof typeof NAVIGATION_PATHS | SuitIcon | GameIconName | "cards" | "sun" | "moon" | "plus" | "chevron-down" | "settings" | "x";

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

function isGameIcon(name: IconName): name is GameIconName {
    return GAME_ICON_NAMES.some(gameIcon => gameIcon === name);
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
    if (name === "history" || name === "rules" || name === "exit")
        return <svg className="icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d={NAVIGATION_PATHS[name]}/></svg>;

    const gameIcon = isGameIcon(name);
    const suitIcon = isSuitIcon(name);
    const size = suitIcon ? 28 : 24;
    const href = gameIcon ? `${gameIconsUrl}#${name}` : suitIcon ? suitPath(name, getSuitStyle(style, name)) : `${import.meta.env.BASE_URL}assets/tabler.svg#${getSuitStyle(style)}-${name}`;

    return <svg className="icon" aria-hidden="true" viewBox={`0 0 ${size} ${size}`} preserveAspectRatio="xMidYMid meet">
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
    const corner = <g className="card-index">
        <text x={cornerX} y="37" fontSize="39" textAnchor="middle" fill="currentColor" textLength={rankLength > 2 ? 59 : rank === "10" ? 45 : undefined} lengthAdjust="spacingAndGlyphs">{rank}</text>
        <g transform={`translate(${cornerX - 14} 42)`}>{mark}</g>
    </g>;
    const decoration = <g className="card-decoration" transform="translate(77 1) scale(2.5)">{mark}</g>;
    return <svg className="playing-card" data-ink={suit.red ? "red" : "black"} viewBox="0 0 112 156.8" role="img" aria-label={`${rank} · ${suit.name}`}>
        {compact ? <g fontWeight="500">
            <text x="56" y="73" fontSize="69" textAnchor="middle" fill="currentColor" textLength={rankLength > 2 ? 94 : undefined} lengthAdjust="spacingAndGlyphs">{rank}</text>
            <g transform="translate(27 86) scale(2.07)">{mark}</g>
        </g> : <g fontWeight="600">
            {corner}
            {decoration}
            <g className="card-reverse" transform="rotate(180 56 78.4)">
                {corner}
                {decoration}
            </g>
        </g>}
    </svg>;
}
