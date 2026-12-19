import type { ReactElement } from "react";

import { GAME_PHASES, BARREL_SCORE, BARREL_ATTEMPTS, BOLT_PENALTY_LIMIT } from "thousand-game";
import type { FinalPlayerRoundScore } from "thousand-game";

import type { TableObservation } from "../game/types.ts";
import type { TablePlayer } from "../game/table-model.ts";
import { getBarrelStatus, getScoreBreakdown } from "../game/results-model.ts";
import { Icon } from "../PlayingCard.tsx";
import { ScoreValue } from "./ScoreValue.tsx";

import { useTranslation } from "../locale-context.ts";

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
    const { t } = useTranslation();
    const { rules, winnerId, roundResult } = observation;
    const contract = player.isContractor ? observation.contract : null;
    const outcome = roundResult === null ? null : roundResult.resigned ? "resigned" : roundResult.contractDone ? "fulfilled" : "failed";

    const { resetAfterBase, resetAfterBolt } = getScoreBreakdown(score);
    const barrelStatus = getBarrelStatus(score, winnerId);

    return (
        <article className="player-result" data-human={player.isHuman} data-player-id={score.playerId} data-winner={score.playerId === winnerId} data-dealer={player.isDealer} data-contractor={player.isContractor}>
            <header className="player-result-header">
                <div className="seat-avatar">
                    <span aria-hidden="true">{player.symbol}</span>
                    {player.isDealer && (<span className="dealer-indicator" role="img" aria-label={t("dealer")} title={t("dealer")}><Icon name="gameDealer"/></span>)}
                    {player.isContractor && (<span className="initiative-indicator" role="img" aria-label={t("contractor")} title={t("contractor")}><Icon name="gameContractor"/></span>)}
                </div>

                <div className="player-result-name">
                    <strong>{player.name}</strong>
                    <small>{!score.isActive ? t("inactiveDealer") : player.isContractor ? t("contractor") : t("opponent")}</small>
                </div>

                <div className="player-result-total">
                    <strong><ScoreValue points={score.totalPoints}/></strong>
                </div>
            </header>

            {contract !== null && outcome !== null && (
                <div className="player-result-contract" data-outcome={outcome}>
                    <strong>{t(outcome === "resigned" ? "resigned" : outcome === "fulfilled" ? "contractDone" : "contractFailed")}</strong>
                    <span>{outcome === "resigned" ? `${t("contract")} · ${contract.amount}` : `${player.roundPoints} / ${contract.amount}`}</span>
                </div>
            )}

            <dl className="score-breakdown">
                <dt>{t("previousScore")}</dt>
                <dd>{score.previousPoints}</dd>

                <dt>{t("baseDelta")}</dt>
                <dd data-delta={Math.sign(score.baseDelta)}>{formatDelta(score.baseDelta)}</dd>

                {resetAfterBase !== 0 && (<><dt>{t("scoreReset")}</dt><dd>{formatDelta(resetAfterBase)}</dd></>)}

                {rules.enableBolts && (<><dt>{t("bolts")}{score.boltAdded && (<> <strong className="result-bolt-added">+1</strong></>)}</dt><dd className="result-bolts">{score.bolts} / {BOLT_PENALTY_LIMIT}</dd></>)}

                {score.boltDelta !== 0 && (<><dt>{t("boltPenalty")}</dt><dd className="result-bolt-penalty" data-delta={-1}>{formatDelta(score.boltDelta)}</dd></>)}

                {resetAfterBolt !== 0 && (<><dt>{t("resetAfterBolt")}</dt><dd>{formatDelta(resetAfterBolt)}</dd></>)}

                {score.barrelDelta !== 0 && (<><dt>{t("barrelDelta")}</dt><dd data-delta={Math.sign(score.barrelDelta)}>{formatDelta(score.barrelDelta)}</dd></>)}

                {rules.allowRedeal && rules.enableBananas && (<><dt>{t("bananasRemaining")}</dt><dd>{player.bananasRemaining}</dd></>)}
            </dl>

            {barrelStatus !== null && (<strong className="barrel-status" data-barrel={barrelStatus}>{t(barrelStatus)}</strong>)}

            {score.totalPoints === BARREL_SCORE && winnerId === null && (<small className="result-barrel-attempts">{t("barrelAttempts", { count: BARREL_ATTEMPTS - score.barrelAttemptsUsed })}</small>)}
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
    const { t } = useTranslation();
    const { roundResult, phase } = observation;

    if (roundResult === null)
        return null;

    const winner = players.find(player => player.playerId === roundResult.winnerId);

    return (
        <section className="scoring-controls" aria-label={t("roundResults")}>
            <header className="scoring-header"><h2>{t("roundNumber", { number: roundResult.roundNumber })}</h2></header>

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
                    <strong>{t("gameOver")}</strong>
                    <span>{t("winnerName", { name: winner.name })}</span>
                </div>
            )}

            {phase === GAME_PHASES.SCORING && onNextRound !== undefined && (<button type="button" className="next-round-button" onClick={onNextRound}>{t("nextRound")}</button>)}
        </section>
    );
}
