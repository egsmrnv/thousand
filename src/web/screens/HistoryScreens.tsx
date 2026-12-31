import { useState, useEffect } from "react";
import type { ReactElement } from "react";
import type { GameController, TableObservation } from "../game/types.ts";
import type { AccountGame } from "../../multiplayer/profile.ts";
import { ACCOUNT_ENABLED, account, syncResults } from "../game/account.ts";
import type { ArchiveEntry, HistoryPlayer, HistoryRound } from "../game/archive.ts";
import { getHistoryPlayers, getHistoryRounds, getLocalProfile, groupHistory } from "../game/archive.ts";
import { usePreferences } from "../preferences/context.ts";
import { SuitLabel } from "../components/TrickControls.tsx";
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
// Local profile.
// Локальный профиль.
// ##############

function ProfileStatistics({ archive, personal }: { readonly archive: readonly ArchiveEntry[]; personal?: boolean }): ReactElement {
    const { language, t } = useTranslation();
    const { preferences: { appearance } } = usePreferences();
    const profile = getLocalProfile(archive);
    const number = new Intl.NumberFormat(language).format;
    const percentage = new Intl.NumberFormat(language, { style: "percent", maximumFractionDigits: 1 });
    const metrics = [
        ["talonsTaken", profile.talonsTaken],
        ["tricksPlayed", profile.detailedGames ? profile.tricksPlayed : null],
        ["contractsDone", profile.contractsDone],
        ["tricksWon", profile.detailedGames ? profile.tricksWon : null],
        ["bestContract", profile.bestContract],
        ["roundPoints", profile.detailedGames ? profile.roundPoints : null]
    ] as const;

    return (
        <section className="results-section profile-stats">
            <header><h2>{t(personal ? "accountStatistics" : "localProfile")}</h2><p className="history-note">{t(personal ? "accountScope" : "profileScope")}</p></header>
            <dl className="profile-summary">
                <div><dt>{t("gamesPlayed")}</dt><dd>{number(profile.games)}</dd></div>
                <div><dt>{t("gamesWon")}</dt><dd>{number(profile.wins)}</dd></div>
                <div><dt>{t("winRate")}</dt><dd>{percentage.format(profile.wins / profile.games)}</dd></div>
                <div><dt>{t("careerScore")}</dt><dd data-stat="score" data-negative={profile.score < 0}>{number(profile.score)}</dd></div>
            </dl>
            <dl className="profile-metrics">
                {metrics.map(([key, value]) => (<div key={key}><dt>{t(key)}</dt><dd>{value === null ? "—" : number(value)}</dd></div>))}
            </dl>
            {profile.detailedGames > 0 && (
                <table className="profile-marriages">
                    <thead><tr><th scope="col">{t("marriageStats")}</th><th scope="col">{t("heldMarriages")}</th><th scope="col">{t("declaredMarriages")}</th></tr></thead>
                    <tbody>
                        {profile.marriages.map(({ kind, received, declared }) => (
                            <tr key={kind}>
                                <th scope="row">{kind === "ace" ? t("fourAces") : <SuitLabel suit={kind} style={appearance.style}/>}</th>
                                <td>{number(received)}</td><td>{number(declared)}</td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            )}
            {profile.detailedGames < profile.games && <p className="history-note">{t("profileDetailsNote", { count: number(profile.detailedGames), total: number(profile.games) })}</p>}
            <p className="history-note">{t("profileCounting")}</p>
        </section>
    );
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
            <summary><span>{dateFormat.format(game.finishedAt)}{"mode" in game && " · " + t(game.mode === "solo" ? "accountSolo" : "accountRoom")}</span><strong>{winner === undefined ? t("gameOver") : t("winnerName", { name: winner.name[language] })}</strong><small>{t("completedRounds", { count: game.rounds.length })}</small></summary>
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

export function AccountHistory({ owner }: { owner: string }): ReactElement {
    const { language, t } = useTranslation();
    const [games, setGames] = useState<AccountGame[]>();
    const [filter, setFilter] = useState<"all" | "solo" | "room">("all");
    const [failure, setFailure] = useState(false);
    const [pending, setPending] = useState(false);
    useEffect(() => {
        let active = true;
        async function load(): Promise<void> {
            const saved = await syncResults(owner);
            const data = await account({ kind: "history", owner });
            if (!active) return;
            if (!data.games) throw new Error("Missing account history.");
            setPending(!saved);
            setGames(data.games);
        }
        void load().catch(() => { if (active) setFailure(true); });
        return () => { active = false; };
    }, [owner]);

    if (failure) return <p role="alert">{t("accountOffline")}</p>;
    if (!games) return <p role="status">{t("accountLoading")}</p>;
    const selected = filter === "all" ? games : games.filter(game => game.mode === filter);
    const dateFormat = new Intl.DateTimeFormat(language, { dateStyle: "medium", timeStyle: "short" });

    return (
        <div className="account-history">
            {pending && <p role="alert">{t("accountPending")}</p>}
            <div className="room-options" role="group" aria-label={t("gameHistory")}>
                {(["all", "solo", "room"] as const).map(mode => <button key={mode} type="button" aria-pressed={mode === filter} onClick={() => setFilter(mode)}>{t(mode === "all" ? "accountAll" : mode === "solo" ? "accountSolo" : "accountRoom")}</button>)}
            </div>
            {selected.length ? (
                <>
                    <ProfileStatistics archive={selected} personal/>
                    <section className="results-section">
                        <h2>{t("finishedGames")}</h2>
                        {selected.map(game => <ArchivedGame key={game.id} game={game} dateFormat={dateFormat} notices={[]}/>)}
                    </section>
                </>
            ) : <p>{t("accountEmpty")}</p>}
        </div>
    );
}

export function GameHistoryScreen({ owner, archive, saved, finishedLog, onBack }: { readonly owner?: string; readonly archive: readonly ArchiveEntry[]; readonly saved: boolean; readonly finishedLog: { readonly id: string; readonly notices: readonly GameNotice[] } | null; readonly onBack: () => void }): ReactElement {
    const { language, t } = useTranslation();
    const dateFormat = new Intl.DateTimeFormat(language, { dateStyle: "medium", timeStyle: "short" });

    if (ACCOUNT_ENABLED && owner)
        return <ScreenFrame title={t("gameHistory")} onBack={onBack}><AccountHistory key={owner} owner={owner}/></ScreenFrame>;

    return (
        <ScreenFrame title={t("gameHistory")} onBack={onBack}>
            {!saved && <p role="alert">{t("archiveNotSaved")}</p>}
            {archive.length === 0 ? (<p>{t("emptyGameHistory")}</p>) : (
                <>
                    <ProfileStatistics archive={archive}/>
                    <section className="results-section">
                        <h2>{t("finishedGames")}</h2>
                        {archive.map(game => (<ArchivedGame key={game.id} game={game} dateFormat={dateFormat} notices={finishedLog?.id === game.id ? finishedLog.notices : []}/>))}
                    </section>
                </>
            )}
        </ScreenFrame>
    );
}
