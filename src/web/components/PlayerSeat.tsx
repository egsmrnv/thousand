import type { ReactElement, ReactNode } from "react";
import type { TablePlayer } from "../game/table-model.ts";
import { Icon } from "../PlayingCard.tsx";
import { ScoreValue } from "./ScoreValue.tsx";
import { getContractStatus } from "../i18n.ts";
import { useTranslation } from "../locale-context.ts";

// ##############
// Player seat properties.
// Свойства места игрока.
// ##############

type PlayerSeatProps = {
    readonly player: TablePlayer;
    readonly activity?: ReactNode;
    readonly awaitingCard?: boolean;
    readonly onReceiveCard?: () => void;
    readonly onUndoTransfer?: () => void;
    readonly children?: ReactNode;
};

// ##############
// Player seat.
// Место игрока.
// ##############

export function PlayerSeat({ player, activity, awaitingCard, onReceiveCard, onUndoTransfer, children }: PlayerSeatProps): ReactElement {
    const { t, language } = useTranslation();
    const progress = player.contractProgress;

    return (
        <section className={`player-seat seat-${player.seat}`} data-player-id={player.playerId} data-current={player.isCurrent} data-active={player.isActive} data-human={player.isHuman} data-winner={player.isWinner} aria-label={player.name} data-passed={player.hasPassed} data-bidder={player.isHighestBidder} data-contractor={progress !== null} data-initiative={player.hasInitiative} data-awaiting-card={awaitingCard || undefined}>
            {!player.isHuman && (
                <div className="seat-activity">
                    <div className="seat-activity-status" role="status" aria-label={player.name}>{activity}</div>
                    {onUndoTransfer && (<button type="button" className="seat-transfer-undo" aria-label={t("undoCardTransfer", { name: player.name })} onClick={onUndoTransfer}><span aria-hidden="true">✓</span> {t("exchangeUndo")}</button>)}
                </div>
            )}
            <div className="seat-body">
                <div className="seat-info">
                    <div className="seat-heading">
                        <div className="seat-avatar">
                            <span aria-hidden="true">{player.symbol}</span>
                            {player.isDealer && (<span className="dealer-indicator" role="img" aria-label={t("dealer")} title={t("dealer")}><Icon name="gameDealer"/></span>)}
                            {player.hasInitiative && (<span className="initiative-indicator" role="img" aria-label={t("trickInitiative")} title={t("trickInitiative")}><Icon name="gameContractor"/></span>)}
                            {player.isHighestBidder && (<span className="bid-leader-indicator" role="img" aria-label={t("leadingBidder")} title={t("leadingBidder")}><Icon name="gameBidLeader2"/></span>)}
                        </div>
                        <div className="seat-details">
                            <strong>{player.name}</strong>
                            <span className="seat-score"><ScoreValue points={player.totalPoints}/></span>
                        </div>
                    </div>
                    <div className="seat-round">
                        {progress === null ? (<span>{t("seatRoundPoints")}: <ScoreValue points={player.roundPoints} round/></span>) : (
                            <>
                                <div className="seat-contract" data-reached={progress.remaining === 0}>
                                    <div className="contract-count">
                                        <span>{t("contract")}</span>
                                        <strong><ScoreValue points={player.roundPoints} round/> / {progress.amount}</strong>
                                    </div>
                                    <div className="contract-meter">
                                        <progress max={progress.amount} value={Math.min(player.roundPoints, progress.amount)} aria-label={t("contractProgress")} aria-valuetext={t("contractPoints", { points: player.roundPoints, amount: progress.amount })}/>
                                        <span className="contract-fill" aria-hidden="true"/>
                                    </div>
                                </div>
                                <span className="contract-status"><span className="contract-actual">{getContractStatus(language, progress.remaining)}</span><span className="contract-preview" aria-hidden="true"/></span>
                            </>
                        )}
                        <span>{t("tricks")}: {player.tricksWon}</span>
                    </div>
                    <div className="seat-status">
                        {!player.isActive && (<span>{t("inactivePlayer")}</span>)}
                        {player.isCurrent && (<span>{t("turn")}</span>)}
                        {player.isWinner && (<span>{t("winner")}</span>)}
                        {player.isHighestBidder && (<span>{t("leadingBidder")}</span>)}
                        {player.hasPassed && (<span>{t("pass")}</span>)}
                    </div>
                    {onReceiveCard && (<button type="button" className="seat-transfer-target" aria-label={t("transferCardTo", { name: player.name })} onClick={onReceiveCard}/>)}
                </div>
                {children}
            </div>
        </section>
    );
}
