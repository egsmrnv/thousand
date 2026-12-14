import type { ReactElement, ReactNode } from "react";

import { MARRIAGE_POINTS, RANKS, SUITS, getMaxBid } from "thousand-game";

import { Icon } from "../PlayingCard.tsx";
import { CardBack } from "../components/CardComponents.tsx";
import { TABLE_DISTRIBUTION } from "../game/types.ts";
import type { GameSetup } from "../game/types.ts";
import { useTranslation } from "../locale-context.ts";
import { ExampleCard, RuleNote } from "./GuideExamples.tsx";

const HEARTS_PAIR = [{ suit: SUITS.HEARTS, rank: RANKS.KING }, { suit: SUITS.HEARTS, rank: RANKS.QUEEN }] as const;

type TipProps = {
    readonly title: string;
    readonly caption: string;
    readonly illustration: ReactNode;
    readonly children?: ReactNode;
};

function Tip({ title, caption, illustration, children }: TipProps): ReactElement {
    return (
        <div className="guide-tip">
            <h3>{title}</h3>
            <figure className="guide-example">
                <div className="guide-row">{illustration}</div>
                <figcaption>{caption}</figcaption>
            </figure>
            {children}
        </div>
    );
}

function CardGroup({ label, children }: { readonly label: string; readonly children: ReactNode }): ReactElement {
    return <div className="guide-tip-group"><strong>{label}</strong><div className="guide-row">{children}</div></div>;
}

// ##############
// Tactical examples for the selected table size.
// Тактические примеры для выбранного состава стола.
// ##############

export function StrategyTips({ count }: { readonly count: GameSetup["playerCount"] }): ReactElement {
    const { t } = useTranslation();
    const { talonSize } = TABLE_DISTRIBUTION[count];
    const twoPlayers = count === 2;
    const bonus = MARRIAGE_POINTS[SUITS.HEARTS];

    return (
        <>
            <p>{t("guideTipsIntro")}</p>

            <Tip title={t("guideTipAce")} caption={t("guideTipAceCaption", { bonus })} illustration={(
                <>
                    <div className="guide-row">
                        <ExampleCard rank={RANKS.ACE} suit={SUITS.SPADES}/>
                        <span aria-hidden="true">→</span>
                        <strong>{t("guideTipTrickWon")}</strong>
                    </div>
                    <span aria-hidden="true">→</span>
                    <div className="guide-row">
                        {HEARTS_PAIR.map(card => <ExampleCard key={card.rank} {...card} inHand/>)}
                        <span aria-hidden="true">→</span>
                        <strong className="guide-tip-bonus"><Icon name="gameMarriage"/>+{bonus}</strong>
                    </div>
                </>
            )}>
                <p>{t("guideTipAceText")}</p>
                <RuleNote rule="requireTrickBeforeMarriage">{t("guideTipAceRule")}</RuleNote>
            </Tip>

            <Tip title={t("guideTipLow")} caption={t("guideTipLowCaption")} illustration={(
                <>
                    <CardGroup label={t("guideTipOnTable")}>
                        <ExampleCard rank={RANKS.JACK} suit={SUITS.CLUBS}/>
                        {!twoPlayers && <ExampleCard rank={RANKS.NINE} suit={SUITS.CLUBS}/>}
                    </CardGroup>
                    <CardGroup label={t("guideTipInHand")}>
                        <div className="guide-winner"><ExampleCard rank={RANKS.QUEEN} suit={SUITS.CLUBS} inHand/></div>
                        <ExampleCard rank={RANKS.KING} suit={SUITS.CLUBS} inHand/>
                        <ExampleCard rank={RANKS.ACE} suit={SUITS.CLUBS} inHand/>
                    </CardGroup>
                </>
            )}>
                <p>{t("guideTipLowText")}</p>
            </Tip>

            <Tip title={t("guideTipTrump")} caption={t("guideTipTrumpCaption")} illustration={(
                <>
                    <CardGroup label={t("guideTipOnTable")}>
                        <ExampleCard rank={RANKS.ACE} suit={SUITS.CLUBS}/>
                        {!twoPlayers && <ExampleCard rank={RANKS.KING} suit={SUITS.CLUBS}/>}
                    </CardGroup>
                    <CardGroup label={t("guideTipInHand")}>
                        <div className="guide-winner"><ExampleCard rank={RANKS.NINE} suit={SUITS.DIAMONDS} inHand/></div>
                        <ExampleCard rank={RANKS.ACE} suit={SUITS.DIAMONDS} inHand/>
                    </CardGroup>
                </>
            )}>
                <p>{t("guideTipTrumpText")}</p>
            </Tip>

            <Tip title={t("guideTipTen")} caption={t("guideTipTenCaption")} illustration={(
                <>
                    <ExampleCard rank={RANKS.KING} suit={SUITS.SPADES}/>
                    <span aria-hidden="true">→</span>
                    <div className="guide-winner"><ExampleCard rank={RANKS.TEN} suit={SUITS.SPADES}/></div>
                </>
            )}/>

            <Tip title={t("guideTipKeep")} caption={t(twoPlayers ? "guideTipKeepOne" : "guideTipKeepTwo")} illustration={(
                <>
                    <CardGroup label={t("guideTipKeepPair")}>
                        <div className="guide-row guide-winner">
                            <ExampleCard rank={RANKS.KING} suit={SUITS.DIAMONDS} inHand/>
                            <ExampleCard rank={RANKS.QUEEN} suit={SUITS.DIAMONDS} inHand/>
                        </div>
                    </CardGroup>
                    <CardGroup label={t("guideTipPassCards")}>
                        <ExampleCard rank={RANKS.NINE} suit={SUITS.CLUBS} inHand/>
                        {!twoPlayers && <ExampleCard rank={RANKS.JACK} suit={SUITS.SPADES} inHand/>}
                    </CardGroup>
                </>
            )}>
                <p>{t("guideTipKeepText")}</p>
            </Tip>

            <Tip title={t("guideTipBid")} caption={t("guideTipBidCaption", { base: getMaxBid([]), bonus, limit: getMaxBid(HEARTS_PAIR) })} illustration={(
                <>{HEARTS_PAIR.map(card => <ExampleCard key={card.rank} {...card} inHand/>)}</>
            )}>
                <p>{t("guideTipBidText")}</p>
            </Tip>

            <Tip title={t("guideTipTrack")} caption={t("guideTipTrackCaption")} illustration={(
                <>{Object.values(RANKS).map(rank => (
                    <div key={rank} className={rank === RANKS.KING ? "guide-winner" : rank < RANKS.KING ? "guide-tip-played" : undefined}>
                        <ExampleCard rank={rank} suit={SUITS.CLUBS}/>
                    </div>
                ))}</>
            )}>
                <p>{t("guideTipTrackText")}</p>
            </Tip>

            {twoPlayers && (
                <Tip title={t("guideTipLast")} caption={t("guideTipLastCaption")} illustration={(
                    <>
                        <ExampleCard rank={RANKS.JACK} suit={SUITS.CLUBS}/>
                        <div className="guide-winner"><ExampleCard rank={RANKS.KING} suit={SUITS.CLUBS}/></div>
                        <span aria-hidden="true">→</span>
                        <div className="guide-pile" aria-hidden="true">{Array.from({ length: talonSize }, (_, index) => <CardBack key={index}/>)}</div>
                    </>
                )}>
                    <p>{t("guideTipLastText")}</p>
                </Tip>
            )}
        </>
    );
}
