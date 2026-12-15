import { GAME_PHASES, MIN_BID, BID_STEP, BARREL_SCORE, WIN_SCORE, BOLT_PENALTY_LIMIT, PENALTY_POINTS } from "./constants.ts";
import { getActivePlayers, applyScoreReset } from "./state.ts";
import type { GameState, PlayerState, ContractState, PlayerRoundScore, ResignationBaseScore, RoundScoreResult, RoundResult } from "./types.ts";
import { resolveBarrel } from "./barrel.ts";
import { canResignContract } from "./contract.ts";

// ##############
// Round scoring and contract results.
// Подсчёт очков и результатов контракта.
// ##############

export function roundPoints(points: number): number {
    const rounded = Math.ceil((points - 2.5) / 5) * 5;
    return rounded === 0 ? 0 : rounded;
}

export function isContractDone(contract: ContractState, player: PlayerState): boolean {
    return !contract.resigned && contract.playerId === player.id && player.roundPoints >= contract.amount;
}

/**
 * Рассчитывает базовое начисление или списание очков:
 * - Выполнение или невыполнение контракта.
 * - Очки соперников.
 * - Роспись (отказ от) контракта.
 * - Очки прикупа неиграющему сдающему.
 *
 * Calculates the base score adjustment:
 * - Contract success or failure.
 * - Opponents' earned points.
 * - Contract resignation.
 * - Talon points for the inactive dealer.
 */
function calculateBaseDelta(player: PlayerState, contract: ContractState, contractFulfilled: boolean, isActive: boolean, dealerTalonPoints: number): number {
    // (!) Players on the barrel do not receive regular points.
    // > Barrel attempts and victory are handled separately.
    if (player.totalPoints === BARREL_SCORE)
        return 0;

    // (!) Four-player game:
    // > The inactive dealer receives original talon points.
    if (!isActive)
        return roundPoints(dealerTalonPoints);

    // Contract owner to get or to lose points
    if (player.id === contract.playerId)
        return contractFulfilled ? contract.amount : -contract.amount;

    // (!) Contract resignation:
    // > Each active opponent receives half of the contract.
    if (contract.resigned)
        return roundPoints(contract.amount / 2);

    // Regular opponent's earned points
    return roundPoints(player.roundPoints);
}

/**
 * Previews base score changes before score reset and barrel resolution.
 * Показывает базовые изменения счёта до применения самосвала и правил бочки.
 */
export function getResignationBaseScores(game: GameState, playerId: number): readonly ResignationBaseScore[] | null {
    const { contract, exchange } = game;

    if (contract === null || exchange === null || !canResignContract(game, playerId))
        return null;

    const resignedContract = { ...contract, resigned: true };
    const activePlayerIds = new Set(getActivePlayers(game).map(player => player.id));

    return game.players.map(player => {
        const isActive = activePlayerIds.has(player.id);

        return {
            playerId: player.id,
            isActive,
            wasOnBarrel: player.totalPoints === BARREL_SCORE,
            baseDelta: calculateBaseDelta(player, resignedContract, false, isActive, exchange.dealerTalonPoints)
        };
    });
}

// ##############
// Bolts and bolt penalties.
// Болты и штрафы за болты.
// ##############

/**
 * Рассчитывает начисление болта, итоговый счётчик и списание очков.
 * Reports the bolt award, final counter and penalty.
 *
 * (!) Does not modify the player state.
 */
function calculateBolts(game: GameState, player: PlayerState, isActive: boolean, resigned: boolean): Pick<PlayerRoundScore, "bolts" | "boltDelta" | "boltAdded"> {
    let bolts = player.bolts;

    // (!) No bolts if:
    // - Bolts are disabled.
    // - The player is on the barrel.
    // - The player is (inactive) dealer.
    // - The contract was resigned.
    // - The player won at least one trick.
    if (!game.rules.enableBolts || player.totalPoints === BARREL_SCORE || !isActive || resigned || player.tricksWon > 0)
        return {
            bolts: bolts,
            boltDelta: 0,
            boltAdded: false
        };

    // Add one bolt
    bolts++;

    // (!) Three accumulated bolts
    if (bolts >= BOLT_PENALTY_LIMIT)
        return {
            bolts: 0,
            boltDelta: -PENALTY_POINTS,
            boltAdded: true
        };

    return {
        bolts: bolts,
        boltDelta: 0,
        boltAdded: true
    };
}

// ##############
// Round results calculation.
// Расчёт результатов раздачи.
// ##############

/**
 * Рассчитывает результаты завершённой раздачи.
 * - Проверяет выполнение контракта.
 * - Проверяет самосвал.
 * - Болты и затем повторно проверяет самосвал.
 *
 * Calculates completed round results.
 * - Checks that contract is completed (done).
 * - Applies score reset if needed.
 * - Checks bolts and checks score reset again.
 *
 * (!) Does not modify the game state.
 * (!) Barrel resolution is handled separately.
 */
export function calculateRoundScores(game: GameState): RoundScoreResult {
    const contract = game.contract;
    const exchange = game.exchange;

    // (!) Scoring is available only after a completed round.
    if (game.phase !== GAME_PHASES.SCORING || contract === null || exchange === null || game.winnerId !== null || game.roundResult !== null)
        throw new Error("Cannot calculate round scores.");

    if (game.currentPlayerId !== null || game.currentTrick.length !== 0)
        throw new Error("Round is not completed.");

    const activePlayers = getActivePlayers(game);
    const contractPlayer = activePlayers.find(player => player.id === contract.playerId);

    if (contractPlayer === undefined)
        throw new Error("Contract player not found.");

    const bidding = game.bidding;
    if (bidding === null || bidding.highestBidderId !== contract.playerId)
        throw new Error("Contract does not match the winning bidder.");

    const winningBid = bidding.currentBid;
    if (!Number.isSafeInteger(winningBid) || winningBid < MIN_BID || winningBid % BID_STEP !== 0)
        throw new Error("Invalid winning bid for scoring.");

    const minimum = contractPlayer.totalPoints === BARREL_SCORE ? Math.max(winningBid, WIN_SCORE - BARREL_SCORE) : winningBid;
    if (!Number.isSafeInteger(contract.amount) || contract.amount < minimum || contract.amount % BID_STEP !== 0)
        throw new Error("Invalid contract for scoring.");

    // (!) Validate the round completion type.
    if (contract.resigned)
    {
        // > A player on the barrel cannot resign.
        if (contractPlayer.totalPoints === BARREL_SCORE)
            throw new Error("Cannot resign on the barrel.");

        // > Resignation is allowed only before the first play.
        if (activePlayers.some(player => player.tricksWon !== 0 || player.roundPoints !== 0))
            throw new Error("Invalid resignation state.");
    }
    else 
    {
        // > All active players must have played their cards.
        if (activePlayers.some(player => player.hand.length !== 0))
            throw new Error("Not all cards have been played.");

        const expectedTricks = game.players.length === 2 ? 11 : 8;

        const completedTricks = activePlayers.reduce((sum, player) => sum + player.tricksWon, 0);

        if (completedTricks !== expectedTricks)
            throw new Error("Invalid number of completed tricks.");
    }

    const contractDone = isContractDone(contract, contractPlayer);

    const activePlayerIds = new Set(activePlayers.map(player => player.id));
    const players: PlayerRoundScore[] = [];

    for (const player of game.players) {
        const isActive = activePlayerIds.has(player.id);
        const wasOnBarrel = player.totalPoints === BARREL_SCORE;
        const baseDelta = calculateBaseDelta(player, contract, contractDone, isActive, exchange.dealerTalonPoints);

        // Check score reset.
        const pointsAfterBase = applyScoreReset(player.totalPoints + baseDelta, game.rules.enableScoreReset);

        // Calculate bolts and penalties.
        const boltResult = calculateBolts(game, player, isActive, contract.resigned);

        // Check score reset again.
        const totalPoints = applyScoreReset(pointsAfterBase + boltResult.boltDelta, game.rules.enableScoreReset);

        // Save the calculated result without modifying the player.
        players.push({
            playerId: player.id,
            isActive: isActive,
            wasOnBarrel: wasOnBarrel,

            previousPoints: player.totalPoints,
            baseDelta: baseDelta,
            pointsAfterBase: pointsAfterBase,

            ...boltResult,

            totalPoints: totalPoints,
            barrelAttemptsUsed: player.barrelAttemptsUsed
        });
    }

    return {
        resigned: contract.resigned,
        contractDone: contractDone,
        players: players
    };
}

// ##############
// Final round scoring. (!) Can be executed only once per round.
// Запись итоговых результатов раздачи. (!) Один раз за раздачу.
// ##############

/**
 * Подсчитывает и записывает результаты раздачи.
 * (основные начисления, болты, самосвал, события бочки и условия победы)
 *
 * Calculates and saves the round results.
 * (base scores, bolts, score resets, barrel events and victory conditions)
 */
export function scoreRound(game: GameState): RoundResult {
    if (game.phase !== GAME_PHASES.SCORING)
        throw new Error("Cannot score in the current phase.");

    // (!) Prevent repeated scoring.
    if (game.roundResult !== null)
        throw new Error("Round has already been scored.");

    const calculatedScores = calculateRoundScores(game);
    const result = resolveBarrel(game, calculatedScores);

    // Match players with their calculated results.
    const updates = game.players.map(player => {
        const score = result.players.find(score => score.playerId === player.id);

        if (score === undefined)
            throw new Error("Player score not found.");

        return { player, score };
    });

    // Save final scores.
    for (const { player, score } of updates) {
        player.totalPoints = score.totalPoints;
        player.bolts = score.bolts;
        player.barrelAttemptsUsed = score.barrelAttemptsUsed;
    }

    game.roundResult = {
        ...result,
        players: result.players.map(player => ({ ...player }))
    };
    game.winnerId = result.winnerId;

    // FINISH THE GAME if a winner has been determined.
    if (result.winnerId !== null)
        game.phase = GAME_PHASES.FINISHED;

    return result;
}
