import { GAME_PHASES } from "thousand-game";
import type { GameController, TableObservation } from "./types.ts";

// ##############
// Automatic game actions.
// Автоматические действия партии.
// ##############

export type AutomaticAction = "cut" | "deal" | "handReview" | "challenge" | "bid" | "exchange" | "contract" | "resignation" | "play" | "continueTrick" | "score";

// ##############
// Game speed.
// Скорость игры.
// ##############

export type BotSpeed = "slow" | "normal" | "fast";

const SPEED_MULTIPLIERS: Record<BotSpeed, number> = {
    slow: 0.5,
    normal: 1,
    fast: 2
};

const ACTION_DELAYS: Record<AutomaticAction, number> = {
    cut: 900,
    deal: 700,
    handReview: 450,
    challenge: 650,
    bid: 850,
    exchange: 1000,
    contract: 900,
    resignation: 800,
    play: 850,
    continueTrick: 1600,
    score: 500
};

// ##############
// Automatic action selection.
// Определение автоматического действия.
// ##############

/**
 * Returns the next automatic action based on the current observation.
 * Возвращает следующее автоматическое действие на основе наблюдения.
 *
 * (!) Never makes decisions on behalf of the human player.
 * (!) Не принимает решения за человека.
 */
export function getAutomaticAction(observation: TableObservation): AutomaticAction | null {
    const { phase, playerId, currentPlayerId } = observation;

    if (observation.lastTrick !== null)
        return "continueTrick";

    if (phase === GAME_PHASES.SCORING)
        return observation.roundResult === null ? "score" : null;

    if (observation.handReviewPlayerId !== null)
        return observation.handReviewPlayerId === playerId ? null : "handReview";

    if (observation.challengePlayerId !== null)
        return observation.challengePlayerId === playerId ? null : "challenge";

    if (observation.resignationPlayerId !== null)
        return observation.resignationPlayerId === playerId ? null : "resignation";

    if (phase === GAME_PHASES.DEALING && observation.deckCount > 0)
        return "deal";

    if (currentPlayerId === null || currentPlayerId === playerId)
        return null;

    switch (phase) {
        case GAME_PHASES.CUTTING:
            return "cut";

        case GAME_PHASES.BIDDING:
            return "bid";

        case GAME_PHASES.EXCHANGING:
            return "exchange";

        case GAME_PHASES.CONTRACT:
            return "contract";

        case GAME_PHASES.PLAYING:
            return "play";

        default:
            return null;
    }
}

export function getAutomaticPlayerId(action: AutomaticAction | null, observation: TableObservation): number | null {
    switch (action) {
        case "handReview": return observation.handReviewPlayerId;
        case "challenge": return observation.challengePlayerId;
        case "resignation": return observation.resignationPlayerId;
        case "cut":
        case "bid":
        case "exchange":
        case "contract":
        case "play": return observation.currentPlayerId;
        default: return null;
    }
}

// ##############
// Automatic action delay.
// Задержка автоматического действия.
// ##############

export function getAutomaticDelay(action: AutomaticAction, observation: TableObservation, speed: BotSpeed = "normal"): number {
    let delay = ACTION_DELAYS[action];

    // (!) Give the player time to read important game events.
    // (!) Даём игроку время увидеть важные игровые события.
    if (observation.lastPlayPenalized || observation.lastChallenge !== null || observation.lastMarriage !== null)
        delay = Math.max(delay, 1600);

    const scaledDelay = Math.round(delay / SPEED_MULTIPLIERS[speed]);
    if (observation.lastCut !== null && (action === "cut" || action === "deal"))
        return Math.max(scaledDelay, observation.lastCut.outcome === 2 ? 2400 : 1400);

    return scaledDelay;
}

// ##############
// Automatic action execution.
// Исполнение автоматического действия.
// ##############

export function runAutomaticAction(controller: GameController, action: AutomaticAction): void {
    if (getAutomaticAction(controller.getObservation()) !== action)
        throw new Error("Automatic action is no longer available.");

    switch (action) {
        case "cut":
            controller.cutBot();
            break;

        case "deal":
            controller.deal();
            break;

        case "handReview":
            controller.reviewBot();
            break;

        case "challenge":
            controller.challengeBot();
            break;

        case "bid":
            controller.bidBot();
            break;

        case "exchange":
            controller.exchangeBot();
            break;

        case "contract":
            controller.orderBot();
            break;

        case "resignation":
            controller.reviewBotResignation();
            break;

        case "play":
            controller.playBot();
            break;

        case "continueTrick":
            controller.continueTrick();
            break;

        case "score":
            controller.score();
            break;
    }
}
