import { CUT_PENALTY_LIMIT, MARRIAGE_ACE_POINTS, MARRIAGE_POINTS, RANKS, SUITS } from "thousand-game";
import type { PlayedCard } from "thousand-game";
import { getGameSounds } from "../../src/web/audio/game-sounds.ts";
import type { SoundCue, SoundName } from "../../src/web/audio/game-sounds.ts";
import type { GameEvent } from "../../src/web/game/events.ts";
import { CARD_EXCHANGE_UNITS, CARD_PLAY_UNITS, DECK_CUT_UNITS, DECK_SHUFFLE_UNITS, MARRIAGE_ANIMATION_UNITS, TALON_REVIEW_UNITS, TRUMP_ANIMATION_UNITS, getAnimationDuration, getDealDuration, getDeckReviewDuration, getTalonTransferDuration, getTrickAnimationUnits } from "../../src/web/timing.ts";
import type { BotSpeed } from "../../src/web/timing.ts";

export const groups = [
    { title: "deck", actions: ["shuffle", "cut", "retry", "changeDealer", "deal", "dealTwo", "handRedeal", "talonRedeal"] },
    { title: "phaseExchanging", actions: ["talon", "exchange"] },
    { title: "interfaceSounds", actions: ["hover-base", "hover-card", "hover"] },
    { title: "phasePlaying", actions: ["play", "opponent", "own", "other", "ace", "trick", "remaining"] },
    { title: "roundResults", actions: ["round-win", "round-loss", "game-win", "game-loss"] }
] as const;

export type DemoId = typeof groups[number]["actions"][number];
export const demos: readonly DemoId[] = groups.flatMap<DemoId>(group => group.actions);

export type Demo = {
    readonly id: DemoId;
    readonly events: readonly GameEvent[];
    readonly duration: number;
    readonly cues: readonly SoundCue<SoundName>[];
};

// Public examples only. No controller, game state or random draws.
// Только демонстрационные данные без контроллера, состояния партии и генератора случайных чисел.
const before = {
    playerId: 0,
    contract: { playerId: 0, amount: 100, resigned: false },
    players: [{ playerId: 0, isActive: true, handSize: 0, totalPoints: 0, roundPoints: 0, tricksWon: 0, bolts: 0, bananasRemaining: 0, barrelAttemptsUsed: 0 }]
};
const restart = { kind: "dealAttemptStarted", previousDealAttempt: 1, dealAttempt: 2 } as const;
const shuffle = { kind: "deckShuffled", count: 24, dealerId: 2 } as const;
const ace = { rank: RANKS.ACE, suit: SUITS.CLUBS };
const king = { rank: RANKS.KING, suit: SUITS.HEARTS };
const queen = { rank: RANKS.QUEEN, suit: SUITS.HEARTS };

export function getDemo(id: DemoId, speed: BotSpeed, motion: boolean): Demo {
    const ms = (units: number) => getAnimationDuration(units, speed);

    function scene(duration: number, ...events: GameEvent[]): Demo {
        // A fixed sequence makes A/B comparisons repeatable.
        // Фиксируем высоту звука хода для сравнения двух записей.
        const batch = { events, sequence: 1, sessionId: "studio", roundNumber: 1, dealAttempt: events.includes(restart) ? 2 : 1 };
        return { id, events, duration: motion ? duration : 0, cues: getGameSounds(batch, before, speed, motion) };
    }

    switch (id) {
        case "hover-base":
        case "hover-card":
        case "hover":
            return { id, events: [], duration: 450, cues: [{ name: id, delay: 0, rate: 1 }] };
        case "shuffle":
            return scene(ms(DECK_SHUFFLE_UNITS), shuffle);
        case "handRedeal":
        case "talonRedeal":
            return scene(ms(DECK_SHUFFLE_UNITS), { kind: "redealRequested", source: id === "handRedeal" ? "hand" : "talon", playerId: 0 }, restart, shuffle);
        case "cut":
        case "retry":
        case "changeDealer": {
            const outcome = id === "cut" ? 0 : id === "retry" ? 1 : 2;
            const revealedCard = outcome === 0 ? queen : { rank: RANKS.JACK, suit: SUITS.SPADES };
            const cut = { kind: "deckCut", playerId: 0, count: 24, cutCount: 10, revealedCard, outcome } as const;
            const duration = ms(DECK_CUT_UNITS) + getDeckReviewDuration(outcome === 2, speed);
            if (outcome === 0)
                return scene(duration, cut);
            if (outcome === 1)
                return scene(duration + ms(DECK_SHUFFLE_UNITS), cut, shuffle);
            const dealerChange = { dealerId: 0, jackCount: CUT_PENALTY_LIMIT, nineCount: 0, penalty: null };
            return scene(duration + ms(DECK_SHUFFLE_UNITS), { ...cut, dealerChange }, restart, { ...shuffle, dealerId: dealerChange.dealerId });
        }
        case "deal":
        case "dealTwo": {
            const two = id === "dealTwo";
            const recipients = (two ? [0, 1] : [0, 1, 2]).map(playerId => ({ playerId, count: two ? 10 : 7 }));
            return scene(getDealDuration(24, speed), { kind: "cardsDealt", cardCount: 24, dealerId: two ? 1 : 2, recipients, talonCounts: two ? [2, 2] : [3, 0] });
        }
        case "talon":
            return scene(ms(TALON_REVIEW_UNITS) + getTalonTransferDuration(3, speed), { kind: "talonTaken", playerId: 0, count: 3, talonIndex: 0 });
        case "exchange":
            return scene(ms(CARD_EXCHANGE_UNITS), { kind: "cardsExchanged", playerId: 0, recipients: [{ playerId: 1, count: 1 }, { playerId: 2, count: 1 }] });
        case "play":
        case "opponent":
            return scene(ms(CARD_PLAY_UNITS), { kind: "cardPlayed", playerId: id === "play" ? 0 : 1, card: ace });
        case "own":
        case "other":
        case "ace": {
            const playerId = id === "other" ? 1 : 0;
            const play = { kind: "cardPlayed", playerId, card: id === "ace" ? ace : king } as const;
            const units = CARD_PLAY_UNITS + MARRIAGE_ANIMATION_UNITS;
            if (id === "ace")
                return scene(ms(units), play, { kind: "marriageDeclared", playerId, marriage: { kind: "ace", points: MARRIAGE_ACE_POINTS } });
            const suit = king.suit;
            return scene(ms(CARD_PLAY_UNITS + Math.max(MARRIAGE_ANIMATION_UNITS, TRUMP_ANIMATION_UNITS)), play, { kind: "marriageDeclared", playerId, marriage: { kind: "suit", suit, points: MARRIAGE_POINTS[suit] } }, { kind: "trumpChanged", playerId, suit });
        }
        case "trick":
        case "remaining": {
            const cards: PlayedCard[] = [{ playerId: 0, card: ace }, { playerId: 1, card: { rank: RANKS.TEN, suit: SUITS.CLUBS } }];
            if (id === "trick")
                cards.push({ playerId: 2, card: { rank: RANKS.NINE, suit: SUITS.CLUBS } });
            const events: GameEvent[] = [
                { kind: "cardPlayed", ...cards[cards.length - 1] },
                { kind: "trickCompleted", winnerId: 0, cards, points: 21, trumpSuit: null }
            ];
            if (id === "remaining")
                events.push({ kind: "remainingTalonRevealed", winnerId: 0, cards: [king, queen], points: 7 });
            return scene(ms(getTrickAnimationUnits(id === "remaining")), ...events);
        }
        default:
            return scene(0, { kind: "roundScored", winnerId: id === "game-win" ? 0 : id === "game-loss" ? 1 : null, contractDone: id.endsWith("-win"), resigned: false, scores: [] });
    }
}
