import type { ReactElement, ReactNode } from "react";
import type { TablePlayer } from "../game/table-model.ts";
import { useTranslation } from "../locale-context.ts";

// ##############
// Player seat properties.
// Свойства места игрока.
// ##############

type PlayerSeatProps = {
    readonly player: TablePlayer;
    readonly children?: ReactNode;
};

// ##############
// Player seat.
// Место игрока.
// ##############

export function PlayerSeat({ player, children }: PlayerSeatProps): ReactElement {
    const { t } = useTranslation();
    return (
        <section className={`player-seat seat-${player.seat}`} data-current={player.isCurrent} data-active={player.isActive} data-human={player.isHuman} data-winner={player.isWinner} aria-label={player.name} data-passed={player.hasPassed} data-bidder={player.isHighestBidder}>
            <div className="seat-info">
                <div className="seat-heading">
                    <div className="seat-avatar" aria-hidden="true">{player.symbol}</div>
                    <div className="seat-details">
                        <strong>{player.name}</strong>
                        <span className="seat-score">{player.totalPoints}</span>
                    </div>
                </div>
                <div className="seat-round">
                    <span>{t("seatRoundPoints")}: {player.roundPoints}</span>
                    <span>{t("tricks")}: {player.tricksWon}</span>
                </div>
                <div className="seat-status">
                    {player.isDealer && (<span>{t("dealer")}</span>)}
                    {!player.isActive && (<span>{t("inactivePlayer")}</span>)}
                    {player.isCurrent && (<span>{t("turn")}</span>)}
                    {player.isWinner && (<span>{t("winner")}</span>)}
                    {player.isHighestBidder && (<span>{t("leadingBidder")}</span>)}
                    {player.hasPassed && (<span>{t("pass")}</span>)}
                    {player.isContractor && (<span>{t("contractor")}</span>)}
                </div>
            </div>
            {children}
        </section>
    );
}
