import { useState } from "react";
import type { ReactElement } from "react";

import { GAME_PHASES, BID_STEP } from "thousand-game";

import type { TableObservation } from "../game/types.ts";
import type { TablePlayer } from "../game/table-model.ts";

// ##############
// Contract controls properties.
// Свойства управления заказом.
// ##############

type ContractControlsProps = {
    readonly observation: TableObservation;
    readonly players: readonly TablePlayer[];

    readonly onOrder: (amount: number) => void;
    readonly onBotOrder: () => void;

    readonly onResignation: (resign: boolean) => void;
    readonly onBotResignation: () => void;
};

// ##############
// Contract amount selection.
// Выбор окончательного заказа.
// ##############

function ContractAmount({ min, max, onOrder }: { readonly min: number; readonly max: number; readonly onOrder: (amount: number) => void; }): ReactElement {
    const [amount, setAmount] = useState(min);

    return (
        <div className="contract-amount">
            <small>Допустимый заказ: {min}–{max}</small>

            <div className="contract-stepper">
                <button type="button" aria-label="Уменьшить заказ" disabled={amount <= min} onClick={() => setAmount(current => Math.max(min, current - BID_STEP))}>−</button>
                <strong aria-live="polite">{amount}</strong>
                <button type="button" aria-label="Увеличить заказ" disabled={amount >= max} onClick={() => setAmount(current => Math.min(max, current + BID_STEP))}>+</button>
            </div>

            <button type="button" onClick={() => onOrder(amount)}>Заказать {amount}</button>
        </div>
    );
}

// ##############
// Contract and resignation controls.
// Управление заказом и росписью.
// ##############

export function ContractControls({ observation, players, onOrder, onBotOrder, onResignation, onBotResignation }: ContractControlsProps): ReactElement | null {
    const { bidding, contract, actions, resignationPlayerId } = observation;

    if (bidding === null)
        return null;

    const bidder = players.find(player => player.playerId === bidding.highestBidderId);
    const isHuman = bidding.highestBidderId === observation.playerId;

    const min = actions.minContract;
    const max = actions.maxContract;

    // ##############
    // Final contract declaration.
    // Объявление окончательного заказа.
    // ##############

    if (observation.phase === GAME_PHASES.CONTRACT)
    {
        return (
            <section className="contract-controls" aria-label="Окончательный заказ">
                <strong>Заказчик: {bidder?.name}</strong>
                <span>Выигранная ставка: {bidding.currentBid}</span>
                {isHuman && min !== null && max !== null && (<ContractAmount min={min} max={max} onOrder={onOrder}/>)}
                {!isHuman && (<button type="button" onClick={onBotOrder}>Объявление заказа: {bidder?.name}</button>)}
            </section>
        );
    }

    if (contract === null)
        return null;

    // ##############
    // Resignation review.
    // Проверка возможности росписи.
    // ##############

    return (
        <section className="contract-controls" aria-label="Объявленный заказ">
            <div className="contract-summary">
                <small>Заказ · {bidder?.name}</small>
                <strong>{contract.amount}</strong>
            </div>
            {resignationPlayerId === observation.playerId && (
                <div className="contract-actions">
                    <button type="button" onClick={() => onResignation(false)}>Начать розыгрыш</button>
                    <button type="button" onClick={() => onResignation(true)}>Расписаться</button>
                </div>
            )}
            {resignationPlayerId !== null && resignationPlayerId !== observation.playerId && (<button type="button" onClick={onBotResignation}>Решение по заказу: {bidder?.name}</button>)}
            {contract.resigned && (<span role="status">Заказчик расписался. Раздача завершена.</span>)}
            {observation.phase === GAME_PHASES.PLAYING && resignationPlayerId === null && (<span>Заказ принят. Начало розыгрыша.</span>)}
        </section>
    );
}