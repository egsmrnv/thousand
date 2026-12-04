
import { GAME_PHASES, cutDeck, requestRedeal, raiseBid, passBid, challengeBid, takeTalon, requestTalonRedeal, exchangeCards, declareContract, resignContract, canPlayCard, canDeclareMarriageOnPlay, playCard } from "thousand-game";

import type { GameState } from "thousand-game";
import type { BotDecision, BotDecisionResult } from "./types.ts";

// ##############
// Bot decision execution.
// Исполнение решений компьютерных игроков.
// ##############

/**
 * Передаёт решение бота движку.
 * Passes bot's decision to the engine.
 *
 * (!) The strategy itself never receives GameState.
 * (!) All game state transitions belong to the engine.
 */
export function applyBotDecision(game: GameState, playerId: number, decision: BotDecision): BotDecisionResult {
    if (!game.players.some(player => player.id === playerId))
        throw new Error("Decision player not found.");

    switch (decision.kind)
    {
        // ##############
        // Optional action declined.
        // Отказ от необязательного действия.
        // ##############

        case "skip":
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