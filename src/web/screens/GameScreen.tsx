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
};

// ##############
// Game screen.
// Игровой экран.
// ##############

export function GameScreen({ configuration, design, onDesignChange, onExit }: GameScreenProps): ReactElement {
    const game = useGame(configuration);
    const { observation, error } = game;
    const [cutCount, setCutCount] = useState(12);
    const [selection, setSelection] = useState<CardSelection | null>(null);

    const selectedCardId = selection?.observation === observation ? selection.cardId : null;
    const selectedCard = observation.hand.find(card => getCardId(card) === selectedCardId) ?? null;

    const phaseName = Object.entries(GAME_PHASES).find(([, value]) => value === observation.phase)?.[0];
    const canDeal = observation.phase === GAME_PHASES.DEALING && observation.players.every(player => player.handSize === 0);
    const maxCutCount = observation.actions.maxCutCount;
    const isBotCutting = observation.phase === GAME_PHASES.CUTTING && observation.currentPlayerId !== null && observation.currentPlayerId !== observation.playerId;

    const players = getTablePlayers(observation, game.getBotId);
    const reviewPlayer = players.find(player => player.playerId === observation.handReviewPlayerId);
    const isHumanReviewing = observation.handReviewPlayerId === observation.playerId;
    const isBotReviewing = observation.handReviewPlayerId !== null && !isHumanReviewing;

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

    return (
        <GameTable observation={observation} getBotId={game.getBotId} design={design} onDesignChange={onDesignChange} selectedCardId={selectedCardId} onSelectCard={selectCard}>
            {/* Temporary controls. / Временное управление. */}
            <section className="game-controls">
                <button type="button" onClick={exitGame}>В меню</button>
                <div>
                    Round: {observation.roundNumber}
                    {" · "}
                    {phaseName}
                </div>
                {observation.phase === GAME_PHASES.WAITING && (<button type="button" onClick={game.start}>Начать партию</button>)}
                {maxCutCount !== null && (
                    <>
                        <select aria-label="Количество снимаемых карт" value={Math.min(cutCount, maxCutCount)} onChange={event => setCutCount(Number(event.target.value))}>
                            {Array.from({ length: maxCutCount }, (_, index) => index + 1).map(count => (<option key={count} value={count}>{count}</option>))}
                        </select>
                        <button type="button" onClick={() => game.cut(Math.min(cutCount, maxCutCount))}>Снять колоду</button>
                    </>
                )}
                {isBotCutting && (<button type="button" onClick={game.cutBot}>Снятие компьютером</button>)}
                {canDeal && (<button type="button" onClick={game.deal}>Раздать карты</button>)}
                {isHumanReviewing && (<><span>Проверьте свою руку</span><button type="button" onClick={() => game.reviewHand(false)}>Продолжить</button>{observation.actions.canRequestRedeal && (<button type="button" onClick={() => game.reviewHand(true)}>Пересдача</button>)}</>)}
                {isBotReviewing && (<button type="button" onClick={game.reviewBot}>Проверка руки: {reviewPlayer?.name}</button>)}
                <BiddingControls observation={observation} players={players} onRaise={game.raise} onPass={game.pass} onBotBid={game.bidBot} onChallenge={game.challenge} onBotChallenge={game.challengeBot}/>
                {observation.phase === GAME_PHASES.EXCHANGING && (<ExchangeControls observation={observation} players={players} onTake={game.take} onRedeal={game.redealTalon} onExchange={game.exchange} onBotExchange={game.exchangeBot}/>)}
                {(observation.phase === GAME_PHASES.CONTRACT || observation.phase === GAME_PHASES.PLAYING || observation.phase === GAME_PHASES.SCORING) && (<ContractControls observation={observation} players={players} onOrder={game.order} onBotOrder={game.orderBot} onResignation={game.reviewResignation} onBotResignation={game.reviewBotResignation}/>)}
                <TrickControls observation={observation} players={players} selectedCard={selectedCard} onPlay={game.play} onBotPlay={game.playBot} onContinue={game.continueTrick}/>
                {error !== null && (<span role="alert">{error}</span>)}
            </section>
        </GameTable>
    );
}