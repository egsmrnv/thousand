import type { ReactElement } from "react";

import { GAME_PHASES, RANKS, MARRIAGE_ACE_POINTS, getMarriagePoints } from "thousand-game";
import { Icon } from "../PlayingCard.tsx";
import type { CardStyle } from "../PlayingCard.tsx";

import type { TableObservation } from "../game/types.ts";
import type { TablePlayer } from "../game/table-model.ts";

import { toVisualSuit } from "../game/card-adapter.ts";

import { useTranslation } from "../locale-context.ts";

// ##############
// Trick controls properties.
// Свойства управления розыгрышем.
// ##############

type TrickControlsProps = {
    readonly observation: TableObservation;
    readonly players: readonly TablePlayer[];

    readonly style: CardStyle;
};

// ##############
// Trick controls.
// Управление розыгрышем.
// ##############

export function TrickControls({ observation, players, style }: TrickControlsProps): ReactElement | null {
    const { language, t } = useTranslation();

    const { trump, lastTrick, lastMarriage, lastPlayPenalized } = observation;

    function getPlayerName(playerId: number): string {
        return players.find(player => player.playerId === playerId)?.name ?? t("player", { number: playerId + 1 });
    }

    if (lastPlayPenalized)
        return (<section className="trick-controls" role="alert"><strong>{t("illegalPlay")}</strong><span>{t("dangerPenalty")}</span></section>);

    if (observation.phase !== GAME_PHASES.PLAYING && lastTrick === null)
        return null;

    const suit = trump.suit === null ? null : toVisualSuit(trump.suit, language);

    const marriagePoints = lastMarriage === null ? null : lastMarriage.card.rank === RANKS.ACE ? MARRIAGE_ACE_POINTS : getMarriagePoints(lastMarriage.card.suit);

    return (
        <section className="trick-controls" aria-label={t("trickPlay")}>
            <div className="trump-summary">
                {suit === null ? (<span>{t("noTrump")}</span>) : (
                    <>
                        <strong className="trump-label">{t("trumpLabel")} <span className="trump-suit" data-red={suit.red === true}>{"icon" in suit.mark && (<Icon name={suit.mark.icon} style={style}/>)}{suit.name}</span></strong>
                        <small>{t("trumpOwner", { name: trump.playerId === null ? "" : getPlayerName(trump.playerId) })}</small>
                    </>
                )}
            </div>

            {lastMarriage !== null && (
                <div className="marriage-result" role="status">
                    <strong>{lastMarriage.card.rank === RANKS.ACE ? t("aceMarriage") : t("suitMarriage", { suit: toVisualSuit(lastMarriage.card.suit, language).name })}</strong>
                    <span>{getPlayerName(lastMarriage.playerId)} · +{marriagePoints}</span>
                </div>
            )}

            {lastTrick !== null && (
                <div className="trick-result" role="status">
                    <small>{t("trickCompleted")}</small>
                    <strong>{getPlayerName(lastTrick.winnerId)}</strong>
                    <span>{t("trickPoints", { points: lastTrick.points })}</span>
                </div>
            )}
        </section>
    );
}