
import { GAME_PHASES, BID_STEP, getCardId, getMaxBid } from "thousand-game";

import type { CardTransfer } from "thousand-game";
import type { BotProfile, BotDecision, BotDecisionStage, BotStrategy, PlayerObservation } from "./types.ts";

// ##############
// Random bot strategy settings.
// Настройки случайной стратегии.
// ##############

const RAISE_CHANCE = [0.25, 0.45, 0.65] as const;
const REDEAL_CHANCE = [0.70, 0.50, 0.30] as const;
const RESIGN_CHANCE = [0.15, 0.10, 0.05] as const;
const BLUFF_CHANCE = [0, 0.15, 0.40] as const;

const CHALLENGE_CHANCE = 0.15;
const MARRIAGE_CHANCE = 0.50;

// ##############
// Random operations.
// Операции со случайными числами.
// ##############

/**
 * Получает проверенное случайное число.
 * Returns a validated random sample.
 */
function randomSample(random: () => number): number {
    const sample = random();

    if (!Number.isFinite(sample) || sample < 0 || sample >= 1)
        throw new Error("Invalid random value.");

    return sample;
}

/**
 * Возвращает случайный индекс массива.
 * Returns a random array index.
 */
function randomIndex(count: number, random: () => number): number {
    if (!Number.isSafeInteger(count) || count <= 0)
        throw new Error("Invalid random selection size.");

    return Math.floor(randomSample(random) * count);
}

/**
 * Проверяет случайное событие с заданной вероятностью.
 * Evaluates a random event with a given probability.
 */
function chance(probability: number, random: () => number): boolean {
    if (probability === 0)
        return false;

    if (probability === 1)
        return true;

    return randomSample(random) < probability;
}

/**
 * Выбирает случайный элемент массива.
 * Selects a random array element.
 */
function pickRandom<T>(items: readonly T[], random: () => number): T {
    return items[randomIndex(items.length, random)];
}

// ##############
// Cutting strategy.
// Стратегия снятия колоды.
// ##############

function decideCut(observation: PlayerObservation, random: () => number): BotDecision {
    const maxCutCount = observation.actions.maxCutCount;

    if (maxCutCount === null)
        throw new Error("Cutting is not available.");

    return {
        kind: "cut",
        count: randomIndex(maxCutCount, random) + 1
    };
}

// ##############
// Hand review strategy.
// Стратегия пересдачи по руке.
// ##############

function decideHandReview(observation: PlayerObservation, profile: BotProfile, random: () => number): BotDecision {
    if (observation.phase !== GAME_PHASES.DEALING)
        throw new Error("Hand review is not available.");

    const player = observation.players.find(player => player.playerId === observation.playerId);

    const expectedHandSize = observation.players.length === 2 ? 10 : 7;

    if (!player?.isActive || observation.hand.length !== expectedHandSize)
        throw new Error("Player has no dealt hand to review.");

    if (observation.actions.canRequestRedeal && chance(REDEAL_CHANCE[profile.risk], random))
        return { kind: "requestRedeal" };

    return { kind: "skip" };
}

// ##############
// Bidding strategy.
// Стратегия торговли.
// ##############

function decideBid(observation: PlayerObservation, profile: BotProfile, random: () => number): BotDecision {
    const nextBid = observation.actions.nextBid;

    if (nextBid !== null)
    {
        const maxBid = getMaxBid(observation.hand, observation.rules);
        const isBluff = nextBid > maxBid;
        const probability = isBluff ? BLUFF_CHANCE[profile.bluff] : RAISE_CHANCE[profile.risk];

        // (!) The engine has already validated the next bid.
        // > Personality affects the probability, not legality.
        if (chance(probability, random))
        {
            return {
                kind: "raiseBid",
                amount: nextBid
            };
        }
    }

    if (observation.actions.canPass)
        return { kind: "passBid" };

    throw new Error("No bidding action available.");
}

// ##############
// Bid challenge strategy.
// Стратегия оспаривания.
// ##############

function decideChallenge(observation: PlayerObservation, random: () => number): BotDecision {
    if (observation.phase !== GAME_PHASES.BIDDING)
        throw new Error("Challenge is not available.");

    // (!) The opponent's actual hand remains unknown.
    if (observation.actions.canChallenge && chance(CHALLENGE_CHANCE, random))
        return { kind: "challengeBid" };

    return { kind: "skip" };
}

// ##############
// Talon and card exchange strategy.
// Стратегия выбора прикупа и обмена картами.
// ##############

function decideExchange(observation: PlayerObservation, profile: BotProfile, random: () => number): BotDecision {
    const actions = observation.actions;

    // (!) Select a closed talon without inspecting its cards.
    if (actions.talonChoices.length > 0)
    {
        return {
            kind: "takeTalon",
            index: pickRandom(actions.talonChoices, random)
        };
    }

    if (actions.canRequestTalonRedeal && chance(REDEAL_CHANCE[profile.risk], random))
        return { kind: "requestTalonRedeal" };

    if (actions.exchangeRecipients.length === 0)
        throw new Error("Card exchange is not available.");

    // (!) Work with a local copy of the bot's hand.
    const availableCards = [...observation.hand];

    const transfers: CardTransfer[] = [];

    for (const recipientId of actions.exchangeRecipients)
    {
        const index = randomIndex(availableCards.length, random);
        const card = availableCards[index];

        transfers.push({
            recipientId: recipientId,
            card: {
                suit: card.suit,
                rank: card.rank
            }
        });

        // (!) Prevent selecting the same card twice.
        availableCards.splice(index, 1);
    }

    return {
        kind: "exchangeCards",
        transfers: transfers
    };
}

// ##############
// Contract strategy.
// Стратегия окончательного заказа.
// ##############

function decideContract(observation: PlayerObservation, profile: BotProfile, random: () => number): BotDecision {
    const minContract = observation.actions.minContract;
    const maxContract = observation.actions.maxContract;

    if (minContract === null || maxContract === null)
        throw new Error("Contract is not available.");

    const availableSteps = Math.floor((maxContract - minContract) / BID_STEP);
    const riskSteps = profile.risk === 0 ? 0 : profile.risk === 1 ? Math.floor(availableSteps / 2) : availableSteps;
    const selectedStep = riskSteps === 0 ? 0 : randomIndex(riskSteps + 1, random);

    return {
        kind: "declareContract",
        amount: minContract + selectedStep * BID_STEP
    };
}

// ##############
// Contract resignation strategy.
// Стратегия росписи.
// ##############

function decideResignation(observation: PlayerObservation, profile: BotProfile, random: () => number): BotDecision {
    if (observation.phase !== GAME_PHASES.PLAYING)
        throw new Error("Resignation is not available.");

    if (observation.actions.canResign && chance(RESIGN_CHANCE[profile.risk], random))
        return { kind: "resignContract" };

    return { kind: "skip" };
}

// ##############
// Card play strategy.
// Стратегия розыгрыша карт.
// ##############

function decidePlay(observation: PlayerObservation, random: () => number): BotDecision {
    const actions = observation.actions;

    if (actions.legalMoves.length === 0)
        throw new Error("No legal moves available.");

    const card = pickRandom(actions.legalMoves,random);

    const canDeclareMarriage = actions.marriageMoves.some(marriageCard => getCardId(marriageCard) === getCardId(card));
    const declareMarriage = canDeclareMarriage && chance(MARRIAGE_CHANCE, random);

    return {
        kind: "playCard",
        card: {
            suit: card.suit,
            rank: card.rank
        },
        declareMarriage: declareMarriage
    };
}

// ##############
// Random decision interface.
// Интерфейс случайной стратегии.
// ##############

/**
 * Принимает игровое решение на основе доступной информации.
 * Makes a decision using only the available information.
 *
 * (!) Never receives the complete GameState.
 * (!) Never modifies the actual game state.
 */
export const chooseRandomDecision: BotStrategy = (observation, profile, stage, random): BotDecision => {
    // (!) Optional decisions are handled separately.
    switch (stage)
    {
        case "handReview":
            return decideHandReview(observation, profile, random);

        case "challenge":
            return decideChallenge(observation, random);

        case "resignation":
            return decideResignation(observation, profile, random);

        case "turn":
            break;

        default:
            throw new Error("Unknown decision stage.");
    }

    if (observation.currentPlayerId !== observation.playerId)
        throw new Error("It is not the bot's turn.");

    // (!) Main game actions.
    switch (observation.phase)
    {
        case GAME_PHASES.CUTTING:
            return decideCut(observation, random);

        case GAME_PHASES.BIDDING:
            return decideBid(observation, profile, random);

        case GAME_PHASES.EXCHANGING:
            return decideExchange(observation, profile, random);

        case GAME_PHASES.CONTRACT:
            return decideContract(observation, profile, random);

        case GAME_PHASES.PLAYING:
            return decidePlay(observation, random);

        default:
            throw new Error("No bot decision available in this phase.");
    }
};