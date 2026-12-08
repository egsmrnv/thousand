import { useState } from "react";
import type { KeyboardEvent, ReactElement } from "react";

import { GAME_PHASES, BID_STEP } from "thousand-game";

import type { TableObservation } from "../game/types.ts";
import type { TablePlayer } from "../game/table-model.ts";

import { useTranslation } from "../locale-context.ts";
import { KeyHint } from "./KeyHint.tsx";

// ##############
// Contract controls properties.
// Свойства управления заказом.
// ##############

type ContractControlsProps = {
    readonly observation: TableObservation;
    readonly players: readonly TablePlayer[];
    readonly showKeyHints: boolean;

    readonly onOrder: (amount: number) => void;
    readonly onResignation: (resign: boolean) => void;
};

// ##############
// Contract amount selection.
// Выбор окончательного заказа.
// ##############

function ContractAmount({ min, max, showKeyHints, onOrder }: { readonly min: number; readonly max: number; readonly showKeyHints: boolean; readonly onOrder: (amount: number) => void; }): ReactElement {
    const { t } = useTranslation();
    const [amount, setAmount] = useState(min);

    function changeAmount(step: number): void {
        setAmount(current => Math.max(min, Math.min(max, current + step)));
    }

    function handleAmountKey(event: KeyboardEvent<HTMLDivElement>): void {
        if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey || event.nativeEvent.isComposing || event.currentTarget.closest("main")?.querySelector(":popover-open"))
            return;

        if (event.key === "ArrowUp" || event.key === "ArrowDown")
        {
            event.preventDefault();
            changeAmount(event.key === "ArrowUp" ? BID_STEP : -BID_STEP);
        }
        else if (event.key === "Enter")
        {
            event.preventDefault();
            if (!event.repeat)
                onOrder(amount);
        }
    }

    return (
        <div className="contract-amount" onKeyDown={handleAmountKey}>
            <small>{t("contractRange", { min, max })}</small>

            <div className="contract-stepper">
                <button type="button" aria-label={t("decreaseContract")} aria-keyshortcuts="ArrowDown" disabled={amount <= min} onClick={() => changeAmount(-BID_STEP)}>−</button>
                <strong aria-live="polite">{amount}</strong>
                <button type="button" aria-label={t("increaseContract")} aria-keyshortcuts="ArrowUp" disabled={amount >= max} onClick={() => changeAmount(BID_STEP)}>+</button>
            </div>

            <button type="button" aria-keyshortcuts="Enter" onClick={() => onOrder(amount)}>{t("orderAmount", { amount })}{showKeyHints && <KeyHint keyName="Enter" stacked/>}</button>
        </div>
    );
}

// ##############
// Contract and resignation controls.
// Управление заказом и росписью.
// ##############

export function ContractControls({ observation, players, showKeyHints, onOrder, onResignation }: ContractControlsProps): ReactElement | null {
    const { t } = useTranslation();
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
            <section className="contract-controls" aria-label={t("finalContract")}>
                <strong>{t("contractor")}: {bidder?.name}</strong>
                <span>{t("winningBid", { amount: bidding.currentBid })}</span>
                {isHuman && min !== null && max !== null && (<ContractAmount min={min} max={max} showKeyHints={showKeyHints} onOrder={onOrder}/>)}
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
        <section className="contract-controls" aria-label={t("declaredContract")}>
            <div className="contract-summary">
                <small>{t("contract")} · {bidder?.name}</small>
                <strong>{contract.amount}</strong>
            </div>
            {resignationPlayerId === observation.playerId && (
                <div className="contract-actions">
                    <button type="button" onClick={() => onResignation(false)}>{t("startPlaying")}</button>
                    <button type="button" onClick={() => onResignation(true)}>{t("resign")}</button>
                </div>
            )}
            {contract.resigned && (<span role="status">{t("contractResigned")}</span>)}
        </section>
    );
}
