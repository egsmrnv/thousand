import type { ReactElement } from "react";
import type { GameController, TableObservation } from "../game/types.ts";
import type { ArchiveEntry, HistoryPlayer, HistoryRound } from "../game/archive.ts";
import { getHistoryPlayers, getHistoryRounds } from "../game/archive.ts";
import { useTranslation } from "../locale-context.ts";
import { ScreenFrame } from "./ScreenFrame.tsx";
import type { GameNotice } from "../game/events.ts";
import { NoticeLine } from "../components/GameNotices.tsx";
import "./results.css";
import "./history.css";

// ##############
// Round history table.
// Таблица истории раздач.
// ##############

type RoundHistoryTableProps = {
    readonly players: readonly HistoryPlayer[];
    readonly rounds: readonly HistoryRound[];
    readonly humanPlayerId?: number;
    readonly finished?: boolean;
};

function RoundHistoryTable({ players, rounds, humanPlayerId, finished = false }: RoundHistoryTableProps): ReactElement {
    const { language, t } = useTranslation();

    if (rounds.length === 0)
        return (<p>{t("emptyRoundHistory")}</p>);

    return (
        <section className="results-section">
            <p className="history-note">{t("roundHistoryNote")}</p>
            <div className="results-table-scroll" tabIndex={0} role="region" aria-label={t("roundHistory")}>
                <table className="results-table history-table">
                    <thead><tr><th scope="col">№</th><th scope="col">{t("contract")}</th><th scope="col">{t("result")}</th>{players.map(player => (<th key={player.playerId} scope="col">{player.name[language]}</th>))}</tr></thead>
                    <tbody>
                        {rounds.map(round => {
                            const contractor = players.find(player => player.playerId === round.contractorId);
                            return (
                                <tr key={round.number} data-own-contract={round.contractorId === humanPlayerId || undefined}>
                                    <th scope="row">{round.number}</th>
                                    <td className="history-contract">{contractor && `${contractor.name[language]} — `}<strong data-outcome={round.outcome}>{round.amount}</strong></td>
                                    <td data-outcome={round.outcome}>{t(round.outcome)}</td>
                                    {players.map(player => {
                                        const score = round.scores.find(score => score.playerId === player.playerId);
                                        const delta = score?.delta ?? 0;
                                        const signedDelta = delta > 0 ? `+${delta}` : `−${Math.abs(delta)}`;
                                        return (<td key={player.playerId}>{score === undefined ? "—" : <><strong className="history-score">{score.total}</strong>{delta !== 0 && (<small className="history-delta" data-delta={Math.sign(delta)} aria-label={`${t("scoreChange")}: ${signedDelta}`}>{signedDelta}</small>)}</>}</td>);
                                    })}
                                </tr>
                            );
                        })}
                    </tbody>
                    <tfoot><tr><th scope="row" colSpan={3}>{t(finished ? "finalScore" : "currentScore")}</th>{players.map(player => (<td key={player.playerId}>{player.points}</td>))}</tr></tfoot>
                </table>
            </div>
        </section>
    );
}

export function NoticeHistory({ notices, players }: { readonly notices: readonly GameNotice[]; readonly players: readonly HistoryPlayer[] }): ReactElement | null {
    const { language, t } = useTranslation();
    if (!notices.length)
        return null;

    return (
        <section className="notice-history">
            <h3>{t("noticeHistory")}</h3>
            {[...notices].sort((a, b) => b.dealAttempt - a.dealAttempt).map((item, index) => (
                <div key={index}>
                    <small>{t("noticeAttempt", { round: item.roundNumber, attempt: item.dealAttempt })}</small>
                    <NoticeLine item={item} name={players.find(player => player.playerId === item.playerId)?.name[language] ?? ""}/>
                </div>
            ))}
        </section>
    );
}

export function CurrentRoundHistory({ observation, getBotId }: { readonly observation: TableObservation; readonly getBotId: GameController["getBotId"] }): ReactElement {
    const players = getHistoryPlayers(observation, getBotId);
    return (<><RoundHistoryTable players={players} rounds={getHistoryRounds(observation.roundHistory)} humanPlayerId={observation.playerId}/><NoticeHistory notices={observation.notices} players={players}/></>);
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
                        <NoticeHistory notices={game.notices} players={game.players}/>
                    </details>
                );
            })}
        </ScreenFrame>
    );
}
