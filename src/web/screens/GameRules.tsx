import { useLayoutEffect, useRef, useState } from "react";
import type { ComponentProps, ReactElement, ReactNode } from "react";

import { BARREL_SCORE, MARRIAGE_ACE_POINTS, MARRIAGE_POINTS, MIN_HAND_POINTS, MIN_HAND_POINTS_TWO_PLAYERS, POINTS, RANKS, SUITS, WIN_SCORE } from "thousand-game";

import { Icon } from "../PlayingCard.tsx";
import { CardBack } from "../components/CardComponents.tsx";
import { toVisualSuit } from "../game/card-adapter.ts";
import { DEFAULT_PLAYER_COUNT, TABLE_DISTRIBUTION } from "../game/types.ts";
import type { GameSetup } from "../game/types.ts";
import type { MessageKey } from "../i18n.ts";
import { useTranslation } from "../locale-context.ts";
import { usePreferences } from "../preferences/context.ts";
import { ExampleCard, RuleNote } from "./GuideExamples.tsx";
import { ModalDialog } from "../components/ModalDialog.tsx";
import { ScreenFrame } from "./ScreenFrame.tsx";
import { StrategyTips } from "./StrategyTips.tsx";
import "./guide.css";

// ##############
// Guide navigation.
// Навигация по руководству.
// ##############

const CHAPTERS = {
    players: "playerCount",
    goal: "guideGoal",
    deck: "guideDeck",
    cut: "guideCut",
    deal: "guideDeal",
    redeal: "guideRedeal",
    bidding: "phaseBidding",
    exchange: "guideExchange",
    contract: "guideOrder",
    resignation: "guideResign",
    tricks: "guideTricks",
    marriages: "guideMarriages",
    scoring: "guideScoring",
    extras: "guideExtras",
    barrel: "guideFinish",
    tips: "guideTips"
} as const satisfies Record<string, MessageKey>;

const CHAPTER_IDS = Object.keys(CHAPTERS);
const GUIDE_INLINE = /\[\[([a-z]+)\|([^\]]+)\]\]/g;

function renderGuideText(text: string, goToSection?: (id: string) => void): ReactNode[] {
    const parts: ReactNode[] = [];
    let start = 0;

    for (const match of text.matchAll(GUIDE_INLINE)) {
        const [token, kind, label] = match;
        const { index } = match;

        parts.push(text.slice(start, index));
        if (kind === "strong")
            parts.push(<strong key={index}>{label}</strong>);
        else if (kind === "gold")
            parts.push(<span key={index} className="guide-gold">{label}</span>);
        else if (goToSection !== undefined && Object.hasOwn(CHAPTERS, kind))
            parts.push(<a key={index} className="guide-inline-link" href={`#guide-${kind}`} onClick={event => { event.preventDefault(); goToSection(kind); }}>{label}</a>);
        else
            parts.push(label);

        start = index + token.length;
    }

    parts.push(text.slice(start));
    return parts;
}

function Chapter({ id, icon, children }: { readonly id: keyof typeof CHAPTERS; readonly icon?: ComponentProps<typeof Icon>["name"]; readonly children: ReactNode }): ReactElement {
    const { t } = useTranslation();
    const title = renderGuideText(t(CHAPTERS[id]));

    return (
        <section>
            <h2 id={`guide-${id}`} tabIndex={-1} className={icon ? "guide-heading-with-icon" : undefined}>
                {icon ? <><Icon name={icon}/><span>{title}</span></> : title}
            </h2>
            {children}
        </section>
    );
}

// ##############
// Static illustrations.
// Статические иллюстрации.
// ##############

type PlayerCount = GameSetup["playerCount"];

function Players({ count, onChange }: { readonly count: PlayerCount; readonly onChange: (count: PlayerCount) => void }): ReactElement {
    const { t } = useTranslation();
    const modes = { 4: "guideFour", 3: "guideThree", 2: "guideTwo" } as const;

    return (
        <>
            <div className="segments" role="radiogroup" aria-labelledby="guide-players">
                {([4, 3, 2] as const).map(size => (
                    <label key={size}>
                        <input type="radio" name="guide-players" checked={count === size} onChange={() => onChange(size)}/>
                        <span>{t(modes[size])}</span>
                    </label>
                ))}
            </div>
            <p className="guide-note">{t("guideMode")}</p>
            <figure aria-live="polite">
                <div className="guide-table" data-count={count} aria-hidden="true">
                    <span className="guide-dealer"><Icon name="gameDealer"/>{t("dealer")}</span>
                    {Array.from({ length: count - 1 }, (_, index) => <span key={index}>{t("player", { number: index + 1 })}</span>)}
                </div>
                <figcaption>{t(count === 4 ? "guideSeatsFour" : count === 3 ? "guideSeatsThree" : "guideSeatsTwo")}</figcaption>
            </figure>
        </>
    );
}

function Deal({ count }: { readonly count: PlayerCount }): ReactElement {
    const { t } = useTranslation();
    const { active, hand, talons, talonSize } = TABLE_DISTRIBUTION[count];

    return (
        <figure className="guide-deal" aria-label={t("tableDistribution")}>
            <div>
                <div className="guide-pile" aria-hidden="true">
                    {Array.from({ length: hand }, (_, index) => <CardBack key={index}/>)}
                </div>
                <span>{t("guideHands")} · {active} × {hand}</span>
            </div>
            {Array.from({ length: talons }, (_, index) => (
                <div key={index}>
                    <div className="guide-pile" aria-hidden="true">
                        {Array.from({ length: talonSize }, (_, card) => <CardBack key={card}/>)}
                    </div>
                    <span>{t("talon")} · {talonSize}</span>
                </div>
            ))}
        </figure>
    );
}

function Exchange({ count }: { readonly count: PlayerCount }): ReactElement {
    const { t } = useTranslation();
    const { hand, talonSize, active } = TABLE_DISTRIBUTION[count];

    return (
        <figure aria-label={t("guideFlow")}>
            <div className="guide-steps">
                <span><strong>{hand}</strong>{t("guideBefore")}</span>
                <span><strong>{hand + talonSize}</strong>{t("guideTaken")}</span>
                <span><strong>{hand + 1}</strong>{t("guideAfter")}</span>
            </div>
            <div className="guide-row guide-transfers">
                {[SUITS.SPADES, SUITS.DIAMONDS].slice(0, active - 1).map((suit, index) => (
                    <div key={suit}>
                        <ExampleCard rank={RANKS.NINE} suit={suit} inHand/>
                        <span aria-hidden="true">→</span>
                        {t("guideTo", { number: index + 1 })}
                    </div>
                ))}
            </div>
        </figure>
    );
}

function Marriages(): ReactElement {
    const { t, language } = useTranslation();

    return (
        <>
            <p>{t("guideMarriageText")}</p>
            <figure className="guide-row guide-pairs" aria-label={t("guidePairs")}>
                {Object.values(SUITS).map(suit => (
                    <div key={suit}>
                        <div className="guide-row">
                            <ExampleCard suit={suit} rank={RANKS.KING} inHand/>
                            <ExampleCard suit={suit} rank={RANKS.QUEEN} inHand/>
                        </div>
                        <span>{toVisualSuit(suit, language).name} <strong>+{MARRIAGE_POINTS[suit]}</strong></span>
                    </div>
                ))}
            </figure>
            <p>{t("guideNewTrump")}</p>
            <RuleNote rule="requireTrickBeforeMarriage"/>
            <figure>
                <div className="guide-row">
                    {Object.values(SUITS).map(suit => <ExampleCard key={suit} rank={RANKS.ACE} suit={suit} inHand/>)}
                </div>
                <figcaption>{t("guideAces", { bonus: MARRIAGE_ACE_POINTS })}</figcaption>
            </figure>
            <RuleNote rule="allowAceMarriage"/>
        </>
    );
}

// ##############
// Rules for the selected table size.
// Правила для выбранного состава стола.
// ##############

export function GameRules({ onBack, tableSize }: { readonly tableSize?: number; readonly onBack: () => void }): ReactElement {
    const { t } = useTranslation();
    const { preferences: { appearance, accessibility } } = usePreferences();
    const [count, setCount] = useState<PlayerCount>(tableSize === 2 || tableSize === 3 || tableSize === 4 ? tableSize : DEFAULT_PLAYER_COUNT);
    const [chapterIndex, setChapterIndex] = useState(0);
    const contentRef = useRef<HTMLDivElement>(null);
    const jumpScrollTop = useRef<number | null>(null);
    const { hand, dealer, active } = TABLE_DISTRIBUTION[count];
    const hearts = MARRIAGE_POINTS[SUITS.HEARTS];

    useLayoutEffect(() => {
        const content = contentRef.current;
        if (content === null)
            return;

        const headings = CHAPTER_IDS.map(id => content.querySelector(`#guide-${id}`));
        const syncChapter = (): void => {
            const { scrollTop, scrollHeight, clientHeight } = content;
            if (scrollTop === jumpScrollTop.current)
                return;

            jumpScrollTop.current = null;
            if (scrollTop <= 1)
            {
                setChapterIndex(0);
                return;
            }
            if (scrollTop >= scrollHeight - clientHeight - 1)
            {
                setChapterIndex(CHAPTER_IDS.length - 1);
                return;
            }

            const readingLine = content.getBoundingClientRect().top + 24;
            let currentChapter = 0;
            for (const [index, heading] of headings.entries())
            {
                if (heading !== null && heading.getBoundingClientRect().top > readingLine)
                    break;

                currentChapter = index;
            }

            setChapterIndex(currentChapter);
        };

        content.addEventListener("scroll", syncChapter, { passive: true });
        const observer = new ResizeObserver(syncChapter);
        observer.observe(content);
        if (content.firstElementChild !== null)
            observer.observe(content.firstElementChild);
        syncChapter();

        return () => {
            content.removeEventListener("scroll", syncChapter);
            observer.disconnect();
        };
    }, []);

    function goToSection(id: string): void {
        const content = contentRef.current;
        const target = content?.querySelector<HTMLElement>(`#guide-${id}`);
        if (content === null || !target)
            return;

        target.focus({ preventScroll: true });
        if (id === "contents")
            content.scrollTop = 0;
        else
            target.scrollIntoView({ block: "start" });
        // Keep the chosen chapter even if the scroll position is clamped at the end.
        // Сохраняем выбранную главу, даже если прокрутка упёрлась в конец.
        jumpScrollTop.current = content.scrollTop;
        setChapterIndex(Math.max(0, CHAPTER_IDS.indexOf(id)));
    }

    const chapterNavigation = (
        <nav className="guide-chapter-nav" aria-label={t("guideChapterNavigation")}>
            <button type="button" className="setup-button guide-previous-chapter" aria-label={t("guidePreviousChapter")} disabled={chapterIndex === 0} onClick={() => goToSection(CHAPTER_IDS[chapterIndex - 1])}><Icon name="chevron-down"/></button>
            <span className="guide-chapter-count" aria-live="polite">{chapterIndex + 1} / {CHAPTER_IDS.length}</span>
            <button type="button" className="setup-button" aria-label={t("guideNextChapter")} disabled={chapterIndex === CHAPTER_IDS.length - 1} onClick={() => goToSection(CHAPTER_IDS[chapterIndex + 1])}><Icon name="chevron-down"/></button>
        </nav>
    );

    const guide = (
        <article className="game-guide" data-theme={appearance.deck === "auto" ? appearance.theme : appearance.deck} data-card-decorations={accessibility.showCardDecorations} data-card-back-pattern={appearance.showCardBackPattern}>
            <nav aria-label={t("guideContents")}>
                <details>
                    <summary id="guide-contents">{t("guideContents")}</summary>
                    <div className="guide-index">
                        {Object.entries(CHAPTERS).map(([id, title]) => <button key={id} type="button" onClick={() => goToSection(id)}>{t(title).replace(GUIDE_INLINE, "$2")}</button>)}
                    </div>
                </details>
            </nav>
            <Chapter id="players">
                <Players count={count} onChange={setCount}/>
            </Chapter>
            <Chapter id="goal">
                <p>{renderGuideText(t("guideGoalText"), goToSection)}</p>
            </Chapter>
            <Chapter id="deck">
                <p>{t("guideRanks")}</p>
                <figure>
                    <div className="guide-row guide-ranks">
                        {Object.values(RANKS).map(rank => (
                            <div key={rank}>
                                <ExampleCard rank={rank} suit={SUITS.HEARTS}/>
                                <strong>{POINTS[rank]}</strong>
                            </div>
                        ))}
                    </div>
                    <figcaption>{t("guideRankCaption")}</figcaption>
                </figure>
            </Chapter>
            <Chapter id="cut" icon="gameDealer">
                <p>{t("guideCutText")}</p>
                <details>
                    <summary>{t("guideCutAgain")}</summary>
                    <p>{t("guideCutPenalty")}</p>
                </details>
            </Chapter>
            <Chapter id="deal">
                <p>{t("guideDealText")}</p>
                <Deal count={count}/>
                <p>{t(count === 2 ? "guideUnknown" : "guideKnown")}</p>
            </Chapter>
            <Chapter id="redeal">
                <p className="guide-note"><Icon name="settings"/>{t("guideSettings")}</p>
                <RuleNote rule="allowRedeal">{t("guideWeak", { min: count === 2 ? MIN_HAND_POINTS_TWO_PLAYERS : MIN_HAND_POINTS })}</RuleNote>
                <p>{t("guideWeakTalon")}</p>
                <RuleNote rule="enableBananas" labelSuffix=" 🍌">{renderGuideText(t("guideBananas"))}</RuleNote>
            </Chapter>
            <Chapter id="bidding" icon="gameBidLeader">
                <p>{t("guideBid")}</p>
                <p>{t("guideLimit", { bonus: hearts, limit: 120 + hearts })}</p>
                <RuleNote rule="allowBidBluff">{t("guideBluff")}</RuleNote>
            </Chapter>
            <Chapter id="exchange" icon="gameDealer">
                <p>{renderGuideText(t(count === 2 ? "guidePassTwo" : "guidePassThree"))}</p>
                <Exchange count={count}/>
                <RuleNote rule="alwaysRevealTalon">{t("guideReveal")}</RuleNote>
            </Chapter>
            <Chapter id="contract">
                <p>{t("guideOrderText")}</p>
            </Chapter>
            <Chapter id="resignation">
                <p>{t("guideResignText")}</p>
                <p className="guide-example">{t(count === 2 ? "guideResignTwo" : "guideResignMany")}</p>
                {dealer && <p>{t("guideResignDealer")}</p>}
            </Chapter>
            <Chapter id="tricks" icon="gameContractor">
                <p>{t("guideTrickText")}</p>
                <p>{t("guideTrickCount", { tricks: hand + 1, cards: active })}</p>
                <p>{t("guideTrump")}</p>
                <p>{t("guideFollow")}</p>
                <figure>
                    <div className="guide-row">
                        <ExampleCard rank={RANKS.KING} suit={SUITS.CLUBS}/>
                        <div className="guide-winner"><ExampleCard rank={RANKS.TEN} suit={SUITS.CLUBS}/></div>
                        {count !== 2 && <ExampleCard rank={RANKS.NINE} suit={SUITS.CLUBS}/>}
                    </div>
                    <figcaption>{t(count === 2 ? "guideTrickTwo" : "guideTrickThree", { points: POINTS[RANKS.KING] + POINTS[RANKS.TEN] })}</figcaption>
                </figure>
                {count === 2 && <p>{t("guideLastTalon")}</p>}
                <RuleNote rule="mustTrump"/>
                <RuleNote rule="mustBeat"/>
                <RuleNote rule="allowForeignTrumpLead">{t("guideForeign")}</RuleNote>
            </Chapter>
            <Chapter id="marriages" icon="gameMarriage">
                <Marriages/>
            </Chapter>
            <Chapter id="scoring">
                <p>{t("guideScoreText")}</p>
                <div className="guide-scores">
                    <p><span>{t("guideScoreExample", { points: 140 })}</span><strong>{t("contractDone")} · +110</strong></p>
                    <p><span>{t("guideScoreExample", { points: 109 })}</span><strong>{t("contractFailed")} · −110</strong></p>
                </div>
                <p>{t("guideOthers")}</p>
                <p>{t(dealer ? "guideDealerScore" : "guideDealerPlays")}</p>
            </Chapter>
            <Chapter id="extras">
                <RuleNote rule="enablePenalties">{t("guidePenalties")}</RuleNote>
                <RuleNote rule="enableBolts">{t("guideBolts")}</RuleNote>
                <RuleNote rule="enableScoreReset">{t("guideReset")}</RuleNote>
                <RuleNote rule="enableDangerZone">{t("guideDanger")}</RuleNote>
            </Chapter>
            <Chapter id="barrel">
                <div className="guide-steps">
                    <span><strong>0</strong>{t("guideStart")}</span>
                    <span><strong>{BARREL_SCORE}</strong>{t("guideBarrel")}</span>
                    <span><strong>{WIN_SCORE}</strong>{t("guideVictory")}</span>
                </div>
                <p>{renderGuideText(t("guideEnter"), goToSection)}</p>
                <p>{renderGuideText(t("guideWin"), goToSection)}</p>
                <p>{renderGuideText(t("guideAttempts"), goToSection)}</p>
                <p>{renderGuideText(t("guideFrozen"), goToSection)}</p>
                {dealer && <p>{t("guideDealerBarrel")}</p>}
                <details>
                    <summary>{t("guideDisplace")}</summary>
                    <p>{t("guideTie")}</p>
                </details>
            </Chapter>
            <Chapter id="tips">
                <StrategyTips count={count}/>
            </Chapter>
            <div className="guide-links">
                <button type="button" onClick={() => goToSection("contents")}>{t("guideTop")}</button>
                <a href="https://github.com/egsmrnv/thousand/blob/main/RULES.md" target="_blank" rel="noopener noreferrer">{t("fullRules")}</a>
            </div>
        </article>
    );

    if (tableSize !== undefined)
        return (
            <ModalDialog id="table-rules" title={t("gameRules")} className="rules-modal" open onDismiss={onBack} closeLabel={t("closeGameRules")} closeShortcut={accessibility.enableLetterShortcuts ? "Q" : undefined}>
                <div ref={contentRef} className="rules-reading scroll-panel" role="region" aria-label={t("gameRules")} tabIndex={0}>{guide}</div>
                {chapterNavigation}
            </ModalDialog>
        );

    return (<ScreenFrame title={t("gameRules")} onBack={onBack} contentRef={contentRef} footerNavigation={chapterNavigation}>{guide}</ScreenFrame>);
}
