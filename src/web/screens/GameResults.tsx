import type { MouseEvent, ReactElement, ReactNode, Ref } from "react";
import { NoticeHistory } from "./HistoryScreens.tsx";
import { getHistoryPlayers } from "../game/archive.ts";
import { KeyHint } from "../components/KeyHint.tsx";

import { PreferencesPanel } from "../preferences/PreferencesPanel.tsx";
import { usePreferences } from "../preferences/context.ts";

import { ScoringControls } from "../components/ScoringControls.tsx";
import { ScoreValue } from "../components/ScoreValue.tsx";

import { getGameStatistics } from "../game/results-model.ts";
import type { GameController, TableObservation } from "../game/types.ts";
import type { TablePlayer } from "../game/table-model.ts";

import { useTranslation } from "../locale-context.ts";

import "../table.css";
import "./setup.css";
import "./results.css";

// ##############
// Game results properties.
// Свойства итогового экрана.
// ##############

type GameResultsProps = {
    readonly headingRef: Ref<HTMLHeadingElement>;
    readonly tableRef: Ref<HTMLElement>;
    readonly observation: TableObservation;
    readonly players: readonly TablePlayer[];
    readonly allowMarriageHighlights: boolean;
    readonly onPreferencesOpenChange: (open: boolean) => void;

    readonly overlays: ReactNode;
    readonly getBotId: GameController["getBotId"];
    readonly onReplay: () => void;
    readonly onExit: (event: MouseEvent<HTMLButtonElement>) => void;
};

// ##############
// Game results.
// Результаты партии.
// ##############

export function GameResults({ overlays, getBotId, headingRef, tableRef, observation, players, allowMarriageHighlights, onPreferencesOpenChange, onReplay, onExit }: GameResultsProps): ReactElement {
    const { t } = useTranslation();
    const { preferences: { appearance, accessibility } } = usePreferences();
    const { winnerId, roundHistory } = observation;

    const winner = players.find(player => player.playerId === winnerId);
    const statistics = getGameStatistics(players, roundHistory, winnerId);

    if (winner === undefined)
        throw new Error("Game winner not found.");

    return (
        <main ref={tableRef} className="game-table setup-screen results-screen" data-table-theme={appearance.theme} data-felt={appearance.felt}>
            <section className="setup-panel results-panel scroll-panel">

                {/* Game winner. / Победитель партии. */}

                <header className="results-winner">
                    <div className="winner-avatar" aria-hidden="true">{winner.symbol}</div>

                    <small>{t("gameOver")}</small>
                    <h1 ref={headingRef} tabIndex={-1}>{winner.isHuman ? t("youWon") : t("winnerName", { name: winner.name })}</h1>
                    <strong className="winner-score"><ScoreValue points={winner.totalPoints}/></strong>
                    <span>{t("completedRounds", { count: roundHistory.length })}</span>
                </header>

                {/* Final standings. / Итоговый счёт. */}

                <section className="results-section">
                    <h2>{t("finalScore")}</h2>

                    <div className="results-standings">
                        {statistics.map(({ player }) => (
                            <article className="standing-player" key={player.playerId} data-winner={player.playerId === winnerId}>
                                <div className="seat-avatar" aria-hidden="true">{player.symbol}</div>

                                <div className="standing-name">
                                    <strong>{player.name}</strong>
                                    {player.playerId === winnerId && (<small>{t("winner")}</small>)}
                                </div>

                                <strong className="standing-score">{player.totalPoints}</strong>
                            </article>
                        ))}
                    </div>
                </section>

                {/* Game statistics. / Статистика партии. */}

                <section className="results-section">
                    <h2>{t("statistics")}</h2>

                    {statistics.map(stats => (
                        <details className="results-details" key={stats.player.playerId} open={stats.player.isHuman}>
                            <summary>{stats.player.symbol} {stats.player.name}</summary>

                            <dl className="score-breakdown">
                                <dt>{t("roundsPlayed")}</dt>
                                <dd>{stats.roundsPlayed}</dd>

                                <dt>{t("roundPoints")}</dt>
                                <dd>{stats.roundPoints}</dd>

                                <dt>{t("tricksWon")}</dt>
                                <dd>{stats.tricksWon}</dd>

                                <dt>{t("contracts")}</dt>
                                <dd>{stats.contracts}</dd>

                                <dt>{t("contractsDone")}</dt>
                                <dd>{stats.contractsDone}</dd>

                                <dt>{t("contractsFailed")}</dt>
                                <dd>{stats.contractsFailed}</dd>

                                <dt>{t("contractsResigned")}</dt>
                                <dd>{stats.contractsResigned}</dd>

                                <dt>{t("contractSuccessRate")}</dt>
                                <dd>{stats.contracts === 0 ? "—" : `${Math.round(stats.contractsDone / stats.contracts * 100)}%`}</dd>
                            </dl>
                        </details>
                    ))}
                </section>

                {/* Score history. / История счёта. */}

                <section className="results-section">
                    <h2>{t("roundHistory")}</h2>

                    <div className="results-table-scroll" tabIndex={0} role="region" aria-label={t("roundHistory")}>
                        <table className="results-table">
                            <thead>
                                <tr>
                                    <th scope="col">№</th>
                                    <th scope="col">{t("contractor")}</th>
                                    <th scope="col">{t("contract")}</th>
                                    <th scope="col">{t("result")}</th>
                                    {players.map(player => (<th key={player.playerId} scope="col">{player.name}</th>))}
                                </tr>
                            </thead>

                            <tbody>
                                {roundHistory.map(round => (
                                    <tr key={round.result.roundNumber}>
                                        <th scope="row">{round.result.roundNumber}</th>
                                        <td>{players.find(player => player.playerId === round.contractPlayerId)?.name}</td>
                                        <td>{round.contractAmount}</td>
                                        <td>{round.result.resigned ? t("resigned") : round.result.contractDone ? t("fulfilled") : t("failed")}</td>
                                        {players.map(player => (<td key={player.playerId}>{round.result.players.find(score => score.playerId === player.playerId)?.totalPoints ?? "—"}</td>))}
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                </section>

                {/* Last round details. / Детали последней раздачи. */}

                <details className="results-details">
                    <summary>{t("lastRoundResults")}</summary>
                    <ScoringControls observation={observation} players={players}/>
                </details>

                <NoticeHistory notices={observation.notices} players={getHistoryPlayers(observation, getBotId)}/>

                {/* Game navigation. / Навигация. */}

                <footer className="setup-actions">
                    <button type="button" className="setup-button" aria-keyshortcuts={accessibility.enableLetterShortcuts ? "Q" : undefined} onClick={onExit}>{t("returnToMenu")}<KeyHint keyName="Q"/></button>
                    <button type="button" className="setup-button primary" onClick={onReplay}>{t("replay")}</button>
                </footer>

            </section>

            {overlays}
            <PreferencesPanel allowMarriageHighlights={allowMarriageHighlights} onOpenChange={onPreferencesOpenChange}/>
        </main>
    );
}
