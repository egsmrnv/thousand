import type { ReactElement } from "react";

import { GAME_PHASES, BARREL_SCORE, BARREL_ATTEMPTS, BOLT_PENALTY_LIMIT } from "thousand-game";
import type { FinalPlayerRoundScore } from "thousand-game";

import type { TableObservation } from "../game/types.ts";
import type { TablePlayer } from "../game/table-model.ts";

// ##############
// Score formatting.
// Форматирование очков.
// ##############

function formatDelta(points: number): string {
    return points > 0 ? `+${points}` : String(points);
}

// ##############
// Player score properties.
// Свойства результата игрока.
// ##############

type PlayerScoreProps = {
    readonly score: FinalPlayerRoundScore;
    readonly player: TablePlayer;
    readonly observation: TableObservation;
};

// ##############
// Player score.
// Результат игрока.
// ##############

function PlayerScore({ score, player, observation }: PlayerScoreProps): ReactElement {
    const { rules, winnerId } = observation;

    const resetAfterBase = score.pointsAfterBase - (score.previousPoints + score.baseDelta);
    const pointsBeforeBarrel = score.totalPoints - score.barrelDelta;
    const resetAfterBolt = pointsBeforeBarrel - (score.pointsAfterBase + score.boltDelta);

    const totalDelta = score.totalPoints - score.previousPoints;

    // ##############
    // Barrel presentation.
    // Отображение событий бочки.
    // ##############

    function getBarrelStatus(): string | null {
        if (score.playerId === winnerId)
            return "Победитель партии";

        if (winnerId !== null)
            return null;

        if (score.wasOnBarrel)
            return score.totalPoints === BARREL_SCORE ? "Остаётся на бочке" : "Слёт с бочки";

        if (score.totalPoints === BARREL_SCORE)
            return "Попадание на бочку";

        if (pointsBeforeBarrel >= BARREL_SCORE)
            return "Одновременное попадание на бочку";

        return null;
    }

    const barrelStatus = getBarrelStatus();

    return (
        <article className="player-result" data-winner={score.playerId === winnerId}>
            <header className="player-result-header">
                <div className="seat-avatar" aria-hidden="true">{player.symbol}</div>

                <div className="player-result-name">
                    <strong>{player.name}</strong>
                    <small>{!score.isActive ? "Неиграющий сдающий" : player.isContractor ? "Заказчик" : "Соперник"}</small>
                </div>

                <div className="player-result-total">
                    <strong>{score.totalPoints}</strong>
                    <span data-delta={Math.sign(totalDelta)}>{formatDelta(totalDelta)}</span>
                </div>
            </header>

            <dl className="score-breakdown">
                <dt>Предыдущий счёт</dt>
                <dd>{score.previousPoints}</dd>

                <dt>Начисление</dt>
                <dd data-delta={Math.sign(score.baseDelta)}>{formatDelta(score.baseDelta)}</dd>

                {resetAfterBase !== 0 && (<><dt>Самосвал</dt><dd>{formatDelta(resetAfterBase)}</dd></>)}

                {rules.enableBolts && (<><dt>Болты</dt><dd>{score.bolts} / {BOLT_PENALTY_LIMIT}</dd></>)}

                {score.boltDelta !== 0 && (<><dt>Штраф за болты</dt><dd data-delta={-1}>{formatDelta(score.boltDelta)}</dd></>)}

                {resetAfterBolt !== 0 && (<><dt>Самосвал после штрафа</dt><dd>{formatDelta(resetAfterBolt)}</dd></>)}

                {score.barrelDelta !== 0 && (<><dt>Корректировка бочки</dt><dd data-delta={Math.sign(score.barrelDelta)}>{formatDelta(score.barrelDelta)}</dd></>)}

                {rules.allowRedeal && rules.enableDrums && (<><dt>Осталось барабанов</dt><dd>{player.drumsRemaining}</dd></>)}
            </dl>

            {barrelStatus !== null && (<strong className="barrel-status">{barrelStatus}</strong>)}

            {score.totalPoints === BARREL_SCORE && winnerId === null && (<small>Осталось попыток: {BARREL_ATTEMPTS - score.barrelAttemptsUsed}</small>)}
        </article>
    );
}

// ##############
// Scoring controls properties.
// Свойства управления результатами.
// ##############

type ScoringControlsProps = {
    readonly observation: TableObservation;
    readonly players: readonly TablePlayer[];

    readonly onNextRound?: () => void;
};

// ##############
// Scoring controls.
// Итоги раздачи.
// ##############

export function ScoringControls({ observation, players, onNextRound }: ScoringControlsProps): ReactElement | null {
    const { roundResult, contract, phase } = observation;

    if (roundResult === null)
        return null;

    const contractor = players.find(player => player.playerId === contract?.playerId);
    const winner = players.find(player => player.playerId === roundResult.winnerId);

    return (
        <section className="scoring-controls" aria-label="Результаты раздачи">
            <header className="scoring-header">
                <h2>Раздача №{roundResult.roundNumber}</h2>
                <strong>{roundResult.resigned ? "Роспись" : roundResult.contractDone ? "Заказ выполнен" : "Заказ не выполнен"}</strong>

                {contract !== null && (<span>{contractor?.name} · {contract.amount}</span>)}
            </header>

            <div className="scoring-results">
                {roundResult.players.map(score => {
                    const player = players.find(player => player.playerId === score.playerId);

                    if (player === undefined)
                        throw new Error("Result player not found.");

                    return (<PlayerScore key={score.playerId} score={score} player={player} observation={observation}/>);
                })}
            </div>

            {winner !== undefined && (
                <div className="scoring-winner" role="status">
                    <strong>Партия завершена</strong>
                    <span>Победитель: {winner.name}</span>
                </div>
            )}

            {phase === GAME_PHASES.SCORING && onNextRound !== undefined && (<button type="button" className="next-round-button" onClick={onNextRound}>Следующая раздача</button>)}
        </section>
    );
}