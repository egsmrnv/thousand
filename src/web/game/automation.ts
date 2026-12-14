import { GAME_PHASES } from "thousand-game";
import type { GameController, GameUpdate, TableObservation } from "./types.ts";
import { CARD_PLAY_UNITS, DECK_CUT_UNITS, DECK_SHUFFLE_UNITS, MARRIAGE_ANIMATION_UNITS, PRESENTATION_BUFFER, getAnimationDuration, getDeckReviewDuration, getTrickAnimationUnits, getTrickReviewUnits, scaleDuration } from "../timing.ts";
import type { BotSpeed } from "../timing.ts";

export type { BotSpeed } from "../timing.ts";

// ##############
// Automatic game actions.
// Автоматические действия партии.
// ##############

export type AutomaticAction = "cut" | "deal" | "handReview" | "challenge" | "bid" | "exchange" | "contract" | "resignation" | "play" | "continueTrick" | "score";

// ##############
// Game speed.
// Скорость игры.
// ##############

const ACTION_DELAYS: Record<AutomaticAction, number> = {
    cut: 900,
    deal: 700,
    handReview: 450,
    challenge: 650,
    bid: 850,
    // The local transfer barrier covers the visual sequence. This delay preserves the ordinary bot pace and talon reading time with motion off.
    // Локальный барьер охватывает показ передачи. Эта пауза сохраняет обычный темп ботов и время просмотра прикупа без анимации.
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

export function getAutomaticDelay(action: AutomaticAction, observation: TableObservation, speed: BotSpeed = "normal", gameAnimations = true, presentationElapsed = 0): number {
    let delay = ACTION_DELAYS[action];
    const buffer = gameAnimations ? PRESENTATION_BUFFER : 0;

    // (!) Give the player time to read important game events.
    // (!) Даём игроку время увидеть важные игровые события.
    if (observation.lastPlayPenalized || observation.lastChallenge !== null || observation.lastMarriage !== null)
        delay = Math.max(delay, 1600);

    if (gameAnimations && observation.lastMarriage !== null)
        delay = Math.max(delay, getAnimationDuration(CARD_PLAY_UNITS + MARRIAGE_ANIMATION_UNITS) + buffer);

    if (action === "continueTrick" && observation.lastTrick !== null)
    {
        const hasRemainingTalon = observation.lastTrick.remainingTalon.length > 0;
        const units = gameAnimations ? getTrickAnimationUnits(hasRemainingTalon) : getTrickReviewUnits(hasRemainingTalon);
        delay = Math.max(delay, getAnimationDuration(units) + buffer);
    }

    const scaledDelay = scaleDuration(delay, speed);
    // (!) A bot can think during a transfer. Hand review still starts after dealing.
    // (!) Время передачи входит в паузу бота. Проверка руки начинается после раздачи.
    if (gameAnimations && (action === "exchange" || action === "contract"))
        return Math.max(0, scaledDelay - presentationElapsed);

    if (observation.lastCut !== null && (action === "cut" || action === "deal"))
    {
        const { outcome } = observation.lastCut;
        const units = gameAnimations ? DECK_CUT_UNITS + (outcome === 0 ? 0 : DECK_SHUFFLE_UNITS) : 0;
        const sequence = getAnimationDuration(units, speed) + getDeckReviewDuration(outcome === 2, speed);
        return Math.max(scaledDelay, sequence + scaleDuration(buffer, speed));
    }

    if (gameAnimations && action === "cut")
        return Math.max(scaledDelay, getAnimationDuration(DECK_SHUFFLE_UNITS, speed) + scaleDuration(buffer, speed));

    return scaledDelay;
}

// ##############
// Automatic action execution.
// Исполнение автоматического действия.
// ##############

export function runAutomaticAction(controller: GameController, action: AutomaticAction): GameUpdate | void {
    if (getAutomaticAction(controller.getObservation()) !== action)
        throw new Error("Automatic action is no longer available.");

    switch (action) {
        case "cut":
            return controller.cutBot();

        case "deal":
            return controller.deal();

        case "handReview":
            return controller.reviewBot();

        case "challenge":
            return controller.challengeBot();

        case "bid":
            controller.bidBot();
            break;

        case "exchange":
            return controller.exchangeBot();

        case "contract":
            controller.orderBot();
            break;

        case "resignation":
            controller.reviewBotResignation();
            break;

        case "play":
            return controller.playBot();

        case "continueTrick":
            controller.continueTrick();
            break;

        case "score":
            return controller.score();
    }
}
