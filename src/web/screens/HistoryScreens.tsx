import { useState } from "react";
import type { ReactElement } from "react";
import type { GameController, TableObservation } from "../game/types.ts";
import type { ArchiveEntry, HistoryPlayer, HistoryRound } from "../game/archive.ts";
import { getHistoryPlayers, getHistoryRounds, groupHistory } from "../game/archive.ts";
import { useTranslation } from "../locale-context.ts";
import { ScreenFrame } from "./ScreenFrame.tsx";
import { isAlert } from "../game/events.ts";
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
    readonly humanPlayerId: number;
    readonly notices: readonly GameNotice[];
    readonly finished?: boolean;
};

function AttemptRow({ items, players, cancelled, humanPlayerId }: { readonly items: readonly GameNotice[]; readonly players: readonly HistoryPlayer[]; readonly cancelled: boolean; readonly humanPlayerId: number }): ReactElement {
    const { language, t } = useTranslation();
    const [expanded, setExpanded] = useState(false);
    const first = items[0];
    const visible = expanded ? items : items.filter(isAlert);

    return (
        <tr className="history-attempt">
            <td colSpan={3 + players.length}>
                <div className="attempt-content">
                    <button type="button" aria-label={t("historyToggle", { number: first.roundNumber, attempt: first.dealAttempt, count: items.length }) + (cancelled ? " · " + t("historyCancelled") : "")} aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
                        <span aria-hidden="true">{expanded ? "▾" : "▸"}</span>
                        {t("noticeAttempt", { attempt: first.dealAttempt })} · {cancelled && <>{t("historyCancelled")} · </>}{t("historyEvents", { count: items.length })}
                    </button>
                    {visible.map((item, index) => (<NoticeLine key={index} item={item} name={players.find(player => player.playerId === item.playerId)?.name[language] ?? ""} ownAlert={item.playerId === humanPlayerId && isAlert(item)}/>))}
                </div>
            </td>
        </tr>
    );
}

function RoundHistoryTable({ players, rounds, notices, humanPlayerId, finished = false }: RoundHistoryTableProps): ReactElement {
    const { language, t } = useTranslation();

    const groups = groupHistory(rounds, notices);
    if (groups.length === 0)
        return (<p>{t("emptyRoundHistory")}</p>);

    return (
        <section className="results-section">
            <p className="history-note">{t(notices.length ? "roundHistoryNote" : "archivedScoresNote")}</p>
            <div className="results-table-scroll" tabIndex={0} role="region" aria-label={t("roundHistory")}>
                <table className="results-table history-table">
                    <thead><tr><th scope="col">№</th><th scope="col">{t("contract")}</th><th scope="col">{t("result")}</th>{players.map(player => (<th key={player.playerId} scope="col" data-human={player.playerId === humanPlayerId}>{player.name[language]}</th>))}</tr></thead>
                    {groups.map(({ number, result, attempts }) => {
                        const contractor = players.find(player => player.playerId === result?.contractorId);
                        return (
                            <tbody key={number}>
                                <tr data-own-contract={result?.contractorId === humanPlayerId || undefined}>
                                    <th scope="rowgroup">{number}</th>
                                    {result === undefined ? (<td colSpan={2 + players.length}>{t("historyInProgress")}</td>) : (
                                        <>
                                            <td className="history-contract">{contractor && `${contractor.name[language]} — `}<strong data-outcome={result.outcome}>{result.amount}</strong></td>
                                            <td data-outcome={result.outcome}>{t(result.outcome)}</td>
                                            {players.map(player => {
                                                const score = result.scores.find(score => score.playerId === player.playerId);
                                                const delta = score?.delta ?? 0;
                                                const signedDelta = delta > 0 ? `+${delta}` : `−${Math.abs(delta)}`;
                                                return (<td key={player.playerId} data-human={player.playerId === humanPlayerId}>{score === undefined ? "—" : <><strong className="history-score">{score.total}</strong>{delta !== 0 && (<small className="history-delta" data-delta={Math.sign(delta)} aria-label={`${t("scoreChange")}: ${signedDelta}`}>{signedDelta}</small>)}</>}</td>);
                                            })}
                                        </>
                                    )}
                                </tr>
                                {attempts.map((items, index) => (<AttemptRow key={items[0].dealAttempt} items={items} players={players} cancelled={index < attempts.length - 1} humanPlayerId={humanPlayerId}/>))}
                            </tbody>
                        );
                    })}
                    <tfoot><tr><th scope="row" colSpan={3}>{t(finished ? "finalScore" : "currentScore")}</th>{players.map(player => (<td key={player.playerId} data-human={player.playerId === humanPlayerId}>{player.points}</td>))}</tr></tfoot>
                </table>
            </div>
        </section>
    );
}

export function CurrentRoundHistory({ observation, getBotId, finished = false }: { readonly observation: TableObservation; readonly getBotId: GameController["getBotId"]; readonly finished?: boolean }): ReactElement {
    return (<RoundHistoryTable players={getHistoryPlayers(observation, getBotId)} rounds={getHistoryRounds(observation.roundHistory)} humanPlayerId={observation.playerId} notices={observation.notices} finished={finished}/>);
}

// ##############
// Finished game archive.
// Архив завершённых партий.
// ##############

function ArchivedGame({ game, dateFormat, notices }: { readonly game: ArchiveEntry; readonly notices: readonly GameNotice[]; readonly dateFormat: Intl.DateTimeFormat }): ReactElement {
    const { language, t } = useTranslation();
    const [expanded, setExpanded] = useState(false);
    const winner = game.players.find(player => player.playerId === game.winnerId);

    return (
        <details className="results-details history-entry" onToggle={event => setExpanded(event.currentTarget.open)}>
            <summary><span>{dateFormat.format(game.finishedAt)}</span><strong>{winner === undefined ? t("gameOver") : t("winnerName", { name: winner.name[language] })}</strong><small>{t("completedRounds", { count: game.rounds.length })}</small></summary>
            {expanded && (
                <>
                    <div className="results-standings">
                        {game.players.map(player => (<article className="standing-player" key={player.playerId} data-winner={player.playerId === game.winnerId}><span aria-hidden="true">{player.symbol}</span><div className="standing-name">{player.name[language]}</div><strong>{player.points}</strong></article>))}
                    </div>
                    <RoundHistoryTable players={game.players} rounds={game.rounds} notices={notices} humanPlayerId={game.humanPlayerId} finished/>
                </>
            )}
        </details>
    );
}

export function GameHistoryScreen({ archive, finishedLog, onBack }: { readonly archive: readonly ArchiveEntry[]; readonly finishedLog: { readonly id: string; readonly notices: readonly GameNotice[] } | null; readonly onBack: () => void }): ReactElement {
    const { language, t } = useTranslation();
    const dateFormat = new Intl.DateTimeFormat(language, { dateStyle: "medium", timeStyle: "short" });

    return (
        <ScreenFrame title={t("gameHistory")} onBack={onBack}>
            {archive.length === 0 ? (<p>{t("emptyGameHistory")}</p>) : archive.map(game => (<ArchivedGame key={game.id} game={game} dateFormat={dateFormat} notices={finishedLog?.id === game.id ? finishedLog.notices : []}/>))}
        </ScreenFrame>
    );
}
