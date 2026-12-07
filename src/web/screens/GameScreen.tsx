import { useState } from "react";
import type { ReactElement } from "react";

import { GAME_PHASES, getCardId } from "thousand-game";
import type { Card } from "thousand-game";

import { GameTable } from "../GameTable.tsx";
import { useGame } from "../game/useGame.ts";

import type { GameConfiguration, TableObservation } from "../game/types.ts";
import type { Design } from "../DesignSettings.tsx";

import { getTablePlayers } from "../game/table-model.ts";

import { BiddingControls } from "../components/BiddingControls.tsx";
import { ExchangeControls } from "../components/ExchangeControls.tsx";
import { ContractControls } from "../components/ContractControls.tsx";
import { TrickControls } from "../components/TrickControls.tsx";
import { ScoringControls } from "../components/ScoringControls.tsx";

import { GameResults } from "./GameResults.tsx";

// ##############
// Card selection state.
// Состояние выбора карты.
// ##############

type CardSelection = {
    readonly observation: TableObservation;
    readonly cardId: number;
};

// ##############
// Game screen properties.
// Свойства игрового экрана.
// ##############

type GameScreenProps = {
    readonly configuration: GameConfiguration;

    readonly design: Design;
    readonly onDesignChange: (design: Design) => void;

    readonly onExit: () => void;
    readonly onReplay: () => void;
};

// ##############
// Game screen.
// Игровой экран.
// ##############

export function GameScreen({ configuration, design, onDesignChange, onExit, onReplay }: GameScreenProps): ReactElement {
    const game = useGame(configuration, design.botSpeed);
    const { observation, error, automaticAction } = game;
    const [cutCount, setCutCount] = useState(12);
    const [selection, setSelection] = useState<CardSelection | null>(null);

    const selectedCardId = selection?.observation === observation ? selection.cardId : null;
    const selectedCard = observation.hand.find(card => getCardId(card) === selectedCardId) ?? null;

    const phaseName = Object.entries(GAME_PHASES).find(([, value]) => value === observation.phase)?.[0];
    const maxCutCount = observation.actions.maxCutCount;

    const players = getTablePlayers(observation, game.getBotId);
    const isHumanReviewing = observation.handReviewPlayerId === observation.playerId;

    // ##############
    // Automatic action presentation.
    // Отображение автоматического действия.
    // ##############

    const currentPlayer = players.find(player => player.isCurrent);

    // ##############
    // Card selection.
    // Выбор карты.
    // ##############

    function selectCard(card: Card): void {
        const cardId = getCardId(card);

        setSelection(selectedCardId === cardId ? null : { observation, cardId });
    }

    // ##############
    // Game session termination.
    // Завершение игровой сессии.
    // ##############

    function exitGame(): void {
        if (observation.phase === GAME_PHASES.WAITING || observation.phase === GAME_PHASES.FINISHED || window.confirm("Покинуть партию? Прогресс будет потерян."))
            onExit();
    }

    function getAutomaticStatus(): string | null {
        const name = currentPlayer?.name ?? "Соперник";

        switch (automaticAction) {
            case "cut":
                return `${name} снимает колоду`;

            case "deal":
                return "Раздача карт";

            case "handReview":
                return `${name} проверяет руку`;

            case "challenge":
                return `${name} проверяет ставку`;

            case "bid":
                return `${name} думает над ставкой`;

            case "exchange":
                return `${name} ${observation.selectedTalonIndex === null ? "выбирает прикуп" : "принимает решение по прикупу"}`;

            case "contract":
                return `${name} определяет заказ`;

            case "resignation":
                return `${name} принимает решение`;

            case "play":
                return `${name} выбирает карту`;

            case "continueTrick":
                return "Завершение взятки";

            case "score":
                return "Запись результатов раздачи";

            default:
                return null;
        }
    }

    // ##############
    // Completed game.
    // Завершённая партия.
    // ##############

    if (observation.phase === GAME_PHASES.FINISHED)
        return (<GameResults observation={observation} players={players} design={design} onDesignChange={onDesignChange} onReplay={onReplay} onExit={onExit}/>);

    return (
        <GameTable observation={observation} getBotId={game.getBotId} design={design} onDesignChange={onDesignChange} selectedCardId={selectedCardId} onSelectCard={selectCard}>
            <section className="game-controls" data-scoring={observation.roundResult !== null}>
                <button type="button" onClick={exitGame}>В меню</button>
                <div>Round: {observation.roundNumber} · {phaseName}</div>

                {observation.phase === GAME_PHASES.WAITING && (<button type="button" onClick={game.start}>Начать партию</button>)}

                {maxCutCount !== null && (
                    <>
                        <select aria-label="Количество снимаемых карт" value={Math.min(cutCount, maxCutCount)} onChange={event => setCutCount(Number(event.target.value))}>
                            {Array.from({ length: maxCutCount }, (_, index) => index + 1).map(count => (<option key={count} value={count}>{count}</option>))}
                        </select>
                        <button type="button" onClick={() => game.cut(Math.min(cutCount, maxCutCount))}>Снять колоду</button>
                    </>
                )}

                {isHumanReviewing && (
                    <>
                        <span>Проверьте свою руку</span>
                        <button type="button" onClick={() => game.reviewHand(false)}>Продолжить</button>
                        {observation.actions.canRequestRedeal && (<button type="button" onClick={() => game.reviewHand(true)}>Пересдача</button>)}
                    </>
                )}

                <BiddingControls observation={observation} players={players} onRaise={game.raise} onPass={game.pass} onChallenge={game.challenge}/>

                {observation.phase === GAME_PHASES.EXCHANGING && (<ExchangeControls observation={observation} players={players} onTake={game.take} onRedeal={game.redealTalon} onExchange={game.exchange}/>)}

                {(observation.phase === GAME_PHASES.CONTRACT || observation.phase === GAME_PHASES.PLAYING || observation.phase === GAME_PHASES.SCORING) && observation.roundResult === null && (<ContractControls observation={observation} players={players} onOrder={game.order} onResignation={game.reviewResignation}/>)}

                <TrickControls observation={observation} players={players} selectedCard={selectedCard} onPlay={game.play}/>

                <ScoringControls observation={observation} players={players} onNextRound={game.start}/>

                {automaticAction !== null && (
                    <div className="automatic-status" role="status">
                        <span className="thinking-indicator" aria-hidden="true"><i/><i/><i/></span>
                        <span>{getAutomaticStatus()}</span>
                    </div>
                )}

                {error !== null && (<span role="alert">{error}</span>)}
            </section>
        </GameTable>
    );
}