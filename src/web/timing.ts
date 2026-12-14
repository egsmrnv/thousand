// ##############
// Game presentation timing.
// Тайминги игрового представления.
// ##############

export type BotSpeed = "slow" | "normal" | "fast";

const SPEED_MULTIPLIERS: Record<BotSpeed, number> = { slow: 0.5, normal: 1, fast: 2 };
const ANIMATION_UNIT_MS = 300;

export const CARD_PLAY_UNITS = 1;
export const CARD_REVIEW_UNITS = 2;
export const CARD_COLLECTION_UNITS = 1;
export const MARRIAGE_ANIMATION_UNITS = 2;
export const TRUMP_ANIMATION_UNITS = 1;
export const DECK_SHUFFLE_UNITS = 3;
export const DECK_CUT_UNITS = 2;
export const DECK_REVIEW_UNITS = 2;
export const DEAL_CARD_UNITS = 1;
export const DEAL_INTERVAL_UNITS = .25;

export function scaleDuration(milliseconds: number, speed: BotSpeed): number {
    return Math.round(milliseconds / SPEED_MULTIPLIERS[speed]);
}

export function getAnimationDuration(units: number, speed: BotSpeed = "normal"): number {
    return scaleDuration(units * ANIMATION_UNIT_MS, speed);
}

export function getTrickReviewUnits(hasRemainingTalon: boolean): number {
    return CARD_REVIEW_UNITS * (hasRemainingTalon ? 2 : 1);
}

export function getTrickAnimationUnits(hasRemainingTalon: boolean): number {
    return getTrickReviewUnits(hasRemainingTalon) + CARD_PLAY_UNITS + CARD_COLLECTION_UNITS * (hasRemainingTalon ? 2 : 1);
}

export function getDeckReviewDuration(dealerChanged: boolean, speed: BotSpeed): number {
    return Math.max(getAnimationDuration(DECK_REVIEW_UNITS, speed), dealerChanged ? 2400 : 1400);
}

export function getDealDuration(cardCount: number, speed: BotSpeed): number {
    return getAnimationDuration(DEAL_CARD_UNITS + (cardCount - 1) * DEAL_INTERVAL_UNITS, speed);
}
