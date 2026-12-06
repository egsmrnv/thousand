import type { ReactElement, ReactNode } from "react";
import type { TablePlayer } from "../game/table-model.ts";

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

    return (
        <section className={`player-seat seat-${player.seat}`} data-current={player.isCurrent} data-active={player.isActive} data-human={player.isHuman} data-winner={player.isWinner} aria-label={player.name} data-passed={player.hasPassed} data-bidder={player.isHighestBidder}>
            <div className="seat-info">
                <div className="seat-avatar" aria-hidden="true">{player.symbol}</div>
                <div className="seat-details">
                    <strong>{player.name}</strong>
                    <span className="seat-score">{player.totalPoints}</span>
                </div>
                <div className="seat-status">
                    {player.isDealer && (<span>Сдающий</span>)}
                    {!player.isActive && (<span>Вне розыгрыша</span>)}
                    {player.isCurrent && (<span>Ход</span>)}
                    {player.isWinner && (<span>Победитель</span>)}
                    {player.isHighestBidder && (<span>Лидер торгов</span>)}
                    {player.hasPassed && (<span>Пас</span>)}
                    {player.isContractor && (<span>Заказчик</span>)}
                </div>
            </div>
            {children}
            <div className="seat-round">
                <span>Очки: {player.roundPoints}</span>
                <span>Взятки: {player.tricksWon}</span>
            </div>
        </section>
    );
}