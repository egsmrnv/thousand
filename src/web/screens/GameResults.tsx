import type { ReactElement } from "react";

import { DesignSettings } from "../DesignSettings.tsx";
import type { Design } from "../DesignSettings.tsx";

import { ScoringControls } from "../components/ScoringControls.tsx";

import { getGameStatistics } from "../game/results-model.ts";
import type { TableObservation } from "../game/types.ts";
import type { TablePlayer } from "../game/table-model.ts";

import "../table.css";
import "./setup.css";
import "./results.css";

// ##############
// Game results properties.
// Свойства итогового экрана.
// ##############

type GameResultsProps = {
    readonly observation: TableObservation;
    readonly players: readonly TablePlayer[];

    readonly design: Design;
    readonly onDesignChange: (design: Design) => void;

    readonly onReplay: () => void;
    readonly onExit: () => void;
};

// ##############
// Game results.
// Результаты партии.
// ##############

export function GameResults({ observation, players, design, onDesignChange, onReplay, onExit }: GameResultsProps): ReactElement {
    const { winnerId, roundHistory } = observation;

    const winner = players.find(player => player.playerId === winnerId);
    const statistics = getGameStatistics(players, roundHistory, winnerId);

    if (winner === undefined)
        throw new Error("Game winner not found.");

    return (
        <main className="game-table setup-screen results-screen" data-table-theme={design.theme} data-felt={design.felt}>
            <section className="setup-panel results-panel">

                {/* Game winner. / Победитель партии. */}

                <header className="results-winner">
                    <div className="winner-avatar" aria-hidden="true">{winner.symbol}</div>

                    <small>Партия завершена</small>
                    <h1>{winner.isHuman ? "Вы победили!" : `Победитель: ${winner.name}`}</h1>
                    <strong className="winner-score">{winner.totalPoints}</strong>
                    <span>Завершённых раздач: {roundHistory.length}</span>
                </header>

                {/* Final standings. / Итоговый счёт. */}

                <section className="results-section">
                    <h2>Итоговый счёт</h2>

                    <div className="results-standings">
                        {statistics.map(({ player }) => (
                            <article className="standing-player" key={player.playerId} data-winner={player.playerId === winnerId}>
                                <div className="seat-avatar" aria-hidden="true">{player.symbol}</div>

                                <div className="standing-name">
                                    <strong>{player.name}</strong>
                                    {player.playerId === winnerId && (<small>Победитель</small>)}
                                </div>

                                <strong className="standing-score">{player.totalPoints}</strong>
                            </article>
                        ))}
                    </div>
                </section>

                {/* Game statistics. / Статистика партии. */}

                <section className="results-section">
                    <h2>Статистика</h2>

                    {statistics.map(stats => (
                        <details className="results-details" key={stats.player.playerId} open={stats.player.isHuman}>
                            <summary>{stats.player.symbol} {stats.player.name}</summary>

                            <dl className="score-breakdown">
                                <dt>Разыгранные раздачи</dt>
                                <dd>{stats.roundsPlayed}</dd>

                                <dt>Очки за розыгрыш</dt>
                                <dd>{stats.roundPoints}</dd>

                                <dt>Выигранные взятки</dt>
                                <dd>{stats.tricksWon}</dd>

                                <dt>Полученные заказы</dt>
                                <dd>{stats.contracts}</dd>

                                <dt>Выполненные заказы</dt>
                                <dd>{stats.contractsDone}</dd>

                                <dt>Проваленные заказы</dt>
                                <dd>{stats.contractsFailed}</dd>

                                <dt>Росписи</dt>
                                <dd>{stats.contractsResigned}</dd>

                                <dt>Выполнение заказов</dt>
                                <dd>{stats.contracts === 0 ? "—" : `${Math.round(stats.contractsDone / stats.contracts * 100)}%`}</dd>
                            </dl>
                        </details>
                    ))}
                </section>

                {/* Score history. / История счёта. */}

                <section className="results-section">
                    <h2>История раздач</h2>

                    <div className="results-table-scroll">
                        <table className="results-table">
                            <thead>
                                <tr>
                                    <th scope="col">№</th>
                                    <th scope="col">Заказчик</th>
                                    <th scope="col">Заказ</th>
                                    <th scope="col">Результат</th>
                                    {players.map(player => (<th key={player.playerId} scope="col">{player.name}</th>))}
                                </tr>
                            </thead>

                            <tbody>
                                {roundHistory.map(round => (
                                    <tr key={round.result.roundNumber}>
                                        <th scope="row">{round.result.roundNumber}</th>
                                        <td>{players.find(player => player.playerId === round.contractPlayerId)?.name}</td>
                                        <td>{round.contractAmount}</td>
                                        <td>{round.result.resigned ? "Роспись" : round.result.contractDone ? "Выполнен" : "Не выполнен"}</td>
                                        {players.map(player => (<td key={player.playerId}>{round.result.players.find(score => score.playerId === player.playerId)?.totalPoints ?? "—"}</td>))}
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                </section>

                {/* Last round details. / Детали последней раздачи. */}

                <details className="results-details">
                    <summary>Результаты последней раздачи</summary>
                    <ScoringControls observation={observation} players={players}/>
                </details>

                {/* Game navigation. / Навигация. */}

                <footer className="setup-actions">
                    <button type="button" className="setup-button" onClick={onExit}>В главное меню</button>
                    <button type="button" className="setup-button primary" onClick={onReplay}>Играть снова</button>
                </footer>

            </section>

            <DesignSettings design={design} onChange={onDesignChange}/>
        </main>
    );
}