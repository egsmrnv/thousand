
import { GAME_PHASES, getActivePlayers, cutDeck, requestRedeal, raiseBid, passBid, canChallengeBid, challengeBid, takeTalon, requestTalonRedeal, exchangeCards, declareContract, resignContract, canPlayCard, canDeclareMarriageOnPlay, playCard } from "thousand-game";

import type { GameState } from "thousand-game";
import type { BotDecision, BotDecisionResult, BotDecisionStage } from "./types.ts";

// ##############
// Bot decision execution.
// Исполнение решений компьютерных игроков.
// ##############

// Only the controller knows which optional invitation was issued.
export function checkDecisionStage(game: GameState, playerId: number, stage: BotDecisionStage): void {
    let valid: boolean;
    switch (stage) {
        case "turn":
            valid = game.currentPlayerId === playerId;
            break;
        case "handReview":
            valid = game.phase === GAME_PHASES.DEALING && getActivePlayers(game).some(player => player.id === playerId && player.hand.length > 0);
            break;
        case "challenge":
            valid = canChallengeBid(game, playerId);
            break;
        case "resignation":
            valid = game.phase === GAME_PHASES.PLAYING && game.contract?.playerId === playerId &&
                game.currentPlayerId === playerId && game.currentTrick.length === 0 && getActivePlayers(game).every(player => player.tricksWon === 0);
            break;
        default:
            valid = false;
    }
    if (!valid)
        throw new Error("Bot decision outside the current stage.");
}

const turnPhases: Partial<Record<BotDecision["kind"], GameState["phase"]>> = {
    cut: GAME_PHASES.CUTTING,
    raiseBid: GAME_PHASES.BIDDING, passBid: GAME_PHASES.BIDDING,
    takeTalon: GAME_PHASES.EXCHANGING, requestTalonRedeal: GAME_PHASES.EXCHANGING, exchangeCards: GAME_PHASES.EXCHANGING,
    declareContract: GAME_PHASES.CONTRACT, playCard: GAME_PHASES.PLAYING
};

export function checkDecisionKind(game: GameState, stage: BotDecisionStage, decision: BotDecision): void {
    let valid: boolean;
    switch (stage) {
        case "handReview":
            valid = decision.kind === "skip" || decision.kind === "requestRedeal";
            break;
        case "challenge":
            valid = decision.kind === "skip" || decision.kind === "challengeBid";
            break;
        case "resignation":
            valid = decision.kind === "skip" || decision.kind === "resignContract";
            break;
        case "turn":
            valid = turnPhases[decision.kind] === game.phase;
            break;
    }
    if (!valid)
        throw new Error("Unexpected bot decision for this stage.");
}

/**
 * Передаёт решение бота движку.
 * Passes bot's decision to the engine.
 *
 * (!) The strategy itself never receives GameState.
 * (!) All game state transitions belong to the engine.
 */
export function applyBotDecision(game: GameState, playerId: number, decision: BotDecision, stage?: BotDecisionStage): BotDecisionResult {
    if (!game.players.some(player => player.id === playerId))
        throw new Error("Decision player not found.");

    if (stage !== undefined)
    {
        checkDecisionStage(game, playerId, stage);
        checkDecisionKind(game, stage, decision);
    }

    switch (decision.kind)
    {
        // ##############
        // Optional action declined.
        // Отказ от необязательного действия.
        // ##############

        case "skip":
            if (stage === undefined)
                checkDecisionStage(game, playerId, game.phase === GAME_PHASES.DEALING ? "handReview" :
                    game.phase === GAME_PHASES.BIDDING ? "challenge" : "resignation");
            return { kind: "skipped" };

        // ##############
        // Cutting.
        // Снятие.
        // ##############

        case "cut":
        {
            // (!) cutDeck() does not receive a player ID.
            // > Validate the acting player before calling it.
            if (game.phase !== GAME_PHASES.CUTTING || game.currentPlayerId !== playerId)
                throw new Error("Player cannot cut the deck.");

            return {
                kind: "cut",
                result: cutDeck(game, decision.count)
            };
        }

        // ##############
        // Dealing.
        // Раздача.
        // ##############

        case "requestRedeal":
            requestRedeal(game, playerId);
            break;

        // ##############
        // Bidding.
        // Торговля.
        // ##############

        case "raiseBid":
            raiseBid(game, playerId, decision.amount);
            break;

        case "passBid":
            passBid(game, playerId);
            break;

        case "challengeBid":
            return {
                kind: "challenge",
                confirmed: challengeBid(game, playerId)
            };

        // ##############
        // Talon and exchange.
        // Прикуп и обмен.
        // ##############

        case "takeTalon":
            if (decision.index !== 0 && decision.index !== 1)
                throw new Error("Invalid talon index.");
            takeTalon(game, playerId, decision.index);
            break;

        case "requestTalonRedeal":
            requestTalonRedeal(game, playerId);
            break;

        case "exchangeCards":
            exchangeCards(game, playerId, decision.transfers);
            break;

        // ##############
        // Contract.
        // Заказ.
        // ##############

        case "declareContract":
            declareContract(game, playerId, decision.amount);
            break;

        case "resignContract":
            resignContract(game, playerId);
            break;

        // ##############
        // Card play.
        // Розыгрыш.
        // ##############

        case "playCard":
        {
            // (!) A programming error must not trigger
            // > an in-game DangerZone penalty.
            if (!canPlayCard(game, playerId, decision.card))
                throw new Error("Bot selected an illegal card.");

            if (typeof decision.declareMarriage !== "boolean")
                throw new Error("Invalid marriage option.");

            if (decision.declareMarriage && !canDeclareMarriageOnPlay(game, playerId, decision.card))
                throw new Error("Bot selected an illegal marriage.");

            return {
                kind: "play",
                result: playCard(game, playerId, decision.card, decision.declareMarriage)
            };
        }

        default:
            throw new Error("Unknown bot decision.");
    }

    return { kind: "applied" };
}