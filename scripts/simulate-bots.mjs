import { pathToFileURL } from "node:url";
import {
    GAME_PHASES, createGameRules, createGame, startRound, dealRound, startBidding,
    getActivePlayers, getMaxBid, scoreRound
} from "thousand-game";
import { chooseBotDecision, createBotSession, evaluateHand } from "../src/bots/index.ts";
import { simulationRandom, simulationRange } from "./simulation-random.mjs";

// A trusted observer may collect evidence for evaluation. Strategies see only player observations.
export function simulateBotGame(lineup, seed, {
    rules = createGameRules({ allowBidBluff: true }), strategy = chooseBotDecision, strategyId = strategy.name, onEvent
} = {}) {
    const game = createGame(lineup.length, rules, simulationRandom(seed, "deck"));
    const configs = game.players.map((player, index) => ({ playerId: player.id, botId: lineup[index] }));
    const session = createBotSession(game, configs, simulationRandom(seed, "decisions"), strategy);
    let estimates = [];
    let steps = 0;

    function emit(kind, payload) {
        if (onEvent)
            onEvent(structuredClone({ kind, round: game.roundNumber, attempt: game.dealAttempt, ...payload }));
    }

    function startAttempt() {
        estimates = [];
        emit("attempt", { dealerId: game.dealerId });
    }

    function act(playerId, stage) {
        const attempt = game.dealAttempt;
        const decision = session.decide(playerId, stage);

        const canRestart = decision.kind === "cut" || decision.kind === "challengeBid" ||
            decision.kind === "requestRedeal" || decision.kind === "requestTalonRedeal";
        const before = onEvent && canRestart ? game.players.map(player => player.totalPoints) : [];
        const justifiedLimit = decision.kind === "raiseBid" && onEvent
            ? getMaxBid(game.players.find(player => player.id === playerId).hand, rules) : undefined;
        const result = session.apply(playerId, decision, stage);
        if (onEvent) {
            emit("decision", { attempt, playerId, botId: session.getBotId(playerId), stage, decision, result,
                justifiedLimit, bluff: justifiedLimit === undefined ? undefined : decision.amount > justifiedLimit });
        }
        if (game.dealAttempt !== attempt) {
            if (onEvent) {
                const scoreChanges = game.players.map((p, index) => ({
                    playerId: p.id, before: before[index], after: p.totalPoints
                })).filter(row => row.before !== row.after);
                emit("restart", { attempt, reason: decision.kind, scoreChanges });
            }
            startAttempt();
        }
        return decision.kind;
    }

    if (onEvent)
        emit("match", { seed, configs, strategyId, rules });
    while (game.phase !== GAME_PHASES.FINISHED) {
        if (++steps > 200000)
            throw new Error(`Bot simulation exceeded its limit: seed=${seed}, round=${game.roundNumber}, attempt=${game.dealAttempt}.`);
        switch (game.phase) {
            case GAME_PHASES.WAITING:
                startRound(game);
                startAttempt();
                break;
            case GAME_PHASES.DEALING:
                dealRound(game);
                for (const player of getActivePlayers(game)) {
                    if (act(player.id, "handReview") === "requestRedeal") break;
                }
                if (game.phase === GAME_PHASES.DEALING) startBidding(game);
                break;
            case GAME_PHASES.BIDDING:
                if (game.bidding.challengeOpen) {
                    const bidder = game.bidding.highestBidderId;
                    for (const player of getActivePlayers(game)) {
                        if (player.id !== bidder && act(player.id, "challenge") === "challengeBid") break;
                    }
                }
                if (game.phase === GAME_PHASES.BIDDING) {
                    act(game.currentPlayerId, "turn");
                    if (onEvent && game.phase === GAME_PHASES.EXCHANGING)
                        emit("auction", { winnerId: game.bidding.highestBidderId, amount: game.bidding.currentBid });
                }
                break;
            case GAME_PHASES.CONTRACT: {
                const id = game.currentPlayerId;
                act(id, "turn");
                const active = getActivePlayers(game);
                if (onEvent) {
                    estimates = active.map(player => {
                        const hand = evaluateHand(player.hand, active.length, rules);
                        return { playerId: player.id, estimatedPoints: hand.estimatedPoints,
                            marriages: hand.marriages, hasAceMarriage: hand.hasAceMarriage };
                    });
                    emit("contract", { contract: game.contract, estimates });
                }
                act(id, "resignation");
                break;
            }
            case GAME_PHASES.SCORING: {
                const result = scoreRound(game);
                if (onEvent) {
                    const observations = result.resigned ? [] : estimates.map(row => ({
                        ...row, roundPoints: game.players.find(player => player.id === row.playerId).roundPoints
                    }));
                    emit("score", { contract: { ...game.contract }, result, observations });
                }
                if (game.phase !== GAME_PHASES.FINISHED) {
                    startRound(game);
                    startAttempt();
                }
                break;
            }
            case GAME_PHASES.CUTTING:
            case GAME_PHASES.EXCHANGING:
            case GAME_PHASES.PLAYING:
                act(game.currentPlayerId, "turn");
                break;
            default:
                throw new Error("Unexpected bot simulation phase.");
        }
    }
    return { seed, rounds: game.roundNumber, attempts: game.dealAttempt, winner: session.getBotId(game.winnerId) };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
    const { firstSeed, count } = simulationRange(process.argv.slice(2));
    for (const size of [2, 3, 4]) {
        const lineup = ["virgo", "libra", "aries", "ophiuchus"].slice(0, size);
        const wins = Object.fromEntries(lineup.map(bot => [bot, 0]));
        for (let i = 0; i < count; i++) {
            for (let offset = 0; offset < size; offset++) {
                const seats = [...lineup.slice(offset), ...lineup.slice(0, offset)];
                const result = simulateBotGame(seats, firstSeed + i);
                wins[result.winner]++;
            }
        }
        console.log(`${size} players | seeds ${firstSeed}–${firstSeed + count - 1} | ${count * size} games | wins ${JSON.stringify(wins)}`);
    }
}
