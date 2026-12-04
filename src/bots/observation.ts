
import { GAME_PHASES, BID_STEP, getActivePlayers, canRequestRedeal, canRaiseBid, canPassBid, canTakeTalon, getVisibleTalon, canRequestTalonRedeal, getMinContract, getMaxContract, canResignContract, getPlayerLegalMoves, canDeclareMarriageOnPlay } from "thousand-game";

import type { GameState, Card } from "thousand-game";
import type { PlayerObservation, PublicPlayerState, PlayerActions } from "./types.ts";

// ##############
// Player observation helpers.
// Вспомогательные функции наблюдения.
// ##############

function copyCards(cards: readonly Card[]): Card[] {
    return cards.map(card => ({ suit: card.suit, rank: card.rank }));
}

/**
 * Возвращает общедоступную информацию об игроках.
 * Returns public information about players.
 *
 * (!) Opponents' hands must remain hidden.
 */
function getPublicPlayers(game: GameState): PublicPlayerState[] {
    const activeIds = new Set(getActivePlayers(game).map(player => player.id));

    return game.players.map(player => ({
        playerId: player.id,
        isActive: activeIds.has(player.id),

        handSize: player.hand.length,

        totalPoints: player.totalPoints,
        roundPoints: player.roundPoints,
        tricksWon: player.tricksWon,

        bolts: player.bolts,
        drumsRemaining: player.drumsRemaining,
        barrelAttemptsUsed: player.barrelAttemptsUsed
    }));
}

// ##############
// Available player actions.
// Доступные игроку действия.
// ##############

/**
 * Определяет доступные игроку действия.
 * Determines available player actions.
 *
 * (!) Game rules are validated by the engine.
 * (!) Игровые правила проверяются движком.
 */
function getPlayerActions(game: GameState, playerId: number): PlayerActions {
    const bidding = game.bidding;
    const activePlayers = getActivePlayers(game);
    const isActive = activePlayers.some(player => player.id === playerId);
    const isCurrent = game.currentPlayerId === playerId;

    // ##############
    // Cutting.
    // Снятие колоды.
    // ##############

    const maxCutCount = game.phase === GAME_PHASES.CUTTING && isCurrent ? game.deck.length - 1 : null;

    // ##############
    // Bidding and challenge.
    // Торговля и оспаривание.
    // ##############

    const nextBid = bidding === null ? null : bidding.currentBid + BID_STEP;
    const canRaise = nextBid !== null && canRaiseBid(game, playerId, nextBid);

    // (!) Passed players may still challenge.
    // > Never expose the actual bluff status.
    const canChallenge = game.phase === GAME_PHASES.BIDDING && game.rules.enablePenalties && game.rules.allowBidBluff && bidding !== null && bidding.challengeOpen && bidding.highestBidderId !== playerId && isActive;

    // ##############
    // Talon selection.
    // Выбор прикупа.
    // ##############

    const talonChoices: (0 | 1)[] = [];

    if (canTakeTalon(game, playerId, 0))
        talonChoices.push(0);

    if (canTakeTalon(game, playerId, 1))
        talonChoices.push(1);

    // ##############
    // Card exchange.
    // Обмен картами.
    // ##############

    const exchangeRecipients = game.phase === GAME_PHASES.EXCHANGING && game.exchange !== null && bidding?.highestBidderId === playerId && isCurrent && isActive ? activePlayers.filter(player => player.id !== playerId).map(player => player.id) : [];

    // ##############
    // Card play and marriages.
    // Розыгрыш карт и марьяжи.
    // ##############

    const legalMoves = getPlayerLegalMoves(game, playerId);
    const marriageMoves = legalMoves.filter(card => canDeclareMarriageOnPlay(game, playerId, card));

    // (!) Only legal moves are provided to bots,
    // > even when DangerZone is enabled.
    return {
        maxCutCount: maxCutCount,

        canRequestRedeal: canRequestRedeal(game, playerId),

        nextBid: canRaise ? nextBid : null,
        canPass: canPassBid(game, playerId),
        canChallenge: canChallenge,

        talonChoices: talonChoices,
        canRequestTalonRedeal: canRequestTalonRedeal(game, playerId),

        exchangeRecipients: exchangeRecipients,

        minContract: getMinContract(game, playerId),
        maxContract: getMaxContract(game, playerId),

        canResign: canResignContract(game, playerId),

        legalMoves: copyCards(legalMoves),
        marriageMoves: copyCards(marriageMoves)
    };
}

// ##############
// Player observation.
// Наблюдение за игровым состоянием.
// ##############

/**
 * Формирует ограниченное наблюдение за партией.
 * Creates a restricted player observation.
 *
 * @param game - Current game state. / Состояние партии.
 * @param playerId - Observing player. / Наблюдающий игрок.
 *
 * (!) Never exposes the complete GameState.
 * (!) Never exposes opponents' hands.
 * (!) Never exposes hidden talon cards.
 * (!) Never exposes the deck order.
 */
export function createPlayerObservation(game: GameState, playerId: number): PlayerObservation {
    const player = game.players.find(player => player.id === playerId);

    if (player === undefined)
        throw new Error("Observation player not found.");

    const bidding = game.bidding;
    const contract = game.contract;

    return {
        playerId: playerId,

        phase: game.phase,
        roundNumber: game.roundNumber,

        // (!) Copy the current game rules.
        rules: { ...game.rules },

        dealerId: game.dealerId,
        currentPlayerId: game.currentPlayerId,

        // (!) Only the observing player's hand.
        hand: copyCards(player.hand),

        players: getPublicPlayers(game),

        cutting: {
            jackCount: game.cutting.jackCount,
            nineCount: game.cutting.nineCount
        },

        bidding: bidding === null ? null : {
            currentBid: bidding.currentBid,
            highestBidderId: bidding.highestBidderId,
            passedPlayerIds: [...bidding.passedPlayerIds],
            hasRaised: bidding.hasRaised,
            challengeOpen: bidding.challengeOpen
        },

        contract: contract === null ? null : {
            playerId: contract.playerId,
            amount: contract.amount,
            resigned: contract.resigned
        },

        trump: { ...game.trump },

        currentTrick: game.currentTrick.map(play => ({
            playerId: play.playerId,
            card: {
                suit: play.card.suit,
                rank: play.card.rank
            }
        })),

        // (!) The engine determines talon visibility.
        visibleTalon: copyCards(
            getVisibleTalon(game, playerId)
        ),

        actions: getPlayerActions(game, playerId),

        winnerId: game.winnerId
    };
}