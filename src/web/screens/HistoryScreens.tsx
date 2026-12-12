import type { ReactElement } from "react";
import type { GameController } from "../game/types.ts";
import type { ArchiveEntry, HistoryPlayer, HistoryRound } from "../game/archive.ts";
import { getHistoryPlayers, getHistoryRounds } from "../game/archive.ts";
import { useTranslation } from "../locale-context.ts";
import { ScreenFrame } from "./ScreenFrame.tsx";
import "./results.css";
import "./history.css";

// ##############
// Round history table.
// Таблица истории раздач.
// ##############

type RoundHistoryTableProps = {
    readonly players: readonly HistoryPlayer[];
    readonly rounds: readonly HistoryRound[];
    readonly finished?: boolean;
};

function RoundHistoryTable({ players, rounds, finished = false }: RoundHistoryTableProps): ReactElement {
    const { language, t } = useTranslation();

    if (rounds.length === 0)
        return (<p>{t("emptyRoundHistory")}</p>);

    return (
        <section className="results-section">
            <p className="history-note">{t("roundHistoryNote")}</p>
            <div className="results-table-scroll" tabIndex={0} role="region" aria-label={t("roundHistory")}>
                <table className="results-table history-table">
                    <thead><tr><th scope="col">№</th><th scope="col">{t("contractor")}</th><th scope="col">{t("contract")}</th><th scope="col">{t("result")}</th>{players.map(player => (<th key={player.playerId} scope="col">{player.name[language]}</th>))}</tr></thead>
                    <tbody>
                        {rounds.map(round => (
                            <tr key={round.number}>
                                <th scope="row">{round.number}</th>
                                <td>{players.find(player => player.playerId === round.contractorId)?.name[language]}</td>
                                <td>{round.amount}</td>
                                <td>{t(round.outcome)}</td>
                                {players.map(player => {
                                    const score = round.scores.find(score => score.playerId === player.playerId);
                                    return (<td key={player.playerId}>{score === undefined ? "—" : <><strong>{score.total}</strong><small className="history-delta" data-delta={Math.sign(score.delta)} aria-label={`${t("scoreChange")}: ${score.delta}`}>{score.delta > 0 ? `+${score.delta}` : score.delta}</small></>}</td>);
                                })}
                            </tr>
                        ))}
                    </tbody>
                    <tfoot><tr><th scope="row" colSpan={4}>{t(finished ? "finalScore" : "currentScore")}</th>{players.map(player => (<td key={player.playerId}><strong>{player.points}</strong></td>))}</tr></tfoot>
                </table>
            </div>
        </section>
    );
}

export function RoundHistoryScreen({ controller, onBack }: { readonly controller: GameController; readonly onBack: () => void }): ReactElement {
    const { t } = useTranslation();
    const observation = controller.getObservation();

    return (<ScreenFrame title={t("roundHistory")} onBack={onBack}><RoundHistoryTable players={getHistoryPlayers(observation, controller.getBotId)} rounds={getHistoryRounds(observation.roundHistory)}/></ScreenFrame>);
}

// ##############
// Finished game archive.
// Архив завершённых партий.
// ##############

export function GameHistoryScreen({ archive, onBack }: { readonly archive: readonly ArchiveEntry[]; readonly onBack: () => void }): ReactElement {
    const { language, t } = useTranslation();
    const dateFormat = new Intl.DateTimeFormat(language, { dateStyle: "medium", timeStyle: "short" });

    return (
        <ScreenFrame title={t("gameHistory")} onBack={onBack}>
            {archive.length === 0 ? (<p>{t("emptyGameHistory")}</p>) : archive.map(game => {
                const winner = game.players.find(player => player.playerId === game.winnerId);
                return (
                    <details className="results-details history-entry" key={game.id}>
                        <summary><span>{dateFormat.format(game.finishedAt)}</span><strong>{winner === undefined ? t("gameOver") : t("winnerName", { name: winner.name[language] })}</strong><small>{t("completedRounds", { count: game.rounds.length })}</small></summary>
                        <div className="results-standings">
                            {game.players.map(player => (<article className="standing-player" key={player.playerId} data-winner={player.playerId === game.winnerId}><span aria-hidden="true">{player.symbol}</span><div className="standing-name">{player.name[language]}</div><strong>{player.points}</strong></article>))}
                        </div>
                        <RoundHistoryTable players={game.players} rounds={game.rounds} finished/>
                    </details>
                );
            })}
        </ScreenFrame>
    );
}
