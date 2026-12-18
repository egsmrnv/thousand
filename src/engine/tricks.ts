import { getActivePlayers, applyPenalty, restartUnplayedRound } from "./state.ts";
import { RANKS, GAME_PHASES, MARRIAGE_ACE_POINTS } from "./constants.ts";
import { DEFAULT_GAME_RULES } from "./settings.ts";
import type { GameRules } from "./settings.ts";
import { copyCard, getCardId, getCardsPoints, findMarriages, findAceMarriage, getMarriagePoints } from "./cards.ts";
import type { Card, Suit, PlayedCard, GameState, PlayerState, TrickResult, PlayCardResult, MarriageDeclaration } from "./types.ts";

/**
 * @param challenger Card challenging the current winner (if it wins return true). / Карта которая будет сравниваться с текущей (если она будет сильнее то true)
 * @param currentWinner Current winning card. / Текущая  карта, которая пока выигрывает взятку
 * @param trump Current trump suit (null if no trump). Козырная масть (null если нет козыря)
 * @returns True if the challenger beats the current winner, false otherwise. / Возвращает true, если новая карта (challenger) побеждает текущую выигрывающую карту, false в противном случае.
*/
export function beats(challenger: Card, currentWinner: Card, trump: Suit | null): boolean {
    return (challenger.suit === currentWinner.suit && challenger.rank < currentWinner.rank) || (trump !== null && challenger.suit === trump && currentWinner.suit !== trump);
}

function getSuitMoves(hand: readonly Card[], leadingSuit: Suit | null, trump: Suit | null, isTrumpOwner: boolean, rules: Readonly<GameRules>): readonly Card[] {
    if (leadingSuit === null) {
        // (!) If the player is first to play a card
        // > !ALLOW_FOREIGN_TRUMP_LEAD > can't start with another player's trump (because !isTrumpOwner and trump !== null)
        if (!rules.allowForeignTrumpLead && trump !== null && !isTrumpOwner) {
            const legalMoves = hand.filter(card => card.suit !== trump);

            // (!) If the player has no cards of a non-trump suit
            // > can play any card from their hand.
            return legalMoves.length > 0 ? legalMoves : hand;
        }

        return hand;
    }

    // (!) If the player is not first to play a card
    // > must play a card of the leading suit.
    let legalMoves: readonly Card[] = hand.filter(card => card.suit === leadingSuit);

    // (!) If the player has no cards of the leading suit
    // > MUST_TRUMP > Must play a trump card if there is one.
    if (rules.mustTrump && legalMoves.length === 0 && trump !== null)
        legalMoves = hand.filter(card => card.suit === trump);

    if (legalMoves.length === 0)
        legalMoves = hand;

    return legalMoves;
}

/**
 * Определяет, какими картами игрок может ходить.
 * Учитывает масть первого хода, козырь и настройки игры.
 *
 * Finds all cards the player is allowed to play.
 * Takes into account the leading suit, trump and game rules.
 *
 * @param hand - Cards in the player's hand. / Карты в руке игрока.
 * @param leadingSuit - Suit of the first card in the trick. / Масть первой карты во взятке.
 * @param winningCard - Current winning card in the trick. / Текущая выигрывающая карта во взятке.
 * @param trump - Current trump suit (null if no trump). / Текущая масть козыря (null если нет козыря).
 * @param isTrumpOwner - Whether the player declared the current trump. / Является ли игрок владельцем текущего козыря.
 * @returns Array of legal moves. / Массив допустимых ходов.
*/
export function getLegalMoves(hand: readonly Card[], leadingSuit: Suit | null, winningCard: Card | null, trump: Suit | null, isTrumpOwner: boolean, rules: Readonly<GameRules> = DEFAULT_GAME_RULES): readonly Card[] {
    let legalMoves = getSuitMoves(hand, leadingSuit, trump, isTrumpOwner, rules);
    if (leadingSuit === null)
        return legalMoves;

    // (!) If MUST_BEAT the current winning card:
    // > Find cards that can beat it among the legal moves.
    if (rules.mustBeat && winningCard !== null) {
        const beatingCards = legalMoves.filter(card => beats(card, winningCard, trump));

        if (beatingCards.length > 0)
            legalMoves = beatingCards;
    }

    return legalMoves;
}

// ##############
// Logic for played cards and tricks.
// Логика сыгранных карт и взяток.
// ##############

/**
 * Determines the winner of a trick based on the cards played (trick) and the trump suit (trump, null if no trump).
 * @param trick Array of cards played in the trick. / Массив сыгранных во взятке карт.
 * @param trump The trump suit for the current round. / Масть козыря для текущего раунда.
 * @returns The winning card or null if the trick is empty. / Выигрывающая карта или null, если массив trick пуст.
*/
export function getTrickWinner(trick: readonly PlayedCard[], trump: Suit | null): PlayedCard | null {
    if (trick.length === 0)
        return null;
    let winner = trick[0];

    // Compare each played card with the current winning card.
    for (let i = 1; i < trick.length; i++)
        if (beats(trick[i].card, winner.card, trump))
            winner = trick[i];

    return winner;
}

/**
 * Сумма очков во взятке без учёта марьяжей.
 * Total points in a trick without marriages.
 *
 * @param trick - Played cards. / Сыгранные во взятке карты.
 * @returns Total points. / Сумма очков.
*/
export function getTrickPoints(trick: readonly PlayedCard[]): number {
    const cards = trick.map(play => play.card)
    return getCardsPoints(cards);
}

/**
 * Может ли игрок объявить марьяж.
 * Checks whether the player can declare a marriage.

 * @param hand - Cards in the player's hand. / Карты в руке игрока.
 * @param card - Card the player wants to play. / Карта, которой игрок хочет походить.
 * @param isLeading - Whether the player is opening the trick. / Открывает ли игрок взятку.
 * @param hasWonTrick - Whether the player has already won a trick in the current round. / Брал ли игрок взятку в текущей раздаче.
 * @returns Whether a marriage can be declared. / Можно ли объявить марьяж.
*/
export function canDeclareMarriage(hand: readonly Card[], card: Card, isLeading: boolean, hasWonTrick: boolean, rules: Readonly<GameRules> = DEFAULT_GAME_RULES): boolean {
    // (!) If the player is not opening the trick:
    // > Cannot declare a marriage.
    if (!isLeading)
        return false;

    // (!) REQUIRE_TRICK_BEFORE_MARRIAGE
    // > Must win at least one trick before declaring a marriage.
    if (rules.requireTrickBeforeMarriage && !hasWonTrick)
        return false;

    // Check that the selected card is in the player's hand.
    if (!hand.some(c => getCardId(c) === getCardId(card)))
        return false;

    // (!) If the player wants to play an Ace:
    // > ALLOW_ACE_MARRIAGE > Must have all four Aces.
    if (card.rank === RANKS.ACE)
        return rules.allowAceMarriage && findAceMarriage(hand);

    // (!) If the player wants to play a King or Queen:
    // > Must have a marriage of the same suit.
    if (card.rank === RANKS.KING || card.rank === RANKS.QUEEN)
        return findMarriages(hand).includes(card.suit);

    return false;
}

/**
 * Возвращает активного игрока, если сейчас его ход.
 * Returns the active player (if it is the turn of the given player).
*/
function getPlayingPlayer(game: GameState, playerId: number): PlayerState | undefined {
    const contract = game.contract;

    if (game.phase !== GAME_PHASES.PLAYING || contract === null || contract.resigned)
        return undefined;

    if (game.currentPlayerId !== playerId)
        return undefined;

    const activePlayers = getActivePlayers(game);

    // (!) The trick must not be completed yet.
    if (game.currentTrick.length >= activePlayers.length)
        return undefined;

    // (!) A player cannot play twice in the same trick.
    if (game.currentTrick.some(play => play.playerId === playerId))
        return undefined;

    return activePlayers.find(player => player.id === playerId);
}

/**
 * Возвращает карты, которыми игрок может походить.
 * Returns cards that the player can play.
*/
export function getPlayerLegalMoves(game: GameState, playerId: number): readonly Card[] {
    const player = getPlayingPlayer(game, playerId);

    if (player === undefined)
        return [];

    const leadingSuit = game.currentTrick[0]?.card.suit ?? null;
    const winningCard = getTrickWinner(game.currentTrick, game.trump.suit)?.card ?? null;

    return getLegalMoves(player.hand, leadingSuit, winningCard, game.trump.suit, game.trump.playerId === playerId, game.rules);
}

/**
 * Проверяет, может ли игрок походить выбранной картой.
 * Checks if the player can play the selected card.
*/
export function canPlayCard(game: GameState, playerId: number, card: Card): boolean {
    return getPlayerLegalMoves(game, playerId).some(legalCard => legalCard.suit === card?.suit && legalCard.rank === card?.rank);
}

/**
 * Может ли игрок объявить марьяж выбранной картой.
 * If the player can declare a marriage with the selected card.
*/
export function canDeclareMarriageOnPlay(game: GameState, playerId: number, card: Card): boolean {
    const player = getPlayingPlayer(game, playerId);

    if (player === undefined || !canPlayCard(game, playerId, card))
        return false;

    return canDeclareMarriage(player.hand, card, game.currentTrick.length === 0, player.tricksWon > 0, game.rules);
}

/**
 * Выполняет ход игрока + (опционально) объявляет марьяж.
 * Plays a card with + (optional) marriage declaration.
 */
export function playCard(game: GameState, playerId: number, card: Card, declareMarriage: boolean = false): PlayCardResult {
    const player = getPlayingPlayer(game, playerId);

    if (player === undefined)
        throw new Error("Cannot play in the current state.");

    if (typeof declareMarriage !== "boolean")
        throw new Error("Invalid marriage option.");

    // Find the selected card in the player's hand
    const selectedCard = player.hand.find(handCard => handCard.suit === card?.suit && handCard.rank === card?.rank);

    if (selectedCard === undefined)
        throw new Error("Card not found in the player's hand.");

    // (!) Reject an invalid declaration before considering a DangerZone penalty.
    // (!) Отклоняем неверное объявление до проверки штрафа DangerZone.
    if (declareMarriage && !canDeclareMarriageOnPlay(game, playerId, selectedCard))
        throw new Error("Cannot declare a marriage.");

    // (!) Check if the card can be played
    if (!canPlayCard(game, playerId, selectedCard)) {

        // (!) DANGER ZONE
        if (game.rules.enablePenalties && game.rules.enableDangerZone)
        {
            // (!) Identify the failed restriction before the cancelled deal clears the trick.
            // (!) Определяем нарушенное требование до очистки взятки при отмене раздачи.
            const leadingSuit = game.currentTrick[0]?.card.suit ?? null;
            const suitMoves = getSuitMoves(player.hand, leadingSuit, game.trump.suit, game.trump.playerId === playerId, game.rules);
            const reason = leadingSuit === null ? "foreignTrump" : suitMoves.includes(selectedCard) ? "mustBeat" : suitMoves[0].suit === leadingSuit ? "followSuit" : "mustTrump";

            restartUnplayedRound(game, true);
            const points = applyPenalty(game, player);

            return { outcome: 1, penalty: { playerId, points, reason } };
        }

        throw new Error("Illegal card play.");
    }

    // (!) Marriage declaration
    let marriage: MarriageDeclaration | null = null;
    if (declareMarriage) {
        if (selectedCard.rank === RANKS.ACE)
            marriage = { kind: "ace", points: MARRIAGE_ACE_POINTS };

        else
        {
            marriage = { kind: "suit", suit: selectedCard.suit, points: getMarriagePoints(selectedCard.suit) };

            // > Assign the new trump suit and its owner
            game.trump = {
                suit: selectedCard.suit,
                playerId: playerId
            };
        }

        player.roundPoints += marriage.points;
    }

    // Remove the played card from the player's hand
    player.hand = player.hand.filter(handCard => getCardId(handCard) !== getCardId(selectedCard));

    // Add the card to the current trick
    game.currentTrick = [
        ...game.currentTrick,
        {
            playerId: playerId,
            card: selectedCard
        }
    ];

    const activePlayers = getActivePlayers(game);
    const played = { playerId, card: copyCard(selectedCard) };

    // (!) Complete the trick if everyone has played
    if (game.currentTrick.length === activePlayers.length)
        return {
            outcome: 0,
            played,
            marriage,
            completedTrick: finishTrick(game)
        };

    // Pass the turn to the next active player
    const currentIndex = activePlayers.findIndex(activePlayer => activePlayer.id === playerId);

    const nextIndex = (currentIndex + 1) % activePlayers.length;

    game.currentPlayerId = activePlayers[nextIndex].id;

    return {
        outcome: 0,
        played,
        marriage,
        completedTrick: null
    };
}

/**
 * Завершает взятку.
 * - Определяет победителя и начисляет очки.
 * - Передаёт победителю право следующего хода.
 * - Если карты закончились, переводит игру в фазу SCORING.
 *
 * Completes the trick.
 * - Determines the winner and assigns points.
 * - Passes the next turn to the winner.
 * - Moves to SCORING phase if all cards were played.
 */
function finishTrick(game: GameState): TrickResult {
    const activePlayers = getActivePlayers(game);

    if (game.currentTrick.length !== activePlayers.length)
        throw new Error("The trick is not completed.");

    const winningPlay = getTrickWinner(game.currentTrick, game.trump.suit);

    if (winningPlay === null)
        throw new Error("Trick winner not found.");

    const winner = activePlayers.find(player => player.id === winningPlay.playerId);

    if (winner === undefined)
        throw new Error("Winning player not found.");

    const cards = game.currentTrick.map(({ playerId, card }) => ({ playerId, card: copyCard(card) }));
    let points = getTrickPoints(cards);

    const isLastTrick = activePlayers.every(player => player.hand.length === 0);

    let remainingTalon: readonly Card[] = [];

    // (!) Two-player game:
    // > The winner of the last trick receives the remaining talon points.
    if (isLastTrick && game.players.length === 2) {
        remainingTalon = [...game.talon, ...game.secondTalon].map(copyCard);

        points += getCardsPoints(remainingTalon);

        game.talon = [];
        game.secondTalon = [];
    }

    winner.roundPoints += points;
    winner.tricksWon++;

    game.currentTrick = [];

    if (isLastTrick)
    {
        game.currentPlayerId = null;
        game.phase = GAME_PHASES.SCORING;
    }
    else
        game.currentPlayerId = winner.id;

    return {
        dealAttempt: game.dealAttempt,
        trumpSuit: game.trump.suit,
        cards: cards,
        winnerId: winner.id,
        points: points,
        remainingTalon: remainingTalon
    };
}
