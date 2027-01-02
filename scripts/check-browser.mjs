import assert from "node:assert/strict";
import { mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { getCardId } from "thousand-game";
import { BOT_IDS, getBotProfile } from "../src/bots/index.ts";
import { WEB_VERSION } from "../src/web/version.ts";
import { checkPersonalBackgrounds, checkAccountBackgrounds } from "./check-personal-backgrounds.mjs";

const playwrightPath = process.env.THOUSAND_PLAYWRIGHT;
const { chromium } = await import(playwrightPath === undefined ? "playwright" : pathToFileURL(playwrightPath).href);

const browser = await chromium.launch();
const base = process.env.THOUSAND_BROWSER_URL ?? "http://localhost:5173/";
const studioUrl = process.env.THOUSAND_STUDIO_URL ?? "http://localhost:5174/";
const root = process.env.THOUSAND_BROWSER_ARTIFACTS ?? await mkdtemp(join(tmpdir(), "thousand-browser-"));
const mode = process.argv[2] ?? "smoke";

async function fit(page, stage, width) {
    const outside = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth);
    assert(!outside, `Horizontal overflow at ${width} in ${stage}`);
    const scroll = await page.evaluate(() => {
        const screen = document.querySelector("main.game-table");
        if (screen === null) return null;
        window.scrollTo(0, 1000);
        screen.scrollTop = 1000;
        return { page: window.scrollY, screen: screen.scrollTop, height: screen.scrollHeight, viewport: innerHeight };
    });
    if (scroll !== null) {
        assert.equal(scroll.page,0,`Page scrolled in ${stage}`);
        assert.equal(scroll.screen,0,`Screen scrolled in ${stage}`);
        assert(scroll.height <= scroll.viewport + 1,`Clipped screen content in ${stage}: ${JSON.stringify(scroll)}`);
    }
}

async function checkWindowScroll(panel, required = true) {
    const scroll = await panel.evaluate(el => {
        el.scrollTop = el.scrollHeight;
        const result = { available: el.scrollHeight > el.clientHeight, moved: el.scrollTop > 0, page: window.scrollY };
        el.scrollTop = 0;
        return result;
    });
    if (required || scroll.available) assert(scroll.moved);
    assert.equal(scroll.page,0);
}

async function checkPanelOpening(surface) {
    const { name, duration, reduced } = await surface.evaluate(async element => {
        const { animationName, animationDuration } = getComputedStyle(element);
        const reduced = document.documentElement.dataset.reducedMotion === "all" || matchMedia("(prefers-reduced-motion: reduce)").matches;
        await Promise.allSettled(element.getAnimations().map(animation => animation.finished));
        return { name: animationName, duration: animationDuration, reduced };
    });
    assert.equal(name,"panel-enter");
    assert.equal(duration,reduced ? "0s" : "0.22s");
}

async function checkFramePlacement(page, stage, shortContent = false) {
    await checkPanelOpening(page.locator(".screen-frame-panel"));
    const layout = await page.locator(".screen-frame").evaluate(frame => {
        const style = getComputedStyle(frame);
        const bounds = frame.getBoundingClientRect();
        const panel = frame.querySelector(".screen-frame-panel");
        const box = panel.getBoundingClientRect();
        const header = panel.querySelector(".screen-frame-header").getBoundingClientRect();
        const content = panel.querySelector(".screen-frame-content").getBoundingClientRect();
        const footer = panel.querySelector(".screen-frame-footer").getBoundingClientRect();
        const top = bounds.top + parseFloat(style.paddingTop);
        const bottom = bounds.bottom - parseFloat(style.paddingBottom);
        const left = bounds.left + parseFloat(style.paddingLeft);
        const right = bounds.right - parseFloat(style.paddingRight);

        return {
            fits: box.top >= top - 1 && box.bottom <= bottom + 1 && box.left >= left - 1 && box.right <= right + 1,
            centered: Math.abs(box.left + box.right - left - right) < 2 && Math.abs(box.top + box.bottom - top - bottom) < 2,
            sectionsFit: header.bottom <= content.top + 1 && content.height > 0 && content.bottom <= footer.top + 1 && footer.bottom <= box.bottom,
            scroll: [window.scrollY, frame.scrollTop, panel.scrollTop],
            unusedHeight: bottom - top - box.height
        };
    });

    assert(layout.fits && layout.centered && layout.sectionsFit, `${stage}: ${JSON.stringify(layout)}`);
    assert.deepEqual(layout.scroll, [0, 0, 0]);
    if (shortContent) assert(layout.unusedHeight > 1, `${stage} should fit its content`);
}

async function checkTableComposition(page, width, height, count) {
    const seats = page.locator(".player-seat");
    assert.equal(await seats.locator(".seat-info .seat-round").count(),count === 4 ? 3 : count);
    const dealer = seats.filter({ has: page.locator(".dealer-indicator") });
    assert.equal(await dealer.count(), 1);
    assert.equal(await dealer.getAttribute("data-active"), String(count !== 4));
    assert.match(await dealer.locator(".dealer-indicator").getAttribute("aria-label"), /^(Dealer|Сдающий)$/);
    await checkGameIcon(dealer.locator(".dealer-indicator .icon"), "gameDealer");
    assert.equal(await dealer.locator(".seat-info").evaluate(info => getComputedStyle(info).borderTopStyle), "dotted");
    assert.equal(await seats.locator('.seat-info:not(:has(.dealer-indicator))').evaluateAll(cards => cards.every(card => getComputedStyle(card).borderTopStyle === "solid")), true);
    assert.equal(await dealer.locator(".seat-round").count(), count === 4 ? 0 : 1);
    const scoreSizes = await page.locator(".player-seat[data-active=true]").first().evaluate(seat => [
        parseFloat(getComputedStyle(seat.querySelector(".seat-score")).fontSize),
        parseFloat(getComputedStyle(seat.querySelector(".seat-round")).fontSize)
    ]);
    assert(scoreSizes[0] > scoreSizes[1]);

    if (width >= 1000 && height >= 650) {
        const table = await page.locator(".table-layout").boundingBox();
        assert(table.width <= 1120);
        for (const seat of await seats.and(page.locator(".seat-left, .seat-right")).all()) {
            const box = await seat.boundingBox();
            assert(Math.abs(box.x + box.width / 2 - (table.x + table.width / 2)) <= 320);
        }
    }
}

async function checkHandTargets(page, width, height) {
    const geometry = await page.locator(".hand-slot").evaluateAll(slots => {
        const targets = slots.map(slot => slot.getBoundingClientRect());
        const cards = slots.map(slot => slot.querySelector(".playing-card").getBoundingClientRect());
        const joints = targets.slice(1).map((next, index) => next.left - targets[index].right);
        const hits = cards.slice(1).map((next, index) => {
            const card = cards[index];
            if (next.left - card.right <= 2)
                return true;

            const target = document.elementFromPoint((card.right + next.left) / 2, card.top + card.height / 2);
            return target?.closest(".hand-slot") === slots[index];
        });
        // Keyboard focus scales the last card when it is the only legal move.
        // Фокус увеличивает последнюю карту, когда доступен только этот ход.
        const cardWidth = parseFloat(getComputedStyle(slots.at(-1).querySelector(".playing-card")).width);
        return { joints, hits, cardWidth };
    });
    assert(geometry.joints.every(gap=>Math.abs(gap) < 0.1));
    assert(geometry.hits.every(Boolean));

    if (width >= 1000 && height >= 650)
        assert(Math.abs(geometry.cardWidth - Math.min(122,height * .184)) < 1);
}

async function checkCardFace(card, compact, style, showDecorations = true) {
    const rank = card.locator("text").first();
    assert.equal(await card.getAttribute("viewBox"),"0 0 112 156.8");
    assert.equal(await rank.getAttribute("font-size"),compact ? "69" : "39");
    assert.equal(await rank.evaluate(el=>getComputedStyle(el).fontWeight),compact ? "500" : "600");
    assert.match(await rank.evaluate(el=>getComputedStyle(el).fontFamily),/^Outfit/);
    checkSuitIcon(await card.locator("use").first().getAttribute("href"),style);
    assert.equal(await card.locator(".card-decoration:visible").count(),!compact && showDecorations ? 2 : 0);
    const indexOpacity = await card.locator(".card-index").evaluateAll(indices => indices.map(index => getComputedStyle(index).opacity));
    assert.deepEqual(indexOpacity, compact ? [] : ["1", showDecorations ? "1" : "0.2"]);
    assert.equal(await card.locator("text:visible").count(),compact ? 1 : 2);
    assert.equal(await card.locator("use:visible").count(),compact ? 1 : showDecorations ? 4 : 2);
}

async function checkMarriageHighlights(hand) {
    const cards = await hand.evaluateAll(slots => slots.map(slot => ({
        label: slot.getAttribute("aria-label"),
        marked: slot.hasAttribute("data-marriage"),
        assigned: slot.hasAttribute("data-assigned"),
        talon: slot.hasAttribute("data-talon"),
        badge: slot.querySelector(".hand-marriage") !== null,
        glowing: getComputedStyle(slot.querySelector(".playing-card")).backgroundImage !== "none"
    })));
    const labels = new Set(cards.filter(card=>!card.assigned).map(card=>card.label));
    for (const card of cards) {
        const [rank, suit] = card.label.split(" · ");
        const paired = !card.assigned && ((rank === "K" && labels.has(`Q · ${suit}`)) || (rank === "Q" && labels.has(`K · ${suit}`)));
        assert.equal(card.marked,paired,card.label);
        assert.equal(card.badge,paired,card.label);
        assert.equal(card.glowing,paired || (card.talon && !card.assigned),card.label);
    }
    const hasMarriage = cards.some(card=>card.marked);
    if (hasMarriage)
        await checkGameIcon(hand.locator(".hand-marriage .icon").first(), "gameMarriage");
    return hasMarriage;
}

function checkSuitIcon(href, style) {
    const match = href.match(/\/assets\/suits\.svg#(outline|filled)-(spade|heart|diamonds|clubs)$/);
    assert(match,href);
    const [, rendered, suit] = match;
    const expected = style === "mixed" ? (suit === "spade" || suit === "heart" ? "filled" : "outline") : style;
    assert.equal(rendered,expected);
}

async function checkGameIcon(icon, name) {
    const href = await icon.locator("use").getAttribute("href");
    const { pathname, hash } = new URL(href, icon.page().url());
    assert.match(pathname, /\/assets\/game-icons(?:-[\w-]+)?\.svg$/);
    assert.equal(hash, `#${name}`);
    assert.equal(await icon.getAttribute("viewBox"), "0 0 24 24");
    assert.equal(await icon.getAttribute("preserveAspectRatio"), "xMidYMid meet");
}

const cardLayoutLabels = {
    full: ["Только обычные", "Full cards only"],
    "compact-table": ["Стол — мини, рука — обычные", "Mini on table, full in hand"],
    compact: ["Только мини", "Mini cards only"]
};

async function press(loc, key = "Enter") {
    await loc.focus();
    await loc.press(key);
}

async function option(page, name) {
    await press(page.getByRole("radio", {name, exact:true}), "Space");
}

async function selectCategory(page, name) {
    await press(page.locator(".preferences-categories").getByRole("button", {name, exact:true}));
}

async function confirmKeyboardExit(page, accept) {
    let confirmed = false;
    page.once("dialog", async dialog => {
        confirmed = dialog.type() === "confirm";
        await (accept ? dialog.accept() : dialog.dismiss());
    });
    await page.keyboard.press("q");
    assert(confirmed);
}

async function checkAudioReturn() {
    const page = await browser.newPage();
    try {
        await page.addInitScript(() => {
            window.AudioContext = class extends AudioContext {
                constructor(...args) {
                    super(...args);
                    window.audio = this;
                }
            };
        });
        await page.goto(base);
        await page.locator(".start-menu-button").waitFor();
        await page.keyboard.press("Tab");
        await page.waitForFunction(() => window.audio.currentTime > 0);

        // Switching applications can restore focus without changing page visibility.
        // При смене приложения фокус может вернуться без изменения видимости страницы.
        await page.evaluate(async () => {
            window.originalAudio = window.audio;
            await window.audio.suspend();
            window.dispatchEvent(new Event("focus"));
        });
        await page.waitForFunction(() => window.audio.state === "running");
        assert(await page.evaluate(() => window.audio === window.originalAudio));

        await page.evaluate(async () => {
            await window.audio.suspend();
            window.audio.resume = () => new Promise(() => {});
            window.dispatchEvent(new Event("focus"));
        });
        await page.waitForFunction(() => window.audio !== window.originalAudio && window.audio.currentTime > 0);
        assert.equal(await page.evaluate(() => window.originalAudio.state), "closed");
    } finally {
        await page.close();
    }
}

async function checkPreferences() {
    const page = await browser.newPage({viewport:{width:320,height:680}, reducedMotion:"no-preference"});
    const errors = [];
    page.on("pageerror", error=>errors.push(error.message));
    try {
        const ticks = ["hover-base", "hover-card", "hover"].map(name => page.waitForResponse(response => response.url().endsWith(`/audio/${name}.wav`) && response.ok()));
        await Promise.all([page.goto(base), ...ticks]);
        await page.getByRole("button",{name:"New game",exact:true}).waitFor();
        assert.equal(await page.locator("html").getAttribute("lang"),"en");
        await page.locator(".menu-language select").selectOption("ru");
        const settings = page.getByRole("button",{name:"Настройки",exact:true});
        const start = page.getByRole("button",{name:"Новая партия",exact:true});
        const panel = page.locator("#user-preferences[open]");
        await settings.waitFor();
        await press(start,"ArrowUp");
        assert.equal(await page.locator(".menu-about:focus").count(),1);
        await page.keyboard.press("ArrowDown");
        assert.equal(await page.locator(".start-menu-button:focus").count(),1);
        await page.keyboard.press("ArrowUp");
        await page.keyboard.press("Enter");
        assert(await page.getByRole("heading",{name:"О проекте",exact:true}).isVisible());
        await page.keyboard.press("q");
        await start.waitFor();
        await page.keyboard.press("s");
        await panel.waitFor();
        const backPattern = panel.getByRole("checkbox",{name:"Паттерн на рубашке"});
        assert(await backPattern.isChecked());
        const emblemBack = page.locator(".menu-emblem > .card-back");
        assert.equal(await emblemBack.count(),1);
        assert.notEqual(await emblemBack.evaluate(el=>getComputedStyle(el,"::before").content),"none");
        await press(backPattern,"Space");
        assert.equal(await emblemBack.evaluate(el=>getComputedStyle(el,"::before").content),"none");
        const emblem = page.locator(".menu-emblem .playing-card").first();
        for (const [name, style] of [["Только обводка","outline"],["Только заливка","filled"],["Смешанный","mixed"]]) {
            await option(page,name);
            await checkCardFace(emblem,false,style);
        }
        await option(page,"Синий");
        const deckAuto = panel.getByRole("radio", { name: "Как у стола" });
        await deckAuto.locator("..").hover();
        assert.equal(await deckAuto.evaluate(input => getComputedStyle(input).getPropertyValue("--hover-sound").trim()), "standard");
        assert.equal(await deckAuto.evaluate(input => getComputedStyle(input.nextElementSibling).outlineStyle), "solid");
        const audioTab = panel.getByRole("button", { name: "Звук", exact: true });
        const background = () => audioTab.evaluate(button => getComputedStyle(button).backgroundColor);
        const resting = await background();
        await audioTab.hover();
        assert.equal(await audioTab.evaluate(button => getComputedStyle(button).getPropertyValue("--hover-sound").trim()), "standard");
        assert.equal(await audioTab.evaluate(button => getComputedStyle(button).outlineStyle), "solid");
        assert.equal(await background(), resting);
        await page.mouse.down();
        assert.notEqual(await background(), resting);
        await page.mouse.up();
        assert.equal(await audioTab.getAttribute("aria-pressed"), "true");
        await selectCategory(page,"Звук");
        const defaultVolume = panel.getByRole("radio", { name: "60%", exact: true });
        assert(await defaultVolume.isChecked());
        const interfaceSounds = panel.getByRole("checkbox", { name: "Звуки интерфейса" });
        const cardSounds = panel.getByRole("checkbox", { name: "Звуки карт" });
        const eventSounds = panel.getByRole("checkbox", { name: "Марьяжи и итоги" });
        const previews = panel.locator("[data-audio-preview]");
        assert.equal(await previews.count(), 13);
        const levels = panel.getByRole("slider");
        assert.deepEqual(await levels.evaluateAll(inputs => inputs.map(input => input.valueAsNumber)), [40, 40, 40]);
        const interfacePreviews = panel.locator(".sound-group").filter({ has: page.getByRole("checkbox", { name: "Звуки интерфейса" }) }).locator("[data-audio-preview]");
        assert.deepEqual(await interfacePreviews.evaluateAll(buttons => buttons.map(button => button.dataset.audioPreview)), ["hover-base", "hover-card", "hover"]);
        assert(await interfacePreviews.evaluateAll(buttons => buttons.every(button => !button.disabled)));
        const previewCut = panel.getByRole("button", { name: "Прослушать «Снятие колоды»" });
        assert(await previewCut.isEnabled());
        const cutSample = page.waitForResponse(response => response.url().endsWith("/audio/cut.wav") && response.ok());
        await press(previewCut);
        await cutSample;
        await panel.locator("[data-audio-preview][data-playing]").waitFor({ state: "detached" });
        assert.equal(await panel.getByRole("alert").count(), 0);
        const cardLevel = panel.getByRole("slider", { name: "Звуки карт" });
        await press(cardLevel,"ArrowLeft");
        assert.equal(await cardLevel.inputValue(), "39");
        assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem("thousand.preferences")).preferences.audio.cardVolume), 39);
        await press(cardLevel,"Home");
        assert(await panel.locator('[data-audio-preview="play"]').isDisabled());
        assert(await panel.locator('[data-audio-preview="marriage"]').isEnabled());
        await press(cardLevel,"End");
        const previewPlay = panel.getByRole("button", { name: "Прослушать «Ход картой»" });
        await page.route("**/audio/play.wav", route => route.fulfill({ status: 503 }), { times: 1 });
        await press(previewPlay);
        await panel.getByRole("alert").filter({ hasText: "Не удалось загрузить" }).waitFor();
        const retried = page.waitForResponse(response => response.url().endsWith("/audio/play.wav") && response.ok());
        await press(previewPlay);
        await retried;
        await panel.locator("[data-audio-preview][data-playing]").waitFor({ state: "detached" });
        assert.equal(await panel.getByRole("alert").count(), 0);
        await press(interfaceSounds,"Space");
        assert(await interfacePreviews.evaluateAll(buttons => buttons.every(button => button.disabled)));
        assert(await panel.locator('[data-audio-preview="play"]').isEnabled());
        assert(!await interfaceSounds.isChecked() && await cardSounds.isChecked());
        await press(cardSounds,"Space");
        assert(!await cardSounds.isChecked() && await eventSounds.isChecked());
        assert(await previewCut.isDisabled());
        await option(page,"Выкл.");
        assert.equal(await previews.evaluateAll(buttons => buttons.every(button => button.disabled)), true);
        assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem("thousand.preferences")).preferences.audio.volume), 0);
        await press(panel.getByRole("button", { name: "Сбросить раздел" }));
        assert(await defaultVolume.isChecked());
        assert(await interfaceSounds.isChecked() && await cardSounds.isChecked() && await eventSounds.isChecked());
        assert.deepEqual(await levels.evaluateAll(inputs => inputs.map(input => input.valueAsNumber)), [40, 40, 40]);
        await selectCategory(page,"Игра");
        const hint = panel.getByRole("checkbox",{name:"Показывать открытую карту прикупа на торгах"});
        assert(await hint.isChecked());
        await press(hint,"Space");
        assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem("thousand.preferences")).preferences.gameplay.showKnownTalon),false);
        await press(hint,"Space");
        assert(await hint.isChecked());
        const marriageHighlights = panel.getByRole("checkbox",{name:"Подсвечивать марьяжи"});
        assert(await marriageHighlights.isChecked());
        await press(marriageHighlights,"Space");
        await option(page,"2");
        await press(panel.getByText("Правила новых партий",{exact:true}));
        await press(panel.locator(".rule-option[data-warning=true] input"),"Space");
        await selectCategory(page,"Доступность");
        const decorations = panel.getByRole("checkbox",{name:"Декоративные элементы"});
        assert(await decorations.isChecked());
        await press(decorations,"Space");
        await checkCardFace(emblem,false,"mixed",false);
        await option(page,"Только мини");
        await fit(page,"card layout preferences",320);
        await page.screenshot({path:`${root}/card-layout-settings.png`});
        const motion = panel.getByRole("group",{name:"Уменьшение движения"});
        const uiDuration = () => start.evaluate(el=>parseFloat(getComputedStyle(el).transitionDuration));
        assert(await motion.getByRole("radio",{name:"Выкл.",exact:true}).isChecked());
        await option(page,"Только игровые анимации");
        assert.equal(await page.locator("html").getAttribute("data-reduced-motion"),"game");
        assert(await uiDuration() > 0);
        await page.waitForFunction(() => JSON.parse(localStorage.getItem("thousand.preferences"))?.preferences?.accessibility?.reducedMotion === "game");
        await page.emulateMedia({reducedMotion:"reduce"});
        await page.locator('html[data-reduced-motion="all"]').waitFor({state:"attached"});
        assert.equal(await uiDuration(),0);
        assert(await motion.getByRole("radio",{name:"Только игровые анимации",exact:true}).isChecked());
        assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem("thousand.preferences")).preferences.accessibility.reducedMotion),"game");
        await page.emulateMedia({reducedMotion:"no-preference"});
        await page.locator('html[data-reduced-motion="game"]').waitFor({state:"attached"});
        assert(await uiDuration() > 0);
        await option(page,"Все анимации");
        await press(panel.getByRole("checkbox",{name:"Буквенные горячие клавиши"}),"Space");
        await page.keyboard.press("Escape");
        await start.focus();
        await page.keyboard.press("s");
        assert.equal(await panel.count(),0);
        assert.equal(await settings.locator("kbd").count(),0);
        assert.equal(await start.evaluate(el=>getComputedStyle(el).transitionDuration),"0s");
        await page.reload();
        await settings.waitFor();
        assert.equal(await page.locator(".main-menu").getAttribute("data-felt"),"blue");
        assert.equal(await settings.locator("kbd").count(),0);
        await settings.click();
        await selectCategory(page,"Оформление");
        assert.equal(await backPattern.isChecked(),false);
        await press(backPattern,"Space");
        await selectCategory(page,"Игра");
        assert.equal(await marriageHighlights.isChecked(),false);
        await press(marriageHighlights,"Space");
        await selectCategory(page,"Доступность");
        assert(await motion.getByRole("radio",{name:"Все анимации",exact:true}).isChecked());
        assert.equal(await decorations.isChecked(),false);
        assert(await panel.getByRole("radio",{name:"Только мини",exact:true}).isChecked());
        await panel.getByRole("button",{name:"Сбросить раздел",exact:true}).click();
        assert(await decorations.isChecked());
        assert(await panel.getByRole("radio",{name:"Только обычные",exact:true}).isChecked());
        assert.equal(await page.locator("html[data-reduced-motion]").count(),0);
        assert(await motion.getByRole("radio",{name:"Выкл.",exact:true}).isChecked());
        await page.keyboard.press("Escape");
        await press(start);
        assert(await page.getByRole("radio",{name:"2",exact:true}).isChecked());
        const danger = page.locator(".rule-option[data-warning=true] input");
        assert(await danger.isChecked());
        await option(page,"3");
        await page.keyboard.press("r");
        assert.equal(await danger.isChecked(),false);
        await page.keyboard.press("q");
        await press(start);
        assert(await page.getByRole("radio",{name:"2",exact:true}).isChecked());
        assert(await danger.isChecked());
        await page.keyboard.press("q");
        await page.keyboard.press("s");
        await selectCategory(page,"Клавиатура");
        const bounds = await panel.boundingBox();
        assert(bounds.x >= 0 && bounds.x + bounds.width <= 320 && bounds.y + bounds.height <= 680);
        await page.screenshot({path:`${root}/preferences-mobile.png`});
        await panel.getByRole("button",{name:"Сбросить все настройки",exact:true}).click();
        await page.keyboard.press("Escape");
        assert.equal(await page.locator(".main-menu").getAttribute("data-felt"),"green");
        await page.getByRole("button",{name:"New game",exact:true}).waitFor();
        assert.equal(await page.locator("html").getAttribute("lang"),"en");
        await press(page.getByRole("button",{name:"New game",exact:true}));
        assert(await page.getByRole("radio",{name:"4",exact:true}).isChecked());
        assert.equal(await danger.isChecked(),false);
        await page.emulateMedia({reducedMotion:"reduce"});
        assert.equal(await page.locator("main").evaluate(el=>parseFloat(getComputedStyle(el).getPropertyValue("--motion-duration"))),0);
        assert.deepEqual(errors,[]);
    } finally {
        await page.close();
    }

    const blocked = await browser.newPage();
    try {
        await blocked.addInitScript(() => {
            Object.defineProperty(window,"localStorage",{get() { throw new DOMException("Storage denied","SecurityError"); }});
        });
        await blocked.goto(base);
        await blocked.getByRole("button",{name:"New game",exact:true}).waitFor();
        assert.equal(await blocked.locator("html").getAttribute("lang"),"en");
        await blocked.getByRole("button",{name:"Settings",exact:true}).click();
        await selectCategory(blocked,"General");
        await option(blocked,"Русский (Russian)");
        await blocked.getByRole("button",{name:"Новая партия",exact:true}).waitFor();
        assert.equal(await blocked.locator("html").getAttribute("lang"),"ru");
        await blocked.reload();
        await blocked.getByRole("button",{name:"New game",exact:true}).waitFor();
        assert.equal(await blocked.locator("html").getAttribute("lang"),"en");
    } finally {
        await blocked.close();
    }
    console.log("Preferences, keyboard guide and storage fallback OK");
}

async function checkDocumentMetadata(page, language) {
    const ru = language === "ru";
    const title = ru ? "Thousand — Карточная игра «Тысяча»" : "Thousand — Classic Card Game";
    const description = ru
        ? "Играйте в Тысячу онлайн с компьютерными соперниками. Настраивайте правила, изучайте стратегии и играйте в классическую карточную игру прямо в браузере."
        : "Play Thousand against computer opponents, customize game rules, explore strategies and enjoy the classic card game in your browser.";
    const imageAlt = ru ? "Фирменный знак Thousand" : "Thousand brand mark";
    const metadata = {
        "meta[name='description']": description,
        "meta[property='og:title']": title,
        "meta[property='og:description']": description,
        "meta[property='og:image:alt']": imageAlt,
        "meta[property='og:locale']": ru ? "ru_RU" : "en_US",
        "meta[property='og:locale:alternate']": ru ? "en_US" : "ru_RU",
        "meta[name='twitter:title']": title,
        "meta[name='twitter:description']": description,
        "meta[name='twitter:image:alt']": imageAlt
    };

    await page.locator(`html[lang="${language}"]`).waitFor({ state: "attached" });
    assert.equal(await page.title(), title);
    for (const [selector, content] of Object.entries(metadata))
        assert.equal(await page.locator(selector).getAttribute("content"), content, selector);
}

async function checkStaticMetadata() {
    const page = await browser.newPage({ javaScriptEnabled: false });
    try {
        await page.goto(base);
        await checkDocumentMetadata(page, "en");
        assert.equal(await page.locator("meta[name='author']").getAttribute("content"), "Egor Smirnov (egsmrnv)");
        assert.equal(await page.locator("meta[name='theme-color']").getAttribute("content"), "#CA1C39");
        assert.equal(await page.locator("meta[property='og:type']").getAttribute("content"), "website");
        assert.equal(await page.locator("meta[property='og:site_name']").getAttribute("content"), "Thousand");
        assert.equal(await page.locator("meta[name='twitter:card']").getAttribute("content"), "summary");

        const image = await page.locator("meta[property='og:image']").getAttribute("content");
        const imageUrl = new URL(image, page.url()).href;
        const favicon = page.locator('link[rel="icon"]');
        assert.equal(await favicon.getAttribute("type"), "image/svg+xml");
        const iconUrl = new URL(await favicon.getAttribute("href"), page.url()).href;
        assert(iconUrl.endsWith("/assets/thousand-brandmark.svg"));
        assert.match((await page.request.get(iconUrl)).headers()["content-type"], /^image\/svg\+xml/);
        assert(imageUrl.endsWith("/assets/thousand-brandmark.png"));
        assert.equal(new URL(await page.locator('link[rel="apple-touch-icon"]').getAttribute("href"), page.url()).href, imageUrl);
        const twitterImage = await page.locator("meta[name='twitter:image']").getAttribute("content");
        assert.equal(new URL(twitterImage, page.url()).href, imageUrl);
        const response = await page.request.get(imageUrl);
        assert(response.ok());
        assert.match(response.headers()["content-type"], /^image\/png/);
        const png = await response.body();
        assert.equal(png.subarray(0, 8).toString("hex"), "89504e470d0a1a0a");
        assert.equal(await page.locator("meta[property='og:image:width']").getAttribute("content"), String(png.readUInt32BE(16)));
        assert.equal(await page.locator("meta[property='og:image:height']").getAttribute("content"), String(png.readUInt32BE(20)));
    } finally {
        await page.close();
    }
}

async function checkGameGuide() {
    const page = await browser.newPage({ viewport: { width: 320, height: 680 }, hasTouch: true });
    const guide = page.locator(".game-guide");
    const panel = page.locator(".screen-frame-panel");
    const content = panel.locator(".screen-frame-content");
    const footer = panel.locator(".screen-frame-footer");
    const back = footer.locator('button[aria-keyshortcuts="Q"]');
    const chapterCount = footer.locator(".guide-chapter-count");
    const goal = guide.locator("section:has(> #guide-goal)");
    const barrel = guide.locator("section:has(> #guide-barrel)");
    const tips = guide.locator("section:has(> #guide-tips)");
    const tip = tips.locator(".guide-tip");
    const frameEdges = () => panel.evaluate(frame => {
        const header = frame.querySelector(".screen-frame-header").getBoundingClientRect();
        const footer = frame.querySelector(".screen-frame-footer").getBoundingClientRect();
        return { top: header.top, headerHeight: header.height, bottom: footer.bottom };
    });
    const waitForTitleSize = size => page.waitForFunction(expected => {
        const heading = document.querySelector(".screen-frame-header h1");
        const scale = Number(getComputedStyle(document.documentElement).getPropertyValue("--text-scale"));
        return heading?.parentElement.dataset.compact === String(expected === 20) && Math.abs(parseFloat(getComputedStyle(heading).fontSize) - expected * scale) < .1;
    }, size);

    try {
        await page.goto(base);
        for (const language of ["en", "ru"]) {
            const ru = language === "ru";
            const previous = footer.getByRole("button", { name: ru ? "Предыдущая глава" : "Previous chapter" });
            const next = footer.getByRole("button", { name: ru ? "Следующая глава" : "Next chapter" });
            await page.locator(".menu-language select").selectOption(language);
            await checkDocumentMetadata(page, language);
            await press(page.getByRole("button", { name: ru ? "Правила игры" : "Game rules", exact: true }));
            await guide.waitFor();
            assert.equal(await guide.locator("h2").count(), 16);
            assert.equal(await guide.locator(".guide-rule").count(), 14);
            assert.equal(await tip.count(), 7);
            assert.equal(await guide.locator(":scope > section:last-of-type > h2").getAttribute("id"), "guide-tips");
            assert(await guide.getByRole("radio", { name: ru ? "4 игрока" : "4 players" }).isChecked());
            assert.equal(await guide.locator(".guide-table > span").count(), 4);
            assert.deepEqual(await guide.locator(".guide-table > span").evaluateAll(items => items.map(item => getComputedStyle(item).borderStyle)), ["dotted", "solid", "solid", "solid"]);
            await checkGameIcon(guide.locator(".guide-dealer .icon"), "gameDealer");
            await checkGameIcon(guide.locator("#guide-bidding .icon"), "gameBidLeader");
            await checkWindowScroll(content);
            await checkFramePlacement(page, "rules");
            await waitForTitleSize(28);
            assert.equal(await chapterCount.textContent(), "1 / 16");
            assert(await previous.isDisabled());
            await next.tap();
            assert(await guide.locator("#guide-goal:focus").isVisible());
            assert.equal(await chapterCount.textContent(), "2 / 16");
            await press(previous);
            assert(await guide.locator("#guide-players:focus").isVisible());
            assert(await previous.isDisabled());

            await content.evaluate(area => { area.scrollTop = 0; });
            await waitForTitleSize(28);
            const expanded = await frameEdges();
            await content.evaluate(area => { area.scrollTop = 96; });
            await waitForTitleSize(20);
            assert.equal(await panel.evaluate(element => element.getAnimations().some(animation => animation.animationName === "panel-enter")),false);
            const compact = await frameEdges();
            assert(compact.headerHeight < expanded.headerHeight);
            assert(Math.abs(compact.top - expanded.top) < 1 && Math.abs(compact.bottom - expanded.bottom) < 1);
            assert(await back.isVisible());
            assert.deepEqual(await panel.evaluate(frame => [frame.scrollTop, window.scrollY]), [0, 0]);

            await content.evaluate(area => {
                const heading = area.querySelector("#guide-deal");
                area.scrollTop += heading.getBoundingClientRect().top - area.getBoundingClientRect().top - 16;
            });
            await chapterCount.filter({ hasText: /^5 \/ 16$/ }).waitFor();
            await content.evaluate(area => { area.scrollTop = area.scrollHeight; });
            await chapterCount.filter({ hasText: /^16 \/ 16$/ }).waitFor();
            assert(await next.isDisabled());
            await press(previous);
            assert(await guide.locator("#guide-barrel:focus").isVisible());
            assert.equal(await chapterCount.textContent(), "15 / 16");
            await content.evaluate(area => { area.scrollTop = 0; });
            await waitForTitleSize(28);
            assert.equal(await goal.locator("strong").textContent(), ru ? "880 очков" : "880 points");
            const goalLink = goal.getByRole("link", { name: ru ? "бочку" : "barrel", exact: true });
            assert.equal(await goalLink.getAttribute("href"), "#guide-barrel");
            await press(goalLink);
            assert(await guide.locator("#guide-barrel:focus").isVisible());
            assert.equal(await chapterCount.textContent(), "15 / 16");
            const exchange = guide.locator("section:has(> #guide-exchange)");
            await checkGameIcon(exchange.locator("#guide-exchange .icon"), "gameDealer");
            assert.equal(await exchange.locator("#guide-exchange .guide-gold").textContent(), ru ? "Прикуп" : "talon");
            assert.equal(await exchange.locator(":scope > p .guide-gold").textContent(), ru ? "прикуп" : "talon");
            const bananas = guide.locator(".guide-rule").filter({ hasText: ru ? "Бананы 🍌" : "Bananas 🍌" });
            assert.equal(await bananas.locator("p strong").textContent(), ru ? "3 банана" : "3 bananas");

            await guide.getByText(ru ? "3 игрока" : "3 players", { exact: true }).tap();
            assert.equal(await guide.locator(".guide-table > span").count(), 3);
            assert.equal(await guide.locator(".guide-pile").count(), 2);
            assert.equal(await tip.count(), 7);
            assert.equal(await tip.nth(1).locator(".playing-card").count(), 5);
            assert.equal(await tip.nth(4).locator(".playing-card").count(), 4);
            assert.equal(await tip.nth(6).locator(".playing-card").count(), 6);
            assert.equal(await tip.nth(6).locator(".guide-tip-played .playing-card").count(), 2);
            await press(guide.getByRole("radio", { name: ru ? "3 игрока" : "3 players" }), "ArrowRight");
            assert.equal(await guide.locator(".guide-table > span").count(), 2);
            assert.equal(await guide.locator(".guide-deal .guide-pile").count(), 3);
            assert.equal(await guide.locator(".guide-transfers .playing-card").count(), 1);
            assert.equal(await exchange.locator(":scope > p .guide-gold").textContent(), ru ? "прикупов" : "talon");
            assert.equal(await tip.count(), 8);
            assert.equal(await tip.nth(1).locator(".playing-card").count(), 4);
            assert.equal(await tip.nth(4).locator(".playing-card").count(), 3);
            assert.equal(await tip.last().locator(".guide-pile .card-back").count(), 2);
            assert.match(await tip.nth(5).locator("figcaption").textContent(), /120 \+ 100 = 220/);
            assert.equal(await tips.locator("h3").count(), await tips.locator("figure figcaption").count());
            await checkGameIcon(tip.first().locator(".guide-tip-bonus .icon"), "gameMarriage");
            await press(guide.locator("#guide-contents"));
            await press(guide.getByRole("button", { name: ru ? "Бочка и победа" : "The barrel and victory" }));
            assert(await guide.locator("#guide-barrel:focus").isVisible());
            const chapters = ["deal", "bidding", "contract", "resignation", "tricks", "marriages", "exchange"];
            assert.deepEqual(await barrel.getByRole("link").evaluateAll(links => links.map(link => link.getAttribute("href"))), chapters.map(chapter => `#guide-${chapter}`));
            const url = page.url();
            for (const chapter of chapters) {
                const link = barrel.locator(`a[href="#guide-${chapter}"]`);
                assert(await link.evaluate(element => {
                    const style = getComputedStyle(element);
                    return style.display === "inline" && style.paddingBlockStart === "0px" && style.paddingBlockEnd === "0px" && style.textDecorationLine === "underline" && style.fontWeight === "700";
                }));
                await press(link);
                const destination = guide.locator(`#guide-${chapter}:focus`);
                assert(await destination.isVisible());
                assert(await destination.evaluate(heading => {
                    const viewport = heading.closest(".screen-frame-content").getBoundingClientRect();
                    const bounds = heading.getBoundingClientRect();
                    return bounds.top >= viewport.top && bounds.bottom <= viewport.bottom;
                }));
            }
            assert.equal(page.url(), url);
            await press(guide.locator(".guide-links button"));
            assert(await guide.locator("#guide-contents:focus").isVisible());
            await waitForTitleSize(28);
            assert.equal(await chapterCount.textContent(), "1 / 16");
            assert.equal(await guide.locator(".guide-links a").getAttribute("href"), "https://github.com/egsmrnv/thousand/blob/main/RULES.md");
            await press(guide.getByRole("button", { name: ru ? "Тактика и советы" : "Strategy & Tips", exact: true }));
            assert(await guide.locator("#guide-tips:focus").isVisible());
            assert(await next.isDisabled());

            await page.keyboard.press("s");
            await selectCategory(page, ru ? "Доступность" : "Accessibility");
            await option(page, ru ? "Крупный" : "Large");
            await option(page, ru ? "Только мини" : "Full cards only");
            await page.keyboard.press("Escape");
            await checkCardFace(guide.locator(".guide-ranks .playing-card").first(), ru, "mixed");
            const openingAce = tip.first().locator(".playing-card").first();
            await checkCardFace(openingAce, ru, "mixed");
            for (const [width, height] of [[680, 320], [600, 320], [320, 680]]) {
                await page.setViewportSize({ width, height });
                await fit(page, "game guide", width);
                await checkFramePlacement(page, "rules after resize");
                assert(await panel.evaluate(el => el.scrollWidth <= el.clientWidth));
                assert(await guide.evaluate(el => el.scrollWidth <= el.clientWidth));
                assert(await tips.evaluate(el => el.scrollWidth <= el.clientWidth));
                assert(await content.evaluate(el => el.clientHeight > 0 && el.scrollHeight > el.clientHeight));
                const bounds = await back.boundingBox();
                assert(bounds.y >= 0 && bounds.y + bounds.height <= height);
            }
            await page.emulateMedia({ reducedMotion: "reduce" });
            await content.evaluate(area => { area.scrollTop = 0; });
            await waitForTitleSize(28);
            assert.equal(await panel.locator(".screen-frame-header h1").evaluate(heading => getComputedStyle(heading).transitionDuration), "0s");
            await page.emulateMedia({ reducedMotion: "no-preference" });
            await page.keyboard.press("s");
            await selectCategory(page, ru ? "Оформление" : "Appearance");
            await option(page, ru ? "Только заливка" : "Outline only");
            await page.keyboard.press("Escape");
            await checkCardFace(openingAce, ru, ru ? "filled" : "outline");
            await page.keyboard.press("s");
            await selectCategory(page, ru ? "Оформление" : "Appearance");
            await option(page, ru ? "Смешанный" : "Mixed");
            await page.keyboard.press("Escape");
            await page.keyboard.press("q");
            await page.locator(".main-menu").waitFor();
            for (const name of ru ? ["История и статистика", "О проекте"] : ["History & stats", "About"]) {
                await press(page.getByRole("button", { name, exact: true }));
                assert(await panel.locator("header h1").isVisible());
                assert(await content.isVisible());
                assert(await back.isVisible());
                assert.equal(await footer.locator(".guide-chapter-nav").count(), 0);
                if (name === "О проекте" || name === "About") {
                    assert(await content.getByRole("heading", { name: "Thousand · " + WEB_VERSION, exact: true }).isVisible());
                    const heading = page.getByRole("heading", { name: ru ? "Звуковое оформление" : "Sound design", exact: true });
                    const credits = content.locator("section").filter({ has: heading });
                    assert(await credits.getByRole("heading").isVisible());
                    assert(await credits.getByText(ru ? /Егор Смирнов.*13 звуков.*марьяжей.*итогов/ : /Egor Smirnov.*13 sound effects.*marriage cues.*results/).isVisible());
                    assert.equal(await credits.getByRole("link").count(), 0);
                    // Exercise scrolling even with the shorter credits, then check natural height on desktop.
                    // Проверяем прокрутку сокращённого раздела и высоту по содержимому на большом экране.
                    await page.setViewportSize({ width: 320, height: 420 });
                    await checkFramePlacement(page, name);
                    await checkWindowScroll(content);
                    await page.setViewportSize({ width: 1280, height: 1100 });
                }
                await checkFramePlacement(page, name, true);
                await press(back);
                await page.setViewportSize({ width: 320, height: 680 });
                await page.locator(".main-menu").waitFor();
            }
        }
        await press(page.locator(".start-menu-button"));
        assert(await page.getByRole("radio", { name: "4", exact: true }).isChecked());
        assert.equal(await page.locator("html").getAttribute("data-text-size"), "130");
        await page.emulateMedia({ reducedMotion: "reduce" });
        const checkSetupFrame = async stage => {
            await page.setViewportSize({ width: 320, height: 680 });
            await waitForTitleSize(28);
            await checkFramePlacement(page, stage);
            assert(await panel.evaluate(frame => frame.getBoundingClientRect().width <= 580));
            const before = await frameEdges();
            await content.evaluate(area => { area.scrollTop = area.scrollHeight; });
            await waitForTitleSize(20);
            const after = await frameEdges();
            assert(Math.abs(before.top - after.top) < 1 && Math.abs(before.bottom - after.bottom) < 1);
            await page.setViewportSize({ width: 600, height: 320 });
            await checkFramePlacement(page, `${stage} in landscape`);
            await checkWindowScroll(content);
            assert(await back.isVisible());
        };

        await checkSetupFrame("new game at 130%");
        const reset = footer.getByRole("button", { name: "Сбросить правила", exact: true });
        const nextStep = footer.getByRole("button", { name: "Далее", exact: true });
        const dangerRule = content.locator(".rule-option[data-warning=true] input");
        const defaultDanger = await dangerRule.isChecked();
        await press(dangerRule, "Space");
        await press(reset);
        assert.equal(await dangerRule.isChecked(), defaultDanger);
        await press(nextStep);

        await checkSetupFrame("opponents at 130%");
        const random = footer.getByRole("button", { name: "Случайно", exact: true });
        const create = footer.getByRole("button", { name: "Создать партию", exact: true });
        assert(await create.isDisabled());
        await press(random);
        assert.match(await footer.locator(".opponent-selection-header [aria-live]").textContent(), /3 \/ 3/);
        assert(await create.isEnabled());
        await press(back);
        assert(await nextStep.isVisible());
    } finally {
        await page.close();
    }
}

async function checkTrainingAndRedeal() {
    const page = await browser.newPage({ viewport: { width: 360, height: 680 }, hasTouch: true });
    try {
        await page.addInitScript(() => {
            localStorage.setItem("thousand.gameArchive", JSON.stringify({ version: 2, games: [] }));
            localStorage.setItem("thousand.preferences", JSON.stringify({ version: 2, preferences: {
                general: { language: "ru" },
                gameplay: { defaultPlayerCount: 2, preferredRules: { enableBananas: true } },
                accessibility: { reducedMotion: "all" }
            } }));
        });
        await page.clock.install();
        await page.goto(base);
        await page.getByRole("button", { name: "Начать с обучением" }).tap();
        await page.keyboard.press("Enter");
        await page.keyboard.press("r");
        await page.evaluate(() => {
            // The first hand qualifies for a redeal after cutting twelve cards.
            let seed = 770;
            Math.random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32;
        });
        await page.keyboard.press("Enter");

        const lesson = page.locator("#training-lesson[open]");
        async function acknowledge(title) {
            await lesson.waitFor({ timeout: 3000 });
            assert.equal(await lesson.locator("h2").innerText(), title);
            assert.equal(await page.locator("dialog[open]").count(), 1);
            await page.clock.runFor(6000);
            assert.equal(await lesson.locator("h2").innerText(), title);
            await page.keyboard.press("Enter");
        }

        await acknowledge("Ожидание");
        assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem("thousand.gameArchive")).version), 2);
        assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem("thousand.preferences")).preferences.gameplay.training), false);
        await page.keyboard.press("Enter");
        await acknowledge("Снятие колоды");
        assert(await page.locator(".training-tip").isVisible(), await page.locator("main").innerText());
        for (const [width, height, scale, language] of [[360, 680, 115, "ru"], [844, 390, 130, "en"]]) {
            await page.setViewportSize({width, height});
            const tip = page.locator(".training-tip");
            assert(await tip.evaluate((element, {scale, language}) => {
                const root = document.documentElement;
                const size = root.dataset.textSize;
                const text = element.textContent;
                const actions = element.closest(".table-actions");
                try {
                    root.dataset.textSize = String(scale);
                    element.textContent = (language === "ru" ? "Ответьте в масть, если можете. " : "Follow suit if possible. ").repeat(6);
                    return actions.scrollHeight <= actions.clientHeight + 1 && element.scrollHeight <= element.clientHeight + 1 && element.scrollWidth <= element.clientWidth + 1;
                } finally {
                    element.textContent = text;
                    if (size === undefined)
                        delete root.dataset.textSize;
                    else
                        root.dataset.textSize = size;
                }
            }, {scale, language}));
        }
        await page.setViewportSize({width:360, height:680});
        await page.keyboard.press("Enter");
        await acknowledge("Раздача карт");
        await page.clock.runFor(6000);

        const review = page.locator("#game-decision[open]");
        assert(await review.locator(".training-tip").isVisible());
        await page.screenshot({ path: `${root}/training-review.png` });
        assert.equal(await review.locator(".redeal-action button:focus").getAttribute("aria-keyshortcuts"), "Enter");
        await page.keyboard.press("Escape");
        assert(await review.isVisible());
        await page.keyboard.press("Tab");
        assert.equal(await review.locator("button:focus").innerText(), "Всё равно продолжить");
        await page.keyboard.press("Shift+Tab");
        await page.evaluate(() => { Object.defineProperty(document, "hidden", { value: true, configurable: true }); });
        await page.keyboard.press("Enter");
        await page.evaluate(() => {
            delete document.hidden;
            document.dispatchEvent(new Event("visibilitychange"));
        });
        const notice = page.locator("#personal-notice[open]");
        await page.clock.runFor(6000);
        assert.match(await notice.locator(".notice-line").innerText(), /Осталось 2/);
        await page.screenshot({ path: `${root}/training-notice.png` });
        await notice.getByRole("button", { name: "Понятно" }).tap();
        assert.equal(await lesson.count(), 0);
        await page.locator(".round-history-trigger").tap();
        const history = page.locator("#round-history .history-table");
        assert.equal(await history.locator("thead [data-human=true]").innerText(), "Вы");
        assert.equal(await history.locator("tfoot [data-human=true]").count(), 1);
        const attempts = history.locator(".history-attempt");
        assert.equal(await attempts.count(), 2);
        assert.match(await attempts.first().innerText(), /раскладка №1/i);
        assert.equal(await attempts.first().locator(".notice-line:visible").count(), 1);
        assert.match(await attempts.first().innerText(), /Осталось 2/);
        const ownAlert = attempts.first().locator('.notice-line[data-own-alert="true"]');
        assert.equal(await ownAlert.count(), 1);
        assert.equal(await ownAlert.locator("strong").textContent(), "Вы");
        assert.notEqual(await ownAlert.evaluate(line => getComputedStyle(line).backgroundColor), "rgba(0, 0, 0, 0)");
        assert.match(await attempts.last().innerText(), /раскладка №2/i);
        const toggle = attempts.first().getByRole("button");
        await toggle.tap();
        assert.equal(await toggle.getAttribute("aria-expanded"), "true");
        assert.match(await attempts.first().innerText(), /Пересдача по руке/);
        assert.equal(await ownAlert.count(), 1);
        await toggle.press("Enter");
        assert.equal(await toggle.getAttribute("aria-expanded"), "false");
        await fit(page, "training and cancelled deal", 360);
    } finally {
        await page.close();
    }
}

async function openSession({count, width, height, language, touch = false, danger, bluff = false, penalties = true, bananas, style, theme, speed, reducedMotion = "off"}) {
    const ctx = await browser.newContext({viewport:{width,height},hasTouch:touch,isMobile:touch,reducedMotion:"no-preference"});
    await ctx.addInitScript(({language, style, theme, speed, count, reducedMotion}) => {
        if (localStorage.getItem("thousand.table.design") === null)
            localStorage.setItem("thousand.table.design",JSON.stringify({language,style,theme,botSpeed:speed,reducedMotion}));
        let seed = 832301 + count;
        const next = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0);
        Math.random = () => next() / 2 ** 32;
        Object.defineProperty(Crypto.prototype, "getRandomValues", { value(array) { for(let i=0;i<array.length;i++) array[i]=next(); return array; } });
        const animate = Element.prototype.animate;
        const cardPlay = { plays: [], collections: [], announcements: [], deck: [], deals: [], transfers: [], scores: [], holdHuman: false, holdShuffle: false, holdTransfer: false };
        window.cardPlayCheck = cardPlay;
        Element.prototype.animate = function (...args) {
            const animation = animate.apply(this, args);
            const { duration, delay } = animation.effect.getTiming();
            function finishOnClock() {
                // Keep the visual phases aligned with Playwright's virtual timers.
                setTimeout(() => {
                    if (animation.playState !== "idle" && animation.playState !== "finished") animation.finish();
                }, delay + duration);
            }

            if (this.classList.contains("deal-flight")) {
                cardPlay.deals.push({
                    key: this.parentElement.dataset.dealEffect,
                    target: this.dataset.dealTarget,
                    delay,
                    duration,
                    onlyBack: this.children.length === 1 && this.firstElementChild.classList.contains("card-back"),
                    gated: document.querySelector("[data-deal-review][inert]") !== null && document.querySelector("#game-decision[open], .hand-slot[data-marriage]") === null
                });
                finishOnClock();
            } else if (this.classList.contains("transfer-flight")) {
                const { transferKind: kind, transferEffect: key, recipientId } = this.dataset;
                cardPlay.transfers.push({ kind, key, recipientId, duration, delay, face: this.querySelector(".playing-card") !== null, review: document.querySelector("[data-selected-talon]") !== null, gated: document.querySelector("#game-decision[open], .exchange-guide") === null });
                if (cardPlay.holdTransfer) {
                    animation.pause();
                    animation.currentTime = 0;
                } else finishOnClock();
            } else if (this.classList.contains("deck-motion-packet")) {
                const row = this.parentElement;
                const { deckMotion: kind, deckEffect: key } = row.dataset;
                if (this === row.firstElementChild)
                    cardPlay.deck.push({ kind, key, duration, packets: [...row.children].map(packet => Number(packet.dataset.count)), reviewVisible: document.querySelector(".cut-reveal") !== null && document.querySelector("[data-cut-motion]") === null });

                if ((kind === "shuffle" && cardPlay.holdShuffle) || (kind === "cut" && cardPlay.holdCut)) {
                    animation.pause();
                    animation.currentTime = 0;
                } else finishOnClock();
            } else if (this.classList.contains("card-motion")) {
                const playerId = this.dataset.playerId;
                const key = this.dataset.cardEffect;
                const batch = key.slice(0, key.lastIndexOf(":"));
                const talon = document.querySelector("[data-remaining-talon]");
                const play = this.classList.contains("card-play-effect");
                if (play)
                    cardPlay.plays.push({ playerId, batch, duration, completed: document.querySelector("[data-completed-trick]") !== null, talonHidden: talon?.hasAttribute("data-card-collection-hidden") });
                else {
                    const kind = talon?.getAttribute("data-card-collection-hidden") === key ? "talon" : "trick";
                    const marriageBadge = this.querySelector(".hand-marriage") !== null;
                    const marriageGlow = getComputedStyle(this.querySelector(".playing-card")).backgroundImage.includes("radial-gradient");
                    const trickHasMarriageBadge = document.querySelector(".trick-cards[data-card-collection-hidden] .hand-marriage") !== null;
                    cardPlay.collections.push({ kind, batch, key, playerId, duration, marriageBadge, marriageGlow, trickHasMarriageBadge, talonHidden: talon?.hasAttribute("data-card-collection-hidden") });
                }

                if (play && cardPlay.holdHuman && playerId === "0") {
                    cardPlay.holdHuman = false;
                    animation.pause();
                    animation.currentTime = 0;
                } else finishOnClock();
            } else if (args[1]?.composite === "add") {
                const table = this.closest(".game-table");
                const values = [...table.querySelectorAll("[data-score-counting]")].map(field => ({ actual: field.querySelector(".score-actual").textContent, presentation: field.querySelector('.score-animated[aria-hidden="true"]')?.textContent }));
                cardPlay.scores.push({ className: this.className, outcome: this.dataset.outcome, duration, values, victory: table.classList.contains("results-screen"), cardLayer: table.querySelector(".card-play-effects") !== null, cutMoving: table.querySelector("[data-cut-motion]") !== null });
                finishOnClock();
            } else {
                const kind = ["marriage-result", "marriage-bonus", "marriage-card-glow", "trump-summary"].find(name => this.classList.contains(name));
                if (kind !== undefined) {
                    const batch = animation.id.slice(0, animation.id.lastIndexOf(":"));
                    const flight = document.querySelector(".card-play-effect");
                    cardPlay.announcements.push({ kind, batch, duration, flight: flight !== null, reduced: matchMedia("(prefers-reduced-motion: reduce)").matches, marriageKind: document.querySelector(".marriage-result")?.dataset.marriageKind });
                    finishOnClock();
                }
            }
            return animation;
        };
    }, {language, style, theme, speed, count, reducedMotion});
    const page = await ctx.newPage();
    const errors = [];
    page.on("pageerror", err=>errors.push(err.message));
    page.on("console", msg=> {if(msg.type()==="error" || msg.type()==="warning") errors.push(msg.text());});
    await page.clock.install();
    await page.goto(base);
    await page.getByRole("heading",{name:"Thousand",exact:true}).waitFor();
    const menuEmblem = page.locator(".menu-emblem");
    assert.deepEqual(await page.locator(".menu-version > span").allTextContents(), [WEB_VERSION, "Browser Edition"]);
    assert.equal(await menuEmblem.locator(":scope > *").count(),3);
    assert.equal(await menuEmblem.locator(":scope > .card-back:first-child").count(),1);
    const logo = page.locator('.main-menu h1 img[alt="Thousand"]');
    assert((await logo.getAttribute("src")).endsWith("assets/thousand-logo-primary.svg"));
    await logo.evaluate(image => image.decode());
    const cards = menuEmblem.locator(".playing-card");
    await checkCardFace(cards.first(),false,style);
    await checkCardFace(cards.last(),false,style);
    const pair = await cards.evaluateAll(faces => faces.map(face => ({
        rank: face.querySelector("text").textContent,
        suit: face.querySelector("use").getAttribute("href").split("-").at(-1),
        ink: face.dataset.ink
    })));
    if (pair[0].suit === pair[1].suit)
        assert.deepEqual(pair.map(card => card.rank).sort(), ["K", "Q"]);
    else
        assert.deepEqual(pair.map(card => card.ink), ["black", "red"]);
    assert.deepEqual(await page.locator(".menu-language option").allTextContents(),["Русский (Russian)","English (Английский)"]);
    assert(await page.locator(".main-menu").evaluate(menu=>{
        const frame = getComputedStyle(menu,"::after");
        const bounds = menu.getBoundingClientRect();
        const language = menu.querySelector(".menu-language").getBoundingClientRect();
        const footer = menu.querySelector(".menu-footer").getBoundingClientRect();
        return language.top > bounds.top + parseFloat(frame.top) && language.right < bounds.right - parseFloat(frame.right) && footer.left > bounds.left + parseFloat(frame.left) && footer.right < bounds.right - parseFloat(frame.right) && footer.bottom < bounds.bottom - parseFloat(frame.bottom);
    }));
    const outfitLoaded = await page.evaluate(async () => (await document.fonts.load("600 24px Outfit")).some(font=>font.status === "loaded"));
    assert(outfitLoaded);
    await page.waitForFunction(() => JSON.parse(localStorage.getItem("thousand.preferences"))?.version === 2);
    assert.match(await page.title(), /Thousand/);
    assert.equal(await page.locator("html").getAttribute("lang"), language);
    await fit(page,"menu",width);
    const ru = language === "ru";
    const newGame = page.getByRole("button",{name:ru?"Новая партия":"New game",exact:true});
    await newGame.waitFor();
    assert.equal(await newGame.evaluate(el=>el === document.activeElement),true);
    const menuSettings = page.getByRole("button",{name:ru?"Настройки":"Settings",exact:true});
    assert.equal(await newGame.locator("kbd").textContent(),"Enter");
    assert.equal(await menuSettings.locator("kbd").textContent(),"(S)");
    await page.keyboard.press("Tab");
    assert.equal(await page.getByRole("button",{name:ru?"Начать с обучением":"Start with guidance",exact:true}).evaluate(el=>el === document.activeElement),true);
    await page.keyboard.press("Tab");
    const duel = page.getByRole("button",{name:ru?"Игра по сети":"Multiplayer",exact:true});
    if (await duel.count()) {
        assert(await duel.isDisabled());
        assert(await page.locator(".menu-account .login-beam").isVisible());
    }
    assert.equal(await page.getByRole("button",{name:ru?"История и статистика":"History & stats",exact:true}).evaluate(el=>el === document.activeElement),true);
    await page.keyboard.press("Tab");
    assert.equal(await menuSettings.evaluate(el=>el === document.activeElement),true);
    await page.keyboard.press("Tab");
    assert.equal(await page.getByRole("button",{name:ru?"Правила игры":"Game rules",exact:true}).evaluate(el=>el === document.activeElement),true);
    await page.keyboard.press("Shift+Tab");
    assert.equal(await menuSettings.evaluate(el=>el === document.activeElement),true);
    await page.keyboard.press("Enter");
    assert(await page.locator("#user-preferences[open]").isVisible());
    await page.keyboard.press("Escape");
    await press(newGame);
    assert(await page.getByRole("radio",{name:"4",exact:true}).isChecked());
    await option(page,String(count));
    const distribution = await page.locator(".table-distribution").innerText();
    assert.match(distribution, count===2 ? /10.*\n.*2/s : /7.*\n.*3/s);
    assert.equal(distribution.includes(ru ? "Сдающий" : "Dealer"), count===4);
    const dangerRule = page.locator(".rule-option[data-warning=true] input");
    const defaultDanger = await dangerRule.isChecked();
    await press(dangerRule,"Space");
    assert.notEqual(await dangerRule.isChecked(),defaultDanger);
    await page.keyboard.press("r");
    assert.equal(await dangerRule.isChecked(),defaultDanger);
    if (danger) await press(dangerRule,"Space");
    if (bluff) await press(page.getByRole("checkbox",{name:/^(Блеф в торгах|Bidding bluff)/}),"Space");
    if (!penalties) {
        const rule = page.locator(".rule-option").filter({has:page.getByText(ru?"Штрафы":"Penalties",{exact:true})});
        await press(rule.locator("input"),"Space");
    }
    if (bananas) await press(page.getByRole("checkbox",{name:/Бананы|Bananas/}),"Space");
    await fit(page,"setup",width);
    await checkWindowScroll(page.locator(".screen-frame-content"));
    await checkFramePlacement(page,"setup");
    if (mode === "smoke" && count === 4 && width===320) await page.screenshot({path:`${root}/setup-mobile.png`});
    const next = page.locator(".screen-frame-footer").getByRole("button",{name:ru?"Далее":"Next",exact:true});
    assert.equal(await next.locator("kbd").textContent(),"(Enter)");
    await page.keyboard.press("Enter");
    const random = page.locator(".screen-frame-footer").getByRole("button",{name:ru?"Случайно":"Random",exact:true});
    assert.equal(await random.locator("kbd").textContent(),"(R)");
    const traitColors = await page.locator(".opponent-traits [data-level]").evaluateAll(traits=>new Set(traits.map(el=>getComputedStyle(el).color)).size);
    assert.equal(traitColors,3);
    const profiles = BOT_IDS.map(getBotProfile);
    const orderedNames = [2,1,0].flatMap(level => profiles.filter(profile => profile.difficulty === level).map(profile => profile.name[language]));
    assert.deepEqual(await page.locator(".opponent-card .opponent-name").allTextContents(),orderedNames);
    await page.keyboard.press("q");
    assert(await next.isVisible());
    await page.keyboard.press("Enter");
    const create = page.locator(".screen-frame-footer").getByRole("button",{name:ru?"Создать партию":"Create game",exact:true});
    assert.equal(await create.isEnabled(),false);
    await page.keyboard.press("r");
    assert(await create.isEnabled());
    await fit(page,"opponents",width);
    await checkFramePlacement(page,"opponents");
    if (width <= 400 || height < 500) await checkWindowScroll(page.locator(".screen-frame-content"));
    await page.keyboard.press("Enter");
    const start = page.getByRole("button",{name:ru?"Начать партию":"Start game",exact:true});
    assert(await start.evaluate(el=>el.closest(".table-middle")!==null));
    assert.equal(await page.locator(".player-seat").count(),count);
    assert.equal(await page.locator(".seat-bottom").count(),1);
    assert.equal(await page.locator(".seat-activity .thinking-indicator").count(),0);
    await checkTableComposition(page,width,height,count);
    if (width <= 700 || (height <= 500 && width > height)) {
        const boxes = await page.locator(".table-toolbar > button, .table-tools > button").evaluateAll(buttons => buttons.map(button => button.getBoundingClientRect().toJSON()));
        assert.equal(boxes.length,5);
        assert(boxes.every(box => Math.abs(box.y - boxes[0].y) < 1 && box.width === box.height));
        const status = await page.locator(".table-status").boundingBox();
        assert(status.y >= boxes[0].bottom);
        assert(Math.abs(status.x + status.width / 2 - width / 2) < 2);
    }
    const rulesButton = page.locator(".rules-trigger");
    await press(rulesButton);
    const guide = page.locator("#table-rules[open]");
    await guide.waitFor();
    assert.equal(await guide.locator(".guide-table").getAttribute("data-count"),String(count));
    await page.keyboard.press("Escape");
    await guide.waitFor({state:"detached"});
    assert(await start.isVisible());
    assert.equal(await page.locator(".danger-zone-label").count(),danger && penalties ? 1 : 0);
    await fit(page,"table waiting",width);
    const menu = page.getByRole("button",{name:ru?"В меню":"Menu",exact:true});
    assert.equal(await start.locator("kbd").textContent(),"Enter");
    assert.equal(await menu.locator("kbd").textContent(),"(Q)");
    await confirmKeyboardExit(page,false);
    assert(await start.isVisible());
    await confirmKeyboardExit(page,true);
    const resume = page.getByRole("button",{name:ru?"Продолжить партию":"Continue game",exact:true});
    assert(await resume.isVisible());
    assert.equal((await resume.locator(".menu-session-score").innerText()).trim(),ru ? "Счёт: 0" : "Score: 0");
    assert.equal(await resume.getAttribute("aria-describedby"),"menu-session-summary");
    assert(await newGame.isVisible());
    assert.equal(await resume.getAttribute("aria-keyshortcuts"),"Enter");
    await page.keyboard.press("Enter");
    assert(await start.isVisible());
    assert.equal(await page.locator(".player-seat").count(),count);
    await page.getByRole("button",{name:ru?"История раздач":"Round history",exact:true}).click();
    const history = page.locator("#round-history[open]");
    await history.getByRole("heading",{name:ru?"История раздач":"Round history",exact:true}).waitFor();
    await checkPanelOpening(history.locator(".modal-surface"));
    const backdrop = await history.evaluate(dialog => getComputedStyle(dialog,"::backdrop").animationName);
    assert.equal(backdrop, await page.locator('html[data-reduced-motion="all"]').count() ? "none" : "panel-backdrop-enter");
    assert.equal(await page.locator(".player-seat").count(),count);
    await page.keyboard.press("q");
    assert.equal(await history.count(),0);
    assert(await start.isVisible());
    await start.focus();
    await page.keyboard.press("h");
    assert(await page.locator("#user-preferences[open]").isVisible());
    const keyboardGuide = page.locator(".keyboard-guide");
    assert(await keyboardGuide.isVisible());
    assert.equal(await keyboardGuide.locator("section h3").count(),5);
    assert.deepEqual(await keyboardGuide.locator("section").nth(3).locator("dt").allTextContents(),["↑","← / →","Shift+← / Shift+→","↓ / Esc","Enter","P","↑ / Enter"]);
    assert.deepEqual(await keyboardGuide.locator("section").last().locator("kbd").allTextContents(),["Q","S","H","R"]);
    const keyboardCategory = page.locator(".preferences-categories").getByRole("button",{name:ru?"Клавиатура":"Keyboard",exact:true});
    await page.waitForFunction(() => document.activeElement.matches(".preferences-categories button[aria-pressed=true]"));
    assert.equal(await keyboardCategory.evaluate(el=>el === document.activeElement),true);
    await selectCategory(page,ru?"Общие":"General");
    await page.getByRole("radio",{name:ru?"Русский (Russian)":"English (Английский)",exact:true}).focus();
    await page.keyboard.press("h");
    assert.equal(await keyboardCategory.evaluate(el=>el === document.activeElement),true);
    await page.keyboard.press("q");
    assert(await start.isVisible());
    await page.keyboard.press("Escape");
    assert.equal(await page.locator("#user-preferences[open]").count(),0);
    await page.keyboard.press("s");
    assert(await page.locator("#user-preferences[open]").isVisible());
    await selectCategory(page,ru?"Игра":"Game");
    const marriageHighlights = page.getByRole("checkbox",{name:ru?"Подсвечивать марьяжи":"Highlight marriages",exact:true});
    const allowMarriageHighlights = !penalties || (!danger && !bluff);
    assert.equal(await marriageHighlights.isEnabled(),allowMarriageHighlights);
    assert.equal(await marriageHighlights.isChecked(),allowMarriageHighlights);
    if (!allowMarriageHighlights) assert(await page.locator("#marriage-highlight-restriction").isVisible());
    await selectCategory(page,ru?"Доступность":"Accessibility");
    const hints = page.getByRole("checkbox",{name:/Показывать подсказки клавиш|Show keyboard hints/});
    assert(await hints.isChecked());
    await press(hints,"Space");
    assert.equal(await start.locator("kbd").count(),0);
    assert.equal(await menu.locator("kbd").count(),0);
    await page.keyboard.press("Escape");
    await page.keyboard.press("h");
    assert(await page.locator("#user-preferences[open]").isVisible());
    await page.keyboard.press("Escape");

    const settingsPage = await ctx.newPage();
    await settingsPage.goto(base);
    await settingsPage.getByRole("heading",{name:"Thousand",exact:true}).waitFor();
    await settingsPage.keyboard.press("s");
    await selectCategory(settingsPage,ru?"Доступность":"Accessibility");
    assert.equal(await settingsPage.getByRole("checkbox",{name:/Показывать подсказки клавиш|Show keyboard hints/}).isChecked(),false);
    await settingsPage.close();

    const startBackground = () => start.evaluate(el=>getComputedStyle(el).backgroundColor);
    const greenBackground = await startBackground();
    await page.keyboard.press("s");
    await selectCategory(page,ru?"Доступность":"Accessibility");
    await press(hints,"Space");
    await selectCategory(page,ru?"Оформление":"Appearance");
    await option(page,ru?"Синий":"Blue");
    await page.clock.runFor(200);
    assert.notEqual(await startBackground(),greenBackground);
    await option(page,ru?"Зелёный":"Green");
    await page.keyboard.press("Escape");
    await page.clock.runFor(200);
    assert.equal(await start.locator("kbd").textContent(),"Enter");
    if (!touch) {
        await start.hover();
        await page.clock.runFor(200);
        assert.equal(await startBackground(),greenBackground);
        assert.equal(await start.evaluate(el => getComputedStyle(el).outlineStyle), "solid");
        assert.equal(await start.evaluate(el => getComputedStyle(el).getPropertyValue("--hover-sound").trim()), "standard");
        await page.mouse.down();
        await page.clock.runFor(200);
        assert.notEqual(await startBackground(),greenBackground);
        await page.mouse.move(0,0);
        await page.mouse.up();
    }
    if (mode === "full" && count === 3)
        await page.clock.pauseAt(await page.evaluate(() => Date.now() + 1000));
    if (mode === "full" && (count === 2 || count === 3))
        await page.evaluate(() => { window.cardPlayCheck.holdShuffle = true; });
    const startTransition = await start.evaluate(el=>parseFloat(getComputedStyle(el).transitionDuration));
    await press(start);
    assert.equal(await start.count(),0);
    const openingShuffle = await page.evaluate(() => window.cardPlayCheck.deck[0]);
    if (reducedMotion === "off") {
        assert.equal(openingShuffle.kind,"shuffle");
        assert.deepEqual(openingShuffle.packets,[12,12]);
        assert.equal(openingShuffle.duration,{slow:1800,normal:900,fast:450}[speed]);
    } else {
        assert.equal(openingShuffle,undefined);
        assert.equal(await page.locator("html").getAttribute("data-reduced-motion"),reducedMotion);
        assert.equal(startTransition > 0,reducedMotion === "game");
    }
    if (mode === "full" && count === 2) {
        await confirmKeyboardExit(page,true);
        await page.evaluate(() => { window.cardPlayCheck.holdShuffle = false; });
        await press(resume);
        assert.equal(await page.locator(".deck-motion, [data-deck-motion-hidden]").count(),0);
        assert.equal(await page.evaluate(key => window.cardPlayCheck.deck.filter(effect => effect.key === key).length,openingShuffle.key),1);
    }
    if (mode === "full" && count === 3) {
        assert.equal(await page.locator(".deck-motion").count(),1);
        await page.emulateMedia({reducedMotion:"reduce"});
        await page.locator('html[data-reduced-motion="all"]').waitFor({state:"attached"});
        assert.equal(await page.locator(".deck-motion, [data-deck-motion-hidden]").count(),0);
        await page.evaluate(() => { window.cardPlayCheck.holdShuffle = false; });
        await page.emulateMedia({reducedMotion:"no-preference"});
        await page.locator('html[data-reduced-motion="all"]').waitFor({state:"detached"});
        assert.equal(await page.evaluate(key => window.cardPlayCheck.deck.filter(effect => effect.key === key).length,openingShuffle.key),1);
        await page.clock.resume();
    }
    await menu.focus();
    await confirmKeyboardExit(page,false);
    assert(await menu.isVisible());
    return {page,ctx,errors,ru};
}

const choices = {
    review: /^(Continue|Продолжить|Continue anyway|Всё равно продолжить)$/,
    challenge: /^(Skip|Пропустить)$/,
    pass: /^(Pass|Пас)$/,
    cut: /^(Cut deck|Cut again|Снять колоду|Снять ещё раз)$/,
    take: /^(Take talon|Взять прикуп)( 1)?$/,
    order: /^(Declare |Заказать )\d+$/,
    play: /^(Start playing|Начать розыгрыш)$/,
    next: /^(Next round|Следующая раздача)$/
};

async function run(config) {
    const {page,ctx,errors} = await openSession(config);
    let ru = config.language === "ru";
    try {
        const {count,width,height,touch} = config;
        const animationsEnabled = (config.reducedMotion ?? "off") === "off";
        const allowMarriageHighlights = config.penalties === false || (!config.danger && !config.bluff);
        let actions = 0;
        let completed = 0;
        let maxHandSize = 0;
        const checkedPhases = new Set();
        let checkedTrump = false;
        let checkedTrickCard = false;
        let checkedTalonCard = false;
        let checkedExchange = false;
        let checkedTransferBarrier = false;
        let checkedBidLeader = false;
        let checkedRoundProgress = false;
        let handBeforeTalon = [];
        let checkedMarriage = false;
        let checkedPlayOnly = false;
        let observedCardAction = false;
        let checkedReducedPlay = false;
        const humanEffects = () => page.evaluate(() => window.cardPlayCheck.plays.filter(play => play.playerId === "0").length);
        let preferencesVerified = false;
        let checkedPause = false;
        let checkedMarriageHighlight = false;
        let checkedCut = false;
        let checkedContract = false;
        let checkedDecision = false;
        let checkedScore = false;
        let finished = false;
        let finalNotice = false;
        let effectsBeforeReload;
        // The two-player reduced-motion fixture takes 114 deals. Bound stalls separately.
        // Партия вдвоём с уменьшенным движением длится 114 раздач. Зависание проверяем отдельно.
        const maxSteps = mode === "smoke" ? 140 : 7000;
        let lastScored = 0;
        for (let i = 0; i < maxSteps; i++) {
            if (i - lastScored >= 200)
                throw new Error(`No score for 200 steps: players=${count}, seed=${832301 + count}, completed=${completed}, ${await page.locator("main").innerText()}`);
            const personal = page.locator("#personal-notice[open]");
            if (await personal.count()) {
                assert(await personal.locator(".notice-line").count());
                if (await page.locator(".results-screen").count()) {
                    finalNotice = true;
                    assert.equal(await page.locator("[data-score-counting], [data-score-accent]").count(), 0);
                }
                await press(personal.getByRole("button", { name: /^(Понятно|Got it)$/ }));
                continue;
            }
            if (await page.locator(".results-screen").count()) {
                finished=true;
                await fit(page,"final results",width);
                await checkWindowScroll(page.locator(".results-panel"));
                assert(await page.locator(".results-screen h1").isVisible());
                assert(await page.locator(".results-screen h1").evaluate(el=>el === document.activeElement));
                const exactWinner = Number(await page.locator(".winner-score .score-actual").textContent());
                assert.equal(Number(await page.locator('.standing-player[data-winner="true"] .standing-score').textContent()),exactWinner);
                assert.equal(await page.locator(".card-play-effects").count(),0);
                await page.waitForFunction(() => JSON.parse(localStorage.getItem("thousand.gameArchive"))?.games?.length === 1);
                const archived = await page.evaluate(() => JSON.parse(localStorage.getItem("thousand.gameArchive")).games[0]);
                assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem("thousand.gameArchive")).games.length), 1);
                assert.equal(archived.players.find(player => player.playerId === archived.winnerId).points,exactWinner);
                assert.equal(archived.rounds.at(-1).scores.find(score => score.playerId === archived.winnerId).total,exactWinner);
                assert(!Object.hasOwn(archived,"notices"));
                assert(archived.details.tricksPlayed > 0);
                assert(archived.details.tricksWon <= archived.details.tricksPlayed);
                assert.equal(archived.details.marriages.length, 5);
                const attempts = await page.locator(".results-screen .history-attempt").count();
                assert(attempts >= archived.rounds.length);
                const ownScore = archived.players.find(player => player.playerId === archived.humanPlayerId).points;
                assert.equal(await page.locator(".results-screen .history-table tfoot [data-human=true]").innerText(), String(ownScore));
                if (!animationsEnabled) assert.equal(await page.locator("[data-score-counting], [data-score-accent]").count(),0);
                await confirmKeyboardExit(page,false);
                assert(await page.locator(".results-screen h1").isVisible());
                await page.screenshot({path:`${root}/results-${count}.png`});
                if (count === 2) {
                    await confirmKeyboardExit(page,true);
                    await press(page.getByRole("button", { name: /^(История и статистика|History & stats)$/ }));
                    await press(page.locator(".history-entry summary").first());
                    await page.locator(".history-entry[open] .history-table").waitFor();
                    assert.equal(await page.locator(".history-entry[open] .history-attempt").count(), attempts);
                    effectsBeforeReload = await page.evaluate(() => window.cardPlayCheck);
                    await page.reload();
                } else {
                    await press(page.getByRole("button",{name:/^(Play again|Играть снова)$/}));
                    assert.equal(await page.locator(".player-seat").count(),count);
                    assert(await page.getByRole("button",{name:/^(Start game|Начать партию)$/}).isVisible());
                    await confirmKeyboardExit(page,true);
                }
                await page.getByRole("heading",{name:"Thousand",exact:true}).waitFor();
                await press(page.getByRole("button", { name: /^(История и статистика|History & stats)$/ }));
                assert.equal(await page.locator(".profile-stats [data-stat=score]").textContent(), new Intl.NumberFormat(ru ? "ru" : "en").format(ownScore));
                await press(page.locator(".history-entry summary").first());
                const history = page.locator(".history-entry[open] .history-table");
                await history.waitFor();
                assert.equal(await history.locator(".history-attempt").count(), 0);
                const headers = await history.locator("thead [data-human]").evaluateAll(cells => cells.map(cell => getComputedStyle(cell).color));
                assert.equal(new Set(headers).size,1);
                assert.equal(await history.locator("tfoot [data-human=true]").innerText(), String(ownScore));
                assert.equal(await history.locator("thead [data-human=true]").count(), 1);
                assert.equal(await history.locator("tbody [data-human=true] .history-score").count(), archived.rounds.length);
                assert.equal(await history.locator("tbody [data-own-contract=true]").count(), archived.rounds.filter(round => round.contractorId === archived.humanPlayerId).length);
                break;
            }
            assert.equal(await page.locator(".game-error").count(), 0);
            const phase = await page.locator(".table-phase").evaluateAll(phases=>phases[0]?.textContent ?? null);
            if (phase === null) continue;
            const turns = await page.locator(".table-layout").evaluateAll(tables => tables.map(table => ({
                completed: table.querySelector("[data-completed-trick]") !== null,
                seats: [...table.querySelectorAll(".player-seat")].map(seat => ({
                    current: seat.dataset.current === "true",
                    accessible: seat.getAttribute("aria-current"),
                    dots: seat.querySelectorAll(".seat-activity .thinking-indicator > i").length,
                    status: seat.querySelector(".seat-status").textContent.trim()
                }))
            })));
            for (const { completed, seats } of turns) {
                if (completed) assert(seats.every(seat => !seat.current));
                for (const { current, accessible, dots, status } of seats) {
                    assert.equal(accessible,current ? "true" : null);
                    assert.equal(dots,current ? 3 : 0);
                    assert.notEqual(status,ru ? "Ход" : "Turn");
                }
            }
            const reviewedTalon = await page.locator("[data-selected-talon]").evaluateAll(piles => piles.map(pile => ({
                faces: pile.querySelectorAll(".playing-card").length,
                backs: pile.querySelectorAll(".card-back").length,
                flying: pile.closest(".table-layout").querySelectorAll(".transfer-flight").length
            })));
            assert(reviewedTalon.length <= 1);
            for (const { faces, backs, flying } of reviewedTalon) {
                assert.equal(faces,count === 2 ? 2 : 3);
                assert.equal(backs,0);
                if (!animationsEnabled) assert.equal(flying,0);
            }
            if (phase.endsWith(ru ? " · Торговля" : " · Bidding") && !checkedBidLeader) {
                const leader = page.locator('.player-seat[data-bidder="true"] .bid-leader-indicator');
                assert.equal(await page.locator(".bid-leader-indicator").count(),1);
                assert.equal(await leader.getAttribute("title"),await leader.getAttribute("aria-label"));
                await checkGameIcon(leader.locator(".icon"), "gameBidLeader");
                const { bids, currentBid } = await page.locator('.seat-info > .seat-bid-overlay[data-visible="true"]').evaluateAll(overlays => ({
                    currentBid: document.querySelector('.bidding-controls[data-compact="true"] .bidding-summary strong')?.textContent,
                    bids: overlays.map(overlay => {
                        const seat = overlay.closest(".player-seat");
                        const status = seat.querySelector(".seat-status");
                        const opacity = selector => Number(getComputedStyle(seat.querySelector(selector)).opacity);
                        return {
                            value: overlay.textContent,
                            tone: overlay.firstElementChild.dataset.tone,
                            active: seat.dataset.active === "true",
                            passed: seat.dataset.passed === "true",
                            pointerEvents: getComputedStyle(overlay).pointerEvents,
                            overlayBackground: getComputedStyle(overlay).backgroundColor,
                            identityOpacity: [opacity(".seat-avatar"), opacity(".seat-details > strong")],
                            scoreOpacity: opacity(".seat-score"),
                            roundOpacity: opacity(".seat-round"),
                            status: status.textContent.trim(),
                            statusDisplay: getComputedStyle(status).display,
                            headingRow: getComputedStyle(seat.querySelector(".seat-heading")).gridRowStart
                        };
                    })
                }));
                assert.equal(bids.length, count === 4 ? 3 : count);
                assert.deepEqual(bids.filter(bid => bid.tone === "leader").map(bid => bid.value), [currentBid]);
                for (const { value, active, passed, pointerEvents, overlayBackground, identityOpacity, scoreOpacity, roundOpacity, status, statusDisplay, headingRow } of bids) {
                    assert(active);
                    assert.equal(pointerEvents, "none");
                    assert.equal(overlayBackground, "rgba(0, 0, 0, 0)");
                    assert.deepEqual(identityOpacity, [1, 1]);
                    assert(scoreOpacity <= .2 && roundOpacity <= .2);
                    assert(!status.includes(ru ? "Лидер торгов" : "Leading bidder"));
                    assert(!status.includes(ru ? "Пас" : "Pass"));
                    if (status === "") {
                        assert.equal(statusDisplay, "none");
                        assert.equal(headingRow, "auto");
                    }
                    if (passed) assert.equal(value, ru ? "Пас" : "Pass");
                    else assert.match(value, /^(?:—|\d{3})$/);
                }
                checkedBidLeader = true;
            }
            const contractFrames = await page.locator(".seat-contract[data-progress-preview]").evaluateAll(contracts => contracts.map(contract => ({
                preview: contract.dataset.progressPreview,
                points: Number(contract.querySelector(".score-animated").textContent),
                actual: Number(contract.querySelector(".score-actual").textContent),
                amount: contract.querySelector("progress").max,
                status: contract.parentElement.querySelector('.contract-preview[aria-hidden="true"]').textContent,
                actualStatus: contract.parentElement.querySelector(".contract-actual").textContent,
                language: document.documentElement.lang,
                accessible: contract.querySelector("progress").value,
                fraction: Number(contract.style.getPropertyValue("--progress-preview"))
            })));
            for (const { preview, points, actual, amount, accessible, fraction, status, actualStatus, language } of contractFrames) {
                assert(animationsEnabled);
                const label = value => language === "ru" ? (value >= amount ? "✓ Набрано" : `Ещё ${amount - value}`) : (value >= amount ? "✓ Target reached" : `${amount - value} left`);
                assert.equal(status,label(points));
                assert.equal(actualStatus,label(actual));
                assert(Number.isInteger(points));
                assert.equal(accessible,Math.min(actual,amount));
                assert.equal(fraction,Math.min(points/amount,1));
                assert.equal(preview,points >= amount ? "reached" : "counting");
            }
            if (contractFrames.length && !checkedRoundProgress) {
                checkedRoundProgress = true;
                if (mode === "full" && count === 4) {
                    await page.emulateMedia({reducedMotion:"reduce"});
                    await page.locator('html[data-reduced-motion="all"]').waitFor({state:"attached"});
                    assert.equal(await page.locator('[data-score="round"][data-score-counting], [data-progress-preview]').count(),0);
                    assert.equal(await page.locator(".contract-preview:not(:empty)").count(),0);
                    await page.emulateMedia({reducedMotion:"no-preference"});
                    await page.locator("html[data-reduced-motion]").waitFor({state:"detached"});
                }
            }
            if (!checkedPause && !(await page.locator("#game-decision[open]").count()) && await page.locator(".automatic-status").count()) {
                await page.locator(".round-history-trigger").click();
                const history = page.locator("#round-history[open]");
                assert(await history.isVisible());
                const table = page.locator(".table-layout");
                assert.equal(await table.getAttribute("data-activity-paused"),"true");
                assert(await table.locator(".thinking-indicator > i").evaluateAll(dots => dots.every(dot => getComputedStyle(dot).animationName === "none")));
                const before = await table.innerText();
                await page.clock.runFor(6000);
                assert.equal(await table.innerText(),before);
                await page.mouse.click(3,3);
                assert.equal(await history.count(),0);
                assert.equal(await table.innerText(),before);
                checkedPause = true;
            }
            if (!checkedPhases.has(phase)) {
                checkedPhases.add(phase);
                await fit(page, phase, width);
            }
            const decision = page.locator("#game-decision[open]");
            const preview = decision.getByRole("switch");
            if (await decision.count()) {
                const title = await decision.locator("h2").innerText();
                assert.equal(await preview.count(),0);
                if (await decision.locator(".bidding-controls").count()) {
                    const known = decision.locator(".known-talon");
                    assert.match(await known.innerText(), count === 2 ? /В одном из прикупов|In one of the talons/ : /В прикупе|In the talon/);
                    await checkCardFace(known.locator(".playing-card"),true,config.style);
                }
                const resignation = decision.locator(".resignation-summary");
                if (await resignation.count()) {
                    const summary = await resignation.innerText();
                    assert.match(summary,/Базовые изменения счёта|Base score changes/);
                    if (count !== 4) assert.doesNotMatch(summary,/очки прикупа сдающего|dealer’s talon points/);
                    assert.match(await resignation.locator('[data-delta="-1"]').innerText(),/^−\d+$/);
                    for (const amount of await resignation.locator('[data-delta="1"]').allInnerTexts()) assert.match(amount,/^\+\d+$/);
                    assert.equal(await decision.locator(".contract-actions .primary-table-action").count(),1);
                }
                if (/^(Review your hand|Проверьте свою руку)$/.test(title)) {
                    assert.equal(await decision.locator(".redeal-action .primary-table-action").count(),1);
                    assert(await decision.locator(".redeal-reasons").innerText());
                    assert.equal(await decision.locator("[data-modal-initial-focus]").evaluate(button=>button === document.activeElement),true);
                }
            }
            if (!checkedDecision && await decision.count()) {
                await checkPanelOpening(decision.locator(".modal-surface"));
                for (const key of ["q","s","h"]) await page.keyboard.press(key);
                assert.equal(await page.locator("dialog[open][data-auxiliary]").count(),0);
                assert(await decision.isVisible());
                checkedDecision = true;
            }

            const trump = page.locator(".trump-summary .suit-label");
            if (!checkedTrump && await trump.count()) {
                checkSuitIcon(await trump.locator("use").getAttribute("href"),config.style);
                assert(await trump.innerText());
                checkedTrump = true;
            }
            const announcedSuit = page.locator(".marriage-result .suit-label");
            if (!checkedMarriage && await announcedSuit.count()) {
                assert.equal(await announcedSuit.locator("use").getAttribute("href"), await trump.locator("use").getAttribute("href"));
                assert.equal(await announcedSuit.innerText(), await trump.innerText());
                assert.equal(await announcedSuit.evaluate(el=>getComputedStyle(el).color), await trump.evaluate(el=>getComputedStyle(el).color));
                const declarer = await page.locator(".marriage-result").getAttribute("data-player-id");
                const playedFace = page.locator(`.trick-card[data-player-id="${declarer}"] > .trick-card-face`);
                const indicator = playedFace.locator(".hand-card-indicators");
                const badge = indicator.locator(".hand-marriage");
                assert.equal(await badge.count(), Number(allowMarriageHighlights));
                assert.equal(await playedFace.locator(".playing-card").evaluate(card=>getComputedStyle(card).backgroundImage.includes("radial-gradient")),allowMarriageHighlights);
                if (allowMarriageHighlights) {
                    await checkGameIcon(badge.locator(".icon"),"gameMarriage");
                    assert.equal(await indicator.getAttribute("aria-label"),ru ? "Марьяж" : "Marriage");
                    if (!animationsEnabled) assert(await badge.isVisible());
                    if (width <= 320)
                        assert.equal(await badge.locator(":scope > span").evaluate(label=>getComputedStyle(label).display),"none");
                }
                await page.screenshot({path:`${root}/marriage-${count}-${width}.png`});
                checkedMarriage = true;
            }
            const handSize = await page.locator(".hand-slot").count();
            if (!allowMarriageHighlights && handSize > 0)
                assert.equal(await page.locator(".hand-slot[data-marriage]").count(),0);
            if (await page.locator("[data-deal-review]").count()) {
                assert.equal(await page.locator(".hand-slot[data-marriage]").count(),0);
            } else if (allowMarriageHighlights && preferencesVerified && !checkedMarriageHighlight && handSize > 0) {
                checkedMarriageHighlight = await checkMarriageHighlights(page.locator(".hand-slot"));
                if (checkedMarriageHighlight) await page.screenshot({path:`${root}/marriage-highlight-${count}-${width}.png`});
            }
            maxHandSize = Math.max(maxHandSize, handSize);
            if (handSize === 12) {
                await fit(page,"12-card hand",width);
                const last = await page.locator(".hand-slot").last().boundingBox();
                assert(last.x + last.width <= width + 1);
            }
            const review = page.getByRole("button",{name:choices.review});
            if (await review.count()) {
                assert.equal(await page.locator(".deal-motion, [data-deal-pending], [data-deal-review]").count(),0);
                assert(await review.evaluate(el=>el.closest(".center-actions")!==null));
                assert.equal(await page.locator(".center-actions .primary-table-action kbd").textContent(),"(Enter)");
                if (count===4 && width===320 && completed===0) {
                    await page.screenshot({path:`${root}/review-mobile.png`});
                }
            }
            const next=page.getByRole("button",{name:choices.next});
            if (await next.count()) {
                completed++;
                lastScored = i;
                await fit(page,"round results",width);
                await checkWindowScroll(page.locator(".round-controls"),false);
                const results = page.locator(".round-controls .player-result");
                assert.equal(await page.locator('.round-controls .player-result[data-human="true"]').count(), 1);
                for (const result of await results.all()) {
                    assert(await result.evaluate(el => {
                        const probe = document.createElement("span");
                        probe.style.color = el.dataset.human === "true" ? (el.dataset.dealer === "true" ? "var(--gold)" : "var(--accent)") : "transparent";
                        el.append(probe);
                        const color = getComputedStyle(probe).color;
                        probe.remove();
                        const style = getComputedStyle(el);
                        const expectedStyle = el.dataset.human === "true" && el.dataset.dealer === "true" ? "dotted" : "solid";
                        return style.borderTopColor === color && style.borderTopStyle === expectedStyle;
                    }));
                }
                const boltResults = await page.locator(".round-controls .player-result").evaluateAll(results => results.map(result => ({
                    added: result.querySelector(".result-bolt-added")?.textContent,
                    counter: result.querySelector(".result-bolts")?.textContent,
                    penalty: result.querySelector(".result-bolt-penalty")?.textContent
                })));
                for (const { added, counter, penalty } of boltResults) {
                    if (added !== undefined) {
                        assert.equal(added, "+1");
                        assert.match(counter, penalty === undefined ? /^[12] \/ 3$/ : /^0 \/ 3$/);
                    }
                    if (penalty !== undefined) assert.equal(added, "+1");
                }
                if (mode === "smoke" && observedCardAction && preferencesVerified) break;
                if (!checkedScore) {
                    await checkGameIcon(page.locator(".round-controls .dealer-indicator .icon"), "gameDealer");
                    await checkGameIcon(page.locator(".round-controls .initiative-indicator .icon"), "gameContractor");
                    const actual = page.locator(".round-controls .score-actual");
                    const exact = await actual.allTextContents();
                    assert.equal(exact.length,count);
                    assert(exact.every(value => Number.isInteger(Number(value))));
                    const scoreEffects = () => page.evaluate(() => window.cardPlayCheck.scores.length);
                    const before = await scoreEffects();
                    if (mode === "full" && count === 2) {
                        await confirmKeyboardExit(page,true);
                        await press(page.getByRole("button",{name:/^(Продолжить партию|Continue game)$/}));
                        assert.deepEqual(await actual.allTextContents(),exact);
                        assert.equal(await scoreEffects(),before);
                        assert.equal(await page.locator("[data-score-counting], [data-score-accent]").count(),0);
                    } else if (mode === "full" && count === 3) {
                        await page.emulateMedia({reducedMotion:"reduce"});
                        await page.locator('html[data-reduced-motion="all"]').waitFor({state:"attached"});
                        assert.deepEqual(await actual.allTextContents(),exact);
                        assert.equal(await page.locator("[data-score-counting], [data-score-accent]").count(),0);
                        await page.emulateMedia({reducedMotion:"no-preference"});
                        await page.locator("html[data-reduced-motion]").waitFor({state:"detached"});
                        assert.equal(await scoreEffects(),before);
                    } else if (!animationsEnabled) {
                        assert.equal(before,0);
                        assert.equal(await page.locator("[data-score-counting], [data-score-accent]").count(),0);
                    }
                    await press(next);
                    assert.equal(await page.locator("[data-score-counting], [data-score-accent]").count(),0);
                    checkedScore = true;
                    actions++;
                    continue;
                }
            }
            const focusCard=page.locator(".hand-zone[data-playing=true] .hand-slot:not(:disabled)").first();
            if (await focusCard.count()) {
                await fit(page,"play",width);
                if (!observedCardAction) {
                    assert.equal(await page.locator(".bid-leader-indicator").count(),0);
                    assert.equal(await page.locator('.seat-bid-overlay[data-visible="true"]').count(),0);
                    const progress = page.locator(".player-seat .seat-contract");
                    assert.equal(await progress.count(), 1);
                    const contractor = page.locator('.player-seat[data-contractor="true"]');
                    assert.equal(await contractor.count(), 1);
                    assert.equal(await contractor.locator(".seat-contract").count(), 1);
                    const initiative = page.locator('.player-seat[data-initiative="true"]');
                    assert.equal(await initiative.count(), 1);
                    assert.equal(await page.locator(".initiative-indicator").count(), 1);
                    assert.equal(await initiative.locator(".initiative-indicator").count(), 1);
                    assert.match(await initiative.locator(".initiative-indicator").getAttribute("aria-label"), /^(Trick initiative|Игровая инициатива)$/);
                    await checkGameIcon(initiative.locator(".initiative-indicator .icon"), "gameContractor");
                    const current = page.locator('.player-seat[data-current="true"] .seat-info');
                    assert.notEqual(await current.evaluate(el => getComputedStyle(el).boxShadow), "none");
                    const waiting = page.locator('.seat-bottom[data-current="true"] .seat-activity');
                    assert.equal(await waiting.locator(".thinking-indicator > i").count(),3);
                    assert.equal(await waiting.locator(".automatic-status").count(),0);
                    assert.equal(await waiting.locator(".thinking-indicator").getAttribute("aria-label"),ru ? "Ход" : "Turn");
                    const points = Number(await progress.locator('[data-score="round"] .score-actual').textContent());
                    const amount = Number(await progress.locator("progress").getAttribute("max"));
                    assert.equal(await progress.locator("progress").getAttribute("value"), String(Math.min(points, amount)));
                    assert(await progress.locator("progress").getAttribute("aria-valuetext"));
                    assert.equal(await progress.getAttribute("data-reached"), String(points >= amount));
                }
                const trickCard = page.locator(".trick-card .playing-card").first();
                if (!checkedTrickCard && await trickCard.count()) {
                    const trumpBadge = page.locator(".trick-area .trump-summary");
                    assert(await trumpBadge.isVisible());
                    const badge = await trumpBadge.boundingBox();
                    const trick = await trickCard.boundingBox();
                    assert(badge.width < Math.min(width, 340));
                    assert(badge.y + badge.height <= trick.y + 1);
                    await checkCardFace(trickCard,config.layout !== "full",config.style,false);
                    checkedTrickCard = true;
                }
                if (!observedCardAction) {
                    const effectsBefore = await humanEffects();
                    const prompt = page.locator('.hand-prompt:is([data-action="lead"], [data-action="follow"])');
                    assert(await prompt.isVisible());
                    assert.equal(await page.locator(".hand-slot:focus").count(),0);
                    await page.locator(".round-history-trigger").focus();
                    await page.keyboard.press("ArrowUp");
                    assert(await focusCard.evaluate(card=>card === document.activeElement));
                    assert.equal(await page.locator(".hand-slot[aria-pressed=true]").count(),0);
                    await checkHandTargets(page,width,height);
                    if (width >= 1000 && height >= 650) {
                        const bottomSeat = await page.locator(".seat-bottom").boundingBox();
                        assert(bottomSeat.y + bottomSeat.height <= height + 1);
                    }
                    await page.keyboard.press("ArrowRight");
                    assert(await page.locator(".hand-slot:focus").count());
                    const lastCard = page.locator(".hand-zone[data-playing=true] .hand-slot:not(:disabled)").last();
                    await page.keyboard.press("Shift+ArrowRight");
                    assert(await lastCard.evaluate(card=>card === document.activeElement));
                    assert.equal(await page.locator(".hand-slot[aria-pressed=true]").count(),0);
                    await page.keyboard.press("ArrowUp");
                    await page.keyboard.press("Shift+ArrowLeft");
                    assert(await focusCard.evaluate(card=>card === document.activeElement && card.getAttribute("aria-pressed") === "true"));
                    assert.equal(await page.locator(".hand-slot[aria-pressed=true]").count(),1);
                    const chosen=page.locator(".hand-slot[aria-pressed=true]");
                    await checkCardFace(chosen.locator(".playing-card"),config.layout === "compact",config.style,false);
                    const button=page.locator(".card-actions button").first();
                    assert(await button.isVisible());
                    assert.equal(await button.locator("kbd").textContent(),"Enter");
                    const bounds = await button.boundingBox();
                    const label = await prompt.boundingBox();
                    assert(label.y + label.height <= bounds.y + 1 || label.x + label.width <= bounds.x + 1, JSON.stringify({ label, bounds }));
                    const face = await chosen.locator(".playing-card").boundingBox();
                    assert(bounds.y+bounds.height <= face.y+1, JSON.stringify({bounds,face}));
                    assert(bounds.x >= 0 && bounds.x+bounds.width <= width+1);
                    await page.clock.runFor(200);
                    await page.screenshot({path:`${root}/play-${count}-${width}.png`});
                    await page.keyboard.press("Escape");
                    assert.equal(await button.count(),0);
                    assert.equal(await humanEffects(), effectsBefore);
                    if (mode === "full" && count === 2)
                        await page.evaluate(() => { window.cardPlayCheck.holdHuman = true; });
                    if (touch) {
                        await focusCard.tap();
                        assert(await button.isVisible());
                        await button.tap();
                    } else if (mode === "smoke") {
                        await focusCard.hover();
                        assert.equal(await button.count(), 0);
                        await focusCard.click();
                        assert(await button.isVisible());
                        await button.click();
                    } else {
                        await press(focusCard, "ArrowUp");
                        await page.keyboard.down("Enter");
                        await page.keyboard.down("Enter");
                        await page.keyboard.up("Enter");
                    }
                    assert.equal(await page.locator(".hand-slot[aria-pressed=true]").count(),0);
                    if (!config.danger || config.penalties === false)
                        assert.equal(await humanEffects(), effectsBefore + (animationsEnabled ? 1 : 0));
                    if (mode === "full" && count === 2) {
                        await confirmKeyboardExit(page,true);
                        assert.equal(await page.locator(".card-motion, [data-card-play-hidden], [data-card-collection-hidden]").count(),0);
                        await press(page.getByRole("button",{name:/^(Продолжить партию|Continue game)$/}));
                        assert.equal(await humanEffects(),effectsBefore + 1);
                        assert.equal(await page.locator('.card-play-effect[data-player-id="0"], .trick-card[data-player-id="0"] [data-card-play-hidden]').count(),0);
                    }
                    observedCardAction=true;
                } else {
                    const checkReduced = animationsEnabled && !checkedReducedPlay && (!config.danger || config.penalties === false);
                    const effectsBefore = checkReduced ? await humanEffects() : 0;
                    if (checkReduced) {
                        await page.emulateMedia({reducedMotion:"reduce"});
                        await page.locator('html[data-reduced-motion="all"]').waitFor({state:"attached"});
                    }
                    await press(focusCard,"ArrowUp");
                    const primary = page.locator('.card-actions .primary-table-action[aria-keyshortcuts="Enter"]');
                    const playOnly = page.locator(".card-actions button").filter({hasText:/Play card only|Только сыграть карту/});
                    const bonus = primary.locator(".marriage-action-bonus");
                    if (await bonus.count()) {
                        assert.match(await primary.innerText(),/Play and declare marriage|Сыграть и объявить марьяж/);
                        assert.equal(await primary.locator("kbd").textContent(),"Enter");
                        assert.equal(await playOnly.getAttribute("aria-keyshortcuts"),"P");
                        assert.equal(await playOnly.locator("kbd").textContent(),"(P)");
                        assert.equal(await playOnly.evaluate(button=>button.classList.contains("primary-table-action")),false);
                        const amount = Number((await bonus.innerText()).replace(/[^0-9]/g,""));
                        const ace = (await focusCard.getAttribute("aria-label")).startsWith("A · ");
                        assert(ace ? amount === 200 : [40,60,80,100].includes(amount));
                        await page.keyboard.press("m");
                        await focusCard.dispatchEvent("keydown",{key:"з",code:"KeyP",repeat:true});
                        assert.equal(await focusCard.getAttribute("aria-pressed"),"true");

                        if (checkedMarriage && !checkedPlayOnly) {
                            const cardId = await focusCard.getAttribute("data-card-id");
                            await page.keyboard.press("s");
                            await selectCategory(page,ru?"Доступность":"Accessibility");
                            const letters = page.getByRole("checkbox",{name:ru?"Буквенные горячие клавиши":"Letter shortcuts",exact:true});
                            await press(letters,"Space");
                            await page.keyboard.press("Escape");
                            assert.equal(await playOnly.getAttribute("aria-keyshortcuts"),null);
                            assert.equal(await playOnly.locator("kbd").count(),0);
                            await press(focusCard,"p");
                            assert.equal(await focusCard.getAttribute("aria-pressed"),"true");
                            await page.getByRole("button",{name:/^(Game settings|Настройки игры)$/}).click();
                            await selectCategory(page,ru?"Доступность":"Accessibility");
                            await press(letters,"Space");
                            await page.keyboard.press("Escape");
                            if (ru) await focusCard.dispatchEvent("keydown",{key:"з",code:"KeyP"});
                            else await press(playOnly,"p");
                            assert.equal(await page.locator('.marriage-result[data-player-id="0"]').count(),0);
                            assert.equal(await page.locator(`.trick-card[data-card-id="${cardId}"] .hand-marriage`).count(),0);
                            checkedPlayOnly = true;
                        } else {
                            await page.keyboard.press("Enter");
                            const declaration = page.locator('.marriage-result[data-player-id="0"]');
                            assert.equal(await declaration.getAttribute("data-marriage-kind"),ace ? "ace" : "suit");
                            assert.equal(await declaration.locator(".marriage-bonus").getAttribute("data-points"),String(amount));
                        }
                    } else {
                        assert.equal(await playOnly.count(),0);
                        assert.match(await primary.innerText(),/Play card|Сыграть карту/);
                        await page.keyboard.press("Enter");
                    }
                    assert.equal(await page.locator(".hand-slot[aria-pressed=true]").count(),0);
                    if (checkReduced) {
                        assert.equal(await humanEffects(),effectsBefore);
                        assert.equal(await page.locator(".card-motion, [data-card-play-hidden], [data-card-collection-hidden]").count(),0);
                        await page.emulateMedia({reducedMotion:"no-preference"});
                        await page.locator("html[data-reduced-motion]").waitFor({state:"detached"});
                        checkedReducedPlay = true;
                    }
                }
                actions++;
                continue;
            }
            if (!preferencesVerified && await review.count() && !(await decision.count())) {
                const before=await page.locator(".table-phase").textContent();
                const hand = await page.locator(".hand-slot");
                const handSize = await hand.count();
                assert.equal(await page.locator(".hand-slot:disabled[tabindex='-1']").count(), handSize);
                assert.notEqual(await hand.first().locator(".playing-card").evaluate(el=>getComputedStyle(el).filter), "brightness(1)");
                await review.focus();
                await page.keyboard.press("ArrowUp");
                assert.equal(await page.locator(".hand-slot[aria-pressed=true]").count(), 0);
                if (config.bananas)
                    assert.match(await page.locator(".banana-status").innerText(), /3/);
                await press(page.getByRole("button",{name:/^(Game settings|Настройки игры)$/}));
                assert(await page.locator("#user-preferences[open]").isVisible());
                await selectCategory(page,ru?"Игра":"Game");
                const marriageHighlights = page.getByRole("checkbox",{name:/^(Подсвечивать марьяжи|Highlight marriages)$/});
                assert.equal(await marriageHighlights.isEnabled(),allowMarriageHighlights);
                if (allowMarriageHighlights) {
                    await press(marriageHighlights,"Space");
                    assert.equal(await page.locator(".hand-slot[data-marriage]").count(),0);
                    await press(marriageHighlights,"Space");
                }
                for (const speed of ["0.5×","1×","2×"]) await option(page,speed);
                await option(page,count === 2 ? "4" : "2");
                await selectCategory(page,ru?"Оформление":"Appearance");
                const backPattern = page.getByRole("checkbox",{name:/^(Паттерн на рубашке|Card back pattern)$/});
                const backs = page.locator(".hidden-hand .card-back, .talon-cards .card-back");
                const backMasks = () => backs.evaluateAll(cards => cards.map(card => getComputedStyle(card,"::before").maskImage));
                assert(await page.locator(".hidden-hand .card-back").count());
                assert(await page.locator(".talon-cards .card-back").count());
                assert(await backPattern.isChecked());
                assert((await backMasks()).every(mask=>mask.includes("thnd-pattern.svg")));
                const backColor = () => backs.first().evaluate(card=>getComputedStyle(card,"::before").backgroundColor);
                const initialBackColor = await backColor();
                const deckTheme = page.getByRole("group",{name:ru?"Тема колоды":"Deck theme",exact:true});
                await press(deckTheme.getByRole("radio",{name:config.theme === "light" ? (ru?"Ночь":"Night") : (ru?"День":"Day"),exact:true}),"Space");
                assert.notEqual(await backColor(),initialBackColor);
                await press(deckTheme.getByRole("radio",{name:ru?"Как у стола":"Match table",exact:true}),"Space");
                assert.equal(await backColor(),initialBackColor);
                await press(backPattern,"Space");
                assert((await backMasks()).every(mask=>mask === "none"));
                await press(backPattern,"Space");
                assert((await backMasks()).every(mask=>mask.includes("thnd-pattern.svg")));
                const personal = page.locator(".personal-background");
                await personal.locator("summary").click();
                await personal.locator('input[type=file]').setInputFiles({ name: "personal.png", mimeType: "image/png", buffer: await page.screenshot() });
                await page.locator(".play-screen[data-surface=uploaded]").waitFor();
                assert(!await page.evaluate(() => JSON.stringify(localStorage).includes("data:image/jpeg")));
                await option(page,ru?"Синий":"Blue");
                assert.equal(await page.locator(".play-screen").getAttribute("data-surface"), null);
                await selectCategory(page,ru?"Доступность":"Accessibility");
                await option(page,cardLayoutLabels[config.layout][ru ? 0 : 1]);
                await press(page.getByRole("checkbox",{name:/^(Декоративные элементы|Card decorations)$/}),"Space");
                await checkCardFace(hand.first().locator(".playing-card"),config.layout === "compact",config.style,false);
                await selectCategory(page,ru?"Общие":"General");
                await option(page,ru?"English (Английский)":"Русский (Russian)");
                ru = !ru;
                assert.equal(await page.locator("html").getAttribute("lang"),ru ? "ru" : "en");
                await page.keyboard.press("Escape");
                assert.equal(await hand.count(), handSize);
                assert.equal(await page.locator(".player-seat").count(),count);
                assert.equal(await page.locator("main").getAttribute("data-felt"),"blue");
                assert.equal(await page.locator(".hand-slot[aria-pressed=true]").count(), 0);
                assert.equal((await page.locator(".table-phase").textContent()).match(/\d+/)[0],before.match(/\d+/)[0]);
                assert(await review.count());
                await page.setViewportSize({width:height,height:width});
                await fit(page,"rotated review",height);
                assert.equal(await hand.count(), handSize);
                assert.equal(await page.locator(".hand-slot:disabled").count(), handSize);
                await page.setViewportSize({width,height});
                preferencesVerified=true;
            }
            const cut = page.getByRole("button",{name:choices.cut});
            if (!checkedCut && await cut.count()) {
                const cutCount = page.locator(".cut-controls select");
                const initial = Number(await cutCount.inputValue());
                assert.match(await page.locator(".cut-summary").innerText(),/^(Nines|Девятки): \d+\/\d+ · (Jacks|Валеты): \d+\/\d+$/);
                assert.equal(await cut.locator("kbd").textContent(),"Enter");
                await cutCount.focus();
                await confirmKeyboardExit(page,false);
                await press(cutCount,"ArrowUp");
                assert.equal(Number(await cutCount.inputValue()),initial + 1);
                await page.keyboard.press("ArrowDown");
                assert.equal(Number(await cutCount.inputValue()),initial);
                const deckCountBefore = await page.evaluate(() => window.cardPlayCheck.deck.length);
                const reduced = mode === "full" && count === 3;
                const stallCut = mode === "full" && count === 4 && animationsEnabled;
                if (stallCut)
                    await page.evaluate(() => { window.cardPlayCheck.holdCut = true; });
                if (reduced) {
                    await page.emulateMedia({reducedMotion:"reduce"});
                    await page.locator('html[data-reduced-motion="all"]').waitFor({state:"attached"});
                }
                await page.keyboard.press("Enter");
                const newEffects = await page.evaluate(cursor => window.cardPlayCheck.deck.slice(cursor),deckCountBefore);
                if (reduced || !animationsEnabled) {
                    assert.equal(newEffects.length,0);
                    assert.equal(await page.locator("[data-cut-motion], [data-deck-motion-hidden]").count(),0);
                    if (reduced) {
                        await page.emulateMedia({reducedMotion:"no-preference"});
                        await page.locator("html[data-reduced-motion]").waitFor({state:"detached"});
                    }
                } else {
                    assert.equal(newEffects[0].kind,"cut");
                    assert.deepEqual(newEffects[0].packets,[24-initial,initial]);
                    await page.clock.runFor(newEffects[0].duration);
                    if (stallCut) {
                        assert.equal(await page.locator("[data-cut-motion]").count(),1);
                        await page.clock.runFor(newEffects[0].duration);
                        await page.evaluate(() => { window.cardPlayCheck.holdCut = false; });
                        assert.equal(await page.locator(".deck-motion, [data-cut-motion], [data-deck-motion-hidden], [data-score-counting]").count(),0);
                    }
                }
                assert(await cut.count() === 0 || await page.locator(".revealed-card").isVisible());
                checkedCut = true;
                actions++;
                continue;
            }
            const order = page.getByRole("button",{name:choices.order});
            if (!checkedContract && await order.count()) {
                const amount = page.locator(".contract-stepper strong");
                const initial = Number(await amount.textContent());
                const canIncrease = await page.locator(".contract-stepper button").last().isEnabled();
                assert.equal(await order.locator("kbd").textContent(),"Enter");
                await press(order,"ArrowUp");
                const draft = canIncrease ? initial + 5 : initial;
                assert.equal(Number(await amount.textContent()),draft);
                await page.keyboard.press("Escape");
                await page.mouse.click(3,3);
                assert(await decision.isVisible());
                assert.equal(await preview.count(),0);
                assert.equal(await page.locator("main > .table-toolbar .round-history-trigger").count(),1);
                assert.equal(await decision.locator(".round-history-trigger").count(),0);
                for (const key of ["q","s","h"]) await page.keyboard.press(key);
                assert.equal(await page.locator("dialog[open][data-auxiliary]").count(),0);
                assert(await decision.isVisible());
                assert.equal(Number(await amount.textContent()),draft);
                await press(order,"ArrowDown");
                assert.equal(Number(await amount.textContent()),initial);
                await page.keyboard.press("Enter");
                assert.equal(await order.count(),0);
                checkedContract = true;
                actions++;
                continue;
            }
            const talonIndex = mode === "motion" && count === 2 ? 1 : 0;
            const take = page.getByRole("button",{name:talonIndex === 1 ? /^(Take talon|Взять прикуп) 2$/ : choices.take});
            if (await take.count()) {
                assert.equal(await take.locator("kbd").textContent(),"(Enter)");
                assert.match(await decision.locator("h2").textContent(),/^(You won the bidding|Вы победитель торгов) \(\d+\)$/);
                assert.equal(await decision.locator(".exchange-controls strong").count(),0);
                assert.equal(await decision.locator(".exchange-controls button").count(),count === 2 ? 2 : 1);
                assert.equal(await preview.count(),0);
                assert.equal(await page.locator(".bid-leader-indicator").count(),0);
                handBeforeTalon = await page.locator(".hand-slot").evaluateAll(cards => cards.map(card => card.dataset.cardId));
                const other = page.locator(`[data-talon-index="${1-talonIndex}"]`);
                const otherBefore = count === 2 ? await other.boundingBox() : null;
                const cancelTalon = mode === "full" && count === 3 && !checkedTalonCard;
                if (cancelTalon) {
                    await page.clock.pauseAt(await page.evaluate(() => Date.now() + 1000));
                    await page.evaluate(() => { window.cardPlayCheck.holdTransfer = true; });
                }
                await press(take);
                assert.equal(await page.locator(`[data-talon-index="${talonIndex}"]`).count(),0);
                assert.equal(await page.locator("[data-selected-talon]").count(),0);
                if (count === 2) {
                    assert.equal(await other.locator(".card-back").count(),2);
                    assert.equal(await other.locator(".playing-card").count(),0);
                    assert(Math.abs((await other.boundingBox()).x-otherBefore.x) < 1);
                }
                if (cancelTalon) {
                    assert.equal(await page.locator('.transfer-flight[data-transfer-kind="talon"]').count(),3);
                    const started = await page.evaluate(() => window.cardPlayCheck.transfers.length);
                    await page.locator(".round-history-trigger").click();
                    await page.keyboard.press("Escape");
                    assert.equal(await page.locator(".transfer-flight, [data-transfer-pending], [data-selected-talon]").count(),0);
                    assert.equal(await page.evaluate(() => window.cardPlayCheck.transfers.length),started);
                    await page.evaluate(() => { window.cardPlayCheck.holdTransfer = false; });
                    await page.clock.resume();
                }
                actions++;
                continue;
            }
            const exchange = page.locator(".table-layout[data-exchanging=true]");
            if (await exchange.count()) {
                if (!checkedTalonCard) {
                    const talonCard = exchange.locator(".hand-slot[data-talon=true] .playing-card").first();
                    await checkCardFace(talonCard,config.layout === "compact",config.style,false);
                    checkedTalonCard = true;
                }
                const available = exchange.locator(".hand-slot:not(:disabled, [data-assigned=true])");
                const selected = exchange.locator(".hand-slot[aria-pressed=true]");
                const recipients = exchange.locator(".seat-transfer-target");
                const prompt = exchange.locator('.hand-prompt[data-action="exchange"]');
                assert(await prompt.isVisible());
                const assigned = exchange.locator(".hand-slot[data-assigned=true]");
                const redeal = exchange.locator(".exchange-redeal");
                assert.equal(await page.locator("#game-decision[open]").count(),0);
                await press(available.first(),"ArrowUp");
                if (!checkedExchange) {
                    await fit(page,"card exchange",width);
                    const talon = exchange.locator(".hand-slot[data-talon=true]");
                    const added = await exchange.locator(".hand-slot").evaluateAll((cards, previous) => cards.map(card => card.dataset.cardId).filter(id => !previous.includes(id)),handBeforeTalon);
                    const marked = await talon.evaluateAll(cards => cards.map(card => card.dataset.cardId));
                    assert.equal(await talon.locator(".hand-talon").count(),count === 2 ? 2 : 3);
                    assert(await talon.locator(".hand-card-indicators").evaluateAll(groups => groups.every(group => {
                        const area = group.getBoundingClientRect();
                        return [...group.children].every(badge => {
                            const bounds = badge.getBoundingClientRect();
                            return bounds.top >= area.top - 1 && bounds.bottom <= area.bottom + 1 && bounds.right <= area.right + 1;
                        });
                    })));
                    await checkGameIcon(talon.locator(".hand-talon .icon").first(), "gameDealer");
                    assert.deepEqual(added,marked);
                    assert.equal(await exchange.locator(".talon-cards .playing-card, [data-selected-talon]").count(),0);
                    if (await redeal.count()) {
                        assert.match(await redeal.getAttribute("class"),/primary-table-action/);
                        assert(await exchange.locator("#talon-redeal-reason").isVisible());
                    }
                    assert(await prompt.isVisible());
                    assert.equal(await recipients.count(),count === 2 ? 1 : 2);
                    if (count === 4) assert.equal(await exchange.locator('.player-seat[data-active="false"] .seat-transfer-target').count(),0);
                    if (count > 2) {
                        const effectsBefore = await page.evaluate(() => window.cardPlayCheck.transfers.length);
                        const redealAvailable = await redeal.count();
                        await press(talon.first(),"ArrowUp");
                        const cardId = await selected.getAttribute("data-card-id");
                        await press(recipients.first());
                        assert.match(await prompt.innerText(), /1 (из|of) 2/);
                        assert.equal(await assigned.getAttribute("data-card-id"),cardId);
                        assert(await assigned.isEnabled());
                        assert(await assigned.locator(".hand-assignment").isVisible());
                        assert.equal(await assigned.locator(".hand-talon").count(),0);
                        assert.equal(await assigned.locator(".hand-marriage").count(),0);
                        assert.equal(await assigned.locator(".playing-card").evaluate(card=>getComputedStyle(card).backgroundImage),"none");
                        if (allowMarriageHighlights) await checkMarriageHighlights(exchange.locator(".hand-slot"));
                        await press(available.first(),"ArrowUp");
                        assert.equal(await assigned.evaluate(card=>Number(getComputedStyle(card).getPropertyValue("--brightness"))),0.42);
                        await page.keyboard.press("Escape");
                        assert.equal(await redeal.count(),0);
                        await press(assigned,"ArrowUp");
                        const undo = exchange.locator(".exchange-undo");
                        assert(await undo.isVisible());
                        assert.equal(await exchange.locator(".exchange-transfer").count(),0);
                        await page.keyboard.press("Escape");
                        assert.equal(await undo.count(),0);
                        if (touch) await assigned.tap();
                        else await press(assigned);
                        assert(await undo.isVisible());
                        assert.equal(await assigned.evaluate(card=>Number(getComputedStyle(card).getPropertyValue("--brightness"))),0.42);
                        await page.locator(".round-history-trigger").click();
                        await page.keyboard.press("Escape");
                        assert.match(await prompt.innerText(), /1 (из|of) 2/);
                        assert.equal(await assigned.getAttribute("data-card-id"),cardId);
                        assert(await undo.isVisible());
                        await assigned.focus();
                        for (const key of ["s","h"]) {
                            await page.keyboard.press(key);
                            assert(await page.locator("#user-preferences[open]").isVisible());
                            await page.keyboard.press("Escape");
                            assert.equal(await page.locator("#user-preferences[open]").count(),0);
                            assert.match(await prompt.innerText(), /1 (из|of) 2/);
                        assert.equal(await assigned.getAttribute("data-card-id"),cardId);
                            assert(await assigned.evaluate(card=>card === document.activeElement));
                            assert(await undo.isVisible());
                        }
                        if (touch) await undo.tap();
                        else {
                            await assigned.focus();
                            await page.keyboard.press("Tab");
                            assert(await undo.evaluate(button=>button === document.activeElement));
                            await page.keyboard.press("Enter");
                        }
                        assert.equal(await assigned.count(),0);
                        assert.equal(await talon.locator(".hand-talon").count(),3);
                        assert.equal(await redeal.count(),redealAvailable);
                        await press(available.first(),"ArrowUp");
                        await press(recipients.first());
                        await press(exchange.locator(".seat-transfer-undo"));
                        assert.equal(await assigned.count(),0);
                        assert.equal(await redeal.count(),redealAvailable);
                        await press(available.first(),"ArrowUp");
                        await press(recipients.first());
                        await press(available.first(),"ArrowUp");
                        assert.equal(await recipients.count(),1);
                        assert.equal(await page.evaluate(() => window.cardPlayCheck.transfers.length),effectsBefore);
                    }
                    checkedExchange = true;
                }
                const lastTransfer = await recipients.count() === 1;
                const checkBarrier = lastTransfer && mode === "full" && !checkedTransferBarrier;
                if (checkBarrier) {
                    await page.clock.pauseAt(await page.evaluate(() => Date.now() + 1000));
                    await page.evaluate(() => { window.cardPlayCheck.holdTransfer = true; });
                }
                if (touch) await exchange.locator(".exchange-transfer").tap();
                else await press(selected);
                if (lastTransfer) {
                    const orderDialog = page.locator("#game-decision[open] .contract-amount");
                    const leftovers = page.locator(".transfer-flight, [data-transfer-pending]");
                    if (checkBarrier) {
                        assert.equal(await page.locator('.transfer-flight[data-transfer-kind="exchange"] .card-back').count(),count === 2 ? 1 : 2);
                        assert.equal(await orderDialog.count(),0);
                        const started = await page.evaluate(() => window.cardPlayCheck.transfers.length);
                        if (count === 2) {
                            await confirmKeyboardExit(page,true);
                            await press(page.getByRole("button",{name:/^(Продолжить партию|Continue game)$/}));
                        } else if (count === 3) {
                            await page.keyboard.press("s");
                            await selectCategory(page,ru?"Игра":"Game");
                            await option(page,"0.5×");
                            assert.equal(await orderDialog.count(),0);
                            await option(page,"2×");
                            await page.keyboard.press("Escape");
                        } else {
                            await page.emulateMedia({reducedMotion:"reduce"});
                            await page.locator('html[data-reduced-motion="all"]').waitFor({state:"attached"});
                            assert.equal(await leftovers.count(),0);
                            await page.emulateMedia({reducedMotion:"no-preference"});
                            await page.locator("html[data-reduced-motion]").waitFor({state:"detached"});
                        }
                        assert.equal(await leftovers.count(),0);
                        assert.equal(await page.evaluate(() => window.cardPlayCheck.transfers.length),started);
                        await page.evaluate(() => { window.cardPlayCheck.holdTransfer = false; });
                        await page.clock.resume();
                        checkedTransferBarrier = true;
                    } else if (animationsEnabled) {
                        await page.clock.runFor(250);
                    }
                    assert(await orderDialog.isVisible());
                    assert.equal(await leftovers.count(),0);
                    assert.equal(await page.locator(".hand-talon").count(),0);
                }
                actions++;
                continue;
            }
            let moved=false;
            for (const name of Object.values(choices)) {
                const button=page.getByRole("button",{name}).first();
                if (await button.count() && await button.isEnabled()) {
                    await press(button);
                    moved=true;actions++;break;
                }
            }
            if (!moved) await page.clock.runFor(!checkedBidLeader ? 250 : mode === "full" && !checkedScore && observedCardAction ? 100 : 2800);
            if (i === maxSteps - 1) throw new Error(`Never reached goal: ${count}, ${await page.locator("main").innerText()}`);
        }
        assert.equal(errors.length,0,errors.join("\n"));
        assert(observedCardAction);
        assert(preferencesVerified);
        assert(checkedPause);
        assert(checkedBidLeader);
        if (mode === "full") {
            const { plays, collections, announcements, deck, deals, transfers, scores } = effectsBeforeReload ?? await page.evaluate(() => window.cardPlayCheck);
            assert(deals.length >= 24);
            assert(checkedTransferBarrier);
            assert(checkedScore);
            assert(scores.some(effect => effect.className === "player-result-contract" && effect.duration === 300));
            assert(scores.some(effect => effect.values.some(({ actual, presentation }) => Number(actual) !== Number(presentation))));
            assert(scores.every(effect => !effect.cutMoving && effect.values.every(({ actual, presentation }) => /^-?\d+$/.test(actual) && /^-?\d+$/.test(presentation))));
            // A personal notice pauses presentation. Dismissal must not replay the victory animation.
            // Личное уведомление приостанавливает показ. Закрытие не повторяет анимацию победы.
            if (finalNotice)
                assert.equal(scores.filter(effect => effect.victory).length, 0);
            else
                assert(scores.some(effect => effect.className === "winner-avatar" && effect.victory && !effect.cardLayer && effect.duration === 450));
            assert(transfers.some(flight => flight.kind === "talon" && flight.recipientId === "0" && flight.face));
            assert(transfers.some(flight => flight.kind === "exchange"));
            for (const key of new Set(transfers.map(flight => flight.key))) {
                const flights = transfers.filter(flight => flight.key === key);
                const talon = flights[0].kind === "talon";
                assert.equal(flights.length,talon ? (count === 2 ? 2 : 3) : (count === 2 ? 1 : 2));
                assert(flights.every((flight, index) => flight.gated && flight.duration === 150 && flight.delay === (talon ? Math.round(index * 37.5) : 0)));
                assert(flights.every(flight => flight.face === (talon && flight.recipientId === "0")));
                assert(flights.every(flight => !flight.review || (talon && flight.recipientId !== "0")));
            }
            for (const key of new Set(deals.map(flight => flight.key))) {
                const flights = deals.filter(flight => flight.key === key);
                const handCount = count === 2 ? 20 : 21;
                assert.equal(flights.length,24);
                assert.deepEqual(flights.map(flight => flight.target),[...Array(handCount).fill("hand"),...Array(24-handCount).fill("talon")]);
                assert(flights.every((flight, index) => flight.onlyBack && flight.gated && flight.delay === Math.round(index * flight.duration / 4)));
            }
            for (const [index, motion] of deck.entries()) {
                const batch = motion.key.slice(0, motion.key.lastIndexOf(":"));
                const cut = deck.slice(0,index).find(effect => effect.kind === "cut" && effect.key.startsWith(`${batch}:`));
                if (motion.kind === "shuffle" && cut !== undefined) {
                    assert.equal(motion.reviewVisible,true);
                    assert.equal(motion.duration,cut.duration * 1.5);
                }
            }
            assert(plays.some(play => play.playerId !== "0"));
            assert(plays.some(play => play.completed));
            const trick = collections.find(effect => effect.kind === "trick");
            assert(trick);
            assert.equal(collections.filter(effect => effect.key === trick.key).length, Math.min(count, 3));
            if (allowMarriageHighlights)
                assert(collections.some(effect => effect.kind === "trick" && effect.marriageBadge));
            for (const key of new Set(collections.filter(effect => effect.kind === "trick").map(effect => effect.key))) {
                const cards = collections.filter(effect => effect.key === key);
                assert.equal(cards.filter(effect => effect.marriageBadge).length, Number(cards[0].trickHasMarriageBadge));
                assert(cards.every(effect => effect.marriageGlow === effect.marriageBadge));
            }
            const flight = plays.find(play => play.batch === trick.batch);
            assert(flight?.completed);
            assert.equal(flight.duration, trick.duration);
            assert(announcements.some(effect => effect.kind === "marriage-bonus"));
            assert(announcements.some(effect => effect.kind === "marriage-card-glow"));
            assert(announcements.some(effect => effect.kind === "trump-summary"));
            assert.equal(new Set(announcements.map(effect => `${effect.batch}:${effect.kind}`)).size, announcements.length);
            for (const effect of announcements) {
                const flight = plays.find(play => play.batch === effect.batch);
                assert(flight);
                assert.equal(effect.flight, false);
                assert.equal(effect.reduced, false);
                assert.equal(effect.duration, flight.duration * (effect.kind === "trump-summary" ? 1 : 2));
                if (effect.marriageKind === "ace") assert.notEqual(effect.kind, "trump-summary");
            }
            if (count === 2) {
                const talon = collections.find(effect => effect.kind === "talon");
                assert(talon);
                const trick = collections.find(effect => effect.kind === "trick" && effect.batch === talon.batch);
                assert(trick);
                assert(collections.indexOf(trick) < collections.indexOf(talon));
                assert.equal(trick.playerId, talon.playerId);
                assert.equal(collections.filter(effect => effect.key === talon.key).length, 2);
                assert.equal(trick.talonHidden, true);
                assert.equal(plays.find(play => play.batch === talon.batch)?.talonHidden, true);
            }
            assert(checkedReducedPlay);
            if (allowMarriageHighlights) assert(checkedMarriageHighlight);
            assert(finished);
            assert(checkedTrickCard);
            assert(checkedTalonCard);
            assert(checkedExchange);
            assert(checkedCut);
            assert(checkedContract);
            assert(checkedMarriage);
            if (count === 2) assert.equal(maxHandSize, 12);
        }
        if (mode === "motion") {
            const { plays, collections, announcements, deck, deals, transfers, scores } = effectsBeforeReload ?? await page.evaluate(() => window.cardPlayCheck);
            assert.deepEqual([plays, collections, announcements, deck, deals, transfers, scores],[[],[],[],[],[],[],[]]);
            assert.equal(await page.locator(".card-motion, .deck-motion, .deal-motion, .transfer-flight, [data-transfer-pending], [data-deal-review], [data-deal-pending], [data-card-play-hidden], [data-card-collection-hidden], [data-deck-motion-hidden], [data-score-counting], [data-score-accent]").count(),0);
            assert(finished);
            assert(checkedCut);
            assert(checkedTrickCard);
            assert(checkedExchange);
            assert(checkedMarriage);
        }
        console.log(JSON.stringify({count, width, height, completed, actions, maxHandSize, touch}));
    } finally {
        await ctx.close();
    }
}

async function playRoomDeal(tabs) {
    const host = tabs[0];
    const deadline = Date.now() + 90000;
    const next = ".next-round-button";
    const choices = [
        ".cut-controls button",
        "#game-decision[open] .bidding-controls button:last-child",
        "#game-decision[open] .exchange-controls button",
        "#game-decision[open] .contract-controls button[aria-keyshortcuts=Enter]",
        "#game-decision[open] .contract-controls .primary-table-action",
        "#game-decision[open] .center-actions button:last-child",
        ".center-actions:not([inert]) button[aria-keyshortcuts=Enter]",
        ".card-actions button.primary-table-action",
        ".seat-transfer-target",
        ".hand-slot:enabled:not([data-assigned=true])"
    ];
    while (true) {
        assert(Date.now() < deadline, "Room game stalled");
        let finished = true;
        for (const page of tabs) {
            const notice = page.locator("#personal-notice[open]");
            if (await notice.isVisible())
                await press(notice.getByRole("button", { name: /^(Понятно|Got it)$/ }));
            if (await page.locator(next).isVisible()) continue;
            finished = false;
            if (!/Ваш ход|Your turn/.test(await page.title())) continue;
            for (const selector of choices) {
                const button = page.locator(selector).first();
                if (!await button.isVisible() || await button.evaluate(element => !!element.closest("[inert]"))) continue;
                await press(button);
                break;
            }
        }
        if (finished) return;
        await host.waitForTimeout(100);
    }
}

// Use a separate server home and test inbox for the browser fixtures.
// Для браузерных сценариев нужен изолированный сервер с тестовым почтовым ящиком.
async function registerPlayer(page, duplicate) {
    const home = process.env.THOUSAND_TEST_HOME;
    assert(home, "Set THOUSAND_TEST_HOME to the temporary HOME used by the test server.");
    const id = crypto.randomUUID();
    const nickname = "Player" + id.slice(0, 8);
    const email = id + "@example.org";
    const password = crypto.randomUUID();
    const form = page.locator(".room-form");
    const submit = form.locator("button[type=submit]");
    await form.locator(".room-options button").last().click();
    await form.getByText(/test-code.txt/).waitFor();
    await form.locator("[name=email]").fill(email);
    await submit.click();
    await form.locator("[name=code]").waitFor();
    await form.locator("[name=code]").fill(await readFile(join(home, ".thousand/test-code.txt"), "utf8"));
    await form.locator("[name=password]").fill(password);
    await submit.click();
    const name = form.locator("input[autocomplete=off]");
    if (duplicate) {
        await name.fill(duplicate.toUpperCase());
        await submit.click();
        await form.locator("[role=alert]").waitFor();
    }
    await name.fill(nickname);
    await form.locator(".avatars button").nth(2).click();
    await submit.click();
    await form.locator(".room-identity").waitFor();
    return { nickname, email, password };
}

async function openRoomSetup(host) {
    await host.locator(".menu-language select").selectOption("ru");
    const multiplayer = host.getByRole("button", { name: "Игра по сети", exact: true });
    assert(await multiplayer.isDisabled());
    await host.locator(".menu-account").click();
    const player = await registerPlayer(host);
    await host.locator(".screen-frame-footer .setup-actions button").first().click();
    await host.locator(".menu-multiplayer:enabled").waitFor();
    assert.equal(await host.locator(".login-beam").count(), 0);
    await multiplayer.click();
    return player;
}

async function personalImages(page) {
    return page.evaluate(async () => {
        const name = "thousand.personal-backgrounds";
        const databases = await indexedDB.databases();
        if (!databases.some(database => database.name === name)) return [];
        return new Promise((resolve, reject) => {
            const request = indexedDB.open(name);
            request.onerror = () => reject(request.error);
            request.onsuccess = () => {
                const db = request.result;
                const transaction = db.transaction("backgrounds", "readonly");
                const records = transaction.objectStore("backgrounds").getAll();
                transaction.onabort = () => { db.close(); reject(transaction.error); };
                transaction.oncomplete = () => {
                    db.close();
                    resolve(records.result.filter(record => record.image instanceof Blob).map(record => ({ background: record.background, type: record.image.type, size: record.image.size })));
                };
            };
        });
    });
}

async function checkRoomBackground(host, guest) {
    const panel = page => page.locator("#user-preferences[open]");
    const picker = page => panel(page).locator(".room-background");
    const select = (page, value) => picker(page).locator('label:has(input[value="' + value + '"])').click();
    const apply = page => picker(page).getByRole("button", { name: "Применить для всех" });
    const visible = (page, value) => page.locator('.play-screen[data-room-background="' + value + '"]').waitFor();
    const permission = picker(host).locator('[name="allow-background"]');
    async function togglePermission(allowed) {
        // Only the WebSocket response confirms the change.
        // Переключатель меняется после ответа сервера.
        await permission.click();
        await picker(host).locator('[name="allow-background"]' + (allowed ? ":checked" : ":not(:checked)")).waitFor();
    }

    for (const page of [host, guest]) {
        await visible(page, "personal");
        await page.locator(".table-toolbar .settings-trigger").click();
        await picker(page).waitFor();
    }
    assert(!await permission.isChecked());
    assert.equal(await picker(guest).locator("input").count(), 0);
    await select(host, "graphite");
    await visible(host, "graphite");
    await panel(host).locator(".modal-close").click();
    await visible(host, "personal");
    await host.locator(".table-toolbar .settings-trigger").click();
    await select(host, "jade");
    await visible(host, "jade");
    await visible(guest, "personal");
    await apply(host).click();
    await visible(guest, "jade");
    await togglePermission(true);
    await select(guest, "wine");
    await visible(guest, "wine");
    await visible(host, "jade");
    await togglePermission(false);
    await picker(guest).locator(".background-options").waitFor({ state: "detached" });
    await visible(guest, "jade");
    await togglePermission(true);
    const file = picker(guest).locator('input[type="file"]');
    await file.setInputFiles({ name: "invalid.png", mimeType: "image/png", buffer: Buffer.from("<svg/>") });
    await picker(guest).getByRole("alert").waitFor();
    await visible(host, "jade");
    const photo = { name: "private-test.png", mimeType: "image/png", buffer: await host.screenshot() };
    await file.setInputFiles(photo);
    await visible(guest, "uploaded");
    await visible(host, "jade");
    await apply(guest).click();
    await visible(host, "uploaded");
    const sharedAppliedAt = Date.now();
    const sharedImage = page => page.locator(".play-screen").evaluate(element => element.style.backgroundImage);
    const originalShared = await sharedImage(host);
    assert((await sharedImage(host)).includes("data:image/jpeg;base64,"));
    assert.deepEqual(await personalImages(host), []);
    assert.deepEqual(await personalImages(guest), []);
    await togglePermission(false);
    assert.equal(await sharedImage(host), await sharedImage(guest));
    await guest.reload();
    await visible(guest, "uploaded");
    assert.equal(await sharedImage(host), await sharedImage(guest));
    await guest.locator(".table-toolbar .settings-trigger").click();
    await picker(guest).waitFor();
    await guest.locator(".personal-background summary").click();
    await guest.locator('.personal-background input[type="file"]').setInputFiles({ name: "local-test.png", mimeType: "image/png", buffer: await guest.screenshot() });
    await guest.locator(".play-screen:not([data-room-background])[data-surface=uploaded]").waitFor();
    assert((await sharedImage(guest)).includes("blob:"));
    await visible(host, "uploaded");
    assert.equal(await sharedImage(host), originalShared);
    assert.equal(await picker(guest).getByRole("button", { name: "Выбрать личное фото" }).count(), 0);
    await guest.locator(".personal-background summary").click();
    await picker(guest).locator('[name="hide-background"]').uncheck();
    await togglePermission(true);
    await picker(guest).getByRole("button", { name: "Выбрать личное фото" }).click();
    await apply(guest).waitFor();
    await guest.waitForFunction(value => document.querySelector(".play-screen").style.backgroundImage !== value, originalShared);
    assert.equal(await sharedImage(host), originalShared);
    // The server permits one image upload per seat every three seconds.
    // Сервер разрешает загрузку изображения с места раз в три секунды.
    await guest.waitForTimeout(Math.max(0, 3100 - (Date.now() - sharedAppliedAt)));
    await apply(guest).click();
    await host.waitForFunction(value => document.querySelector(".play-screen").style.backgroundImage !== value, originalShared);
    await guest.waitForFunction(value => document.querySelector(".play-screen").style.backgroundImage === value, await sharedImage(host));
    await select(guest, "navy");
    await visible(guest, "navy");
    await visible(host, "uploaded");
    await guest.screenshot({ path: join(root, "shared-background-mobile.png") });
    await apply(guest).click();
    for (const page of [host, guest]) await visible(page, "navy");
    await togglePermission(false);
    await picker(guest).locator('[name="hide-background"]').check();
    await guest.locator(".play-screen:not([data-room-background])[data-surface=uploaded]").waitFor();
    await visible(host, "navy");
    await picker(guest).locator('[name="hide-background"]').uncheck();
    await visible(guest, "navy");
    assert.deepEqual(await personalImages(host), []);
    const local = await personalImages(guest);
    assert.equal(local.length, 1);
    assert.equal(local[0].type, "image/jpeg");
    assert.equal(local[0].background, "uploaded");
    assert(!await guest.evaluate(() => JSON.stringify(localStorage).includes("data:image")));
    await host.screenshot({ path: join(root, "shared-background.png") });
    for (const page of [host, guest]) await panel(page).locator(".modal-close").click();
    await host.screenshot({ path: join(root, "shared-table.png") });
}

// Drop the sender's responses while leaving its WebSocket open, as with a lost acknowledgement.
// Теряем ответы отправителю при открытом сокете, чтобы проверить восстановление подтверждения.
async function trackRoomWire(page) {
    await page.addInitScript(() => {
        const wire = window.testRoomWire = { moves: [], received: [], dropped: [], connections: 0, dropNextMove: false };
        let muted;
        window.WebSocket = class extends WebSocket {
            constructor(...args) {
                super(...args);
                if (!this.url.endsWith("/__thousand/rooms")) return;
                window.testRoomSocket = this;
                const connection = ++wire.connections;
                this.addEventListener("message", event => {
                    const message = JSON.parse(event.data);
                    if (this === muted && (message.kind === "game" || message.kind === "commandResult")) {
                        wire.dropped.push(message);
                        event.stopImmediatePropagation();
                        return;
                    }
                    wire.received.push({ connection, message });
                });
            }
            send(data) {
                if (this.url.endsWith("/__thousand/rooms")) {
                    const message = JSON.parse(data);
                    if (message.kind === "move") {
                        wire.moves.push({ connection: wire.connections, move: message.move });
                        if (wire.dropNextMove) {
                            wire.dropNextMove = false;
                            muted = this;
                        }
                    }
                }
                super.send(data);
            }
        };
    });
}

async function checkLostCommandResponse(tabs) {
    const active = await tabs[0].evaluate(() => window.testRoomWire.received.filter(item => item.message.kind === "game").at(-1).message.snapshot.observation.currentPlayerId);
    const sender = tabs[active];
    const receiver = tabs[1 - active];
    const cut = sender.locator(".cut-controls button");
    await cut.waitFor();
    const before = await sender.evaluate(() => {
        const wire = window.testRoomWire;
        wire.dropNextMove = true;
        return { connection: wire.connections, revision: wire.received.filter(item => item.message.kind === "game").at(-1).message.snapshot.revision, moves: wire.moves.length };
    });
    await cut.evaluate(button => {
        button.click();
        button.click();
    });
    await receiver.waitForFunction(revision => window.testRoomWire.received.some(item => item.message.kind === "game" && item.message.snapshot.revision > revision), before.revision);
    await sender.waitForFunction(connection => window.testRoomWire.connections > connection, before.connection, { timeout: 25000 });
    await sender.waitForFunction(({ connection, revision }) => window.testRoomWire.received.some(item => item.connection > connection && item.message.kind === "game" && item.message.snapshot.revision > revision), before);
    await sender.waitForFunction(({ connection, moves }) => {
        const wire = window.testRoomWire;
        const commandId = wire.moves[moves].move.commandId;
        return wire.received.some(item => item.connection > connection && item.message.kind === "commandResult" && item.message.commandId === commandId && item.message.accepted);
    }, before);
    await sender.locator(".play-screen").waitFor();
    const outcome = await sender.evaluate(before => {
        const wire = window.testRoomWire;
        return { moves: wire.moves.slice(before.moves), dropped: wire.dropped, received: wire.received.filter(item => item.connection > before.connection) };
    }, before);
    assert.equal(outcome.moves.filter(item => item.connection === before.connection).length, 1);
    assert(outcome.dropped.some(message => message.kind === "game" && message.snapshot.revision > before.revision));
    const lost = outcome.dropped.find(message => message.kind === "commandResult" && message.accepted);
    const recovered = outcome.received.find(item => item.message.kind === "commandResult" && item.message.accepted).message;
    assert.equal(lost.commandId, recovered.commandId);
    assert.equal(lost.revision, recovered.revision);
    assert(recovered.currentRevision >= lost.currentRevision);
    assert.equal(outcome.moves.length, 2);
    assert(outcome.moves.every(item => item.move.commandId === outcome.moves[0].move.commandId));
    const restored = outcome.received.find(item => item.message.kind === "game").message.snapshot;
    assert.equal(restored.gameId, outcome.moves[0].move.gameId);
    assert.equal(restored.batch, undefined);
    console.log("Lost command response: one action, reconnect, current snapshot and original receipt OK");
}

async function checkLocalDuel() {
    const context = await browser.newContext({ viewport: { width: 1180, height: 820 }, reducedMotion: "reduce" });
    const other = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: "reduce" });
    const device = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: "reduce" });
    const errors = [];
    for (const client of [context, other, device]) {
        client.on("page", page => {
            page.on("pageerror", error => errors.push(error.message));
            page.on("console", message => {
                if (message.type() === "error") errors.push(message.text());
            });
        });
    }

    try {
        const host = await context.newPage();
        await trackRoomWire(host);
        await host.goto(base);
        const player = await openRoomSetup(host);
        await host.getByRole("button", { name: "Создать комнату" }).click();
        const invite = new URL(await host.locator(".room-link input").inputValue());
        const account = await context.newPage();
        await account.goto(base);
        await account.locator(".menu-account").click();
        await account.locator(".room-identity").waitFor();
        await account.locator(".room-identity button").last().click();
        await host.locator(".room-form [name=email]").fill(player.email);
        await host.locator(".room-form [name=password]").fill(player.password);
        await host.locator(".room-form button[type=submit]").click();
        await host.getByRole("button", { name: "Вернуться за стол" }).click();
        assert.equal(await host.locator(".room-link input").inputValue(), invite.href);
        await account.close();
        await host.screenshot({ path: join(root, "duel-lobby.png"), animations: "disabled" });
        const guest = await other.newPage();
        await trackRoomWire(guest);
        await guest.goto(base);
        await guest.locator(".menu-language select").selectOption("ru");
        await guest.goto(new URL(invite.hash, base).href);
        await guest.reload();
        const visitor = await registerPlayer(guest);
        await guest.locator(".room-form button[type=submit]").click();
        const tabs = [host, guest];
        for (const [index, page] of tabs.entries()) {
            await page.locator(".play-screen").waitFor();
            assert.match(await page.title(), new RegExp("Игрок " + (index + 1)));
            assert.equal(await page.locator("vite-error-overlay").count(), 0);
        }

        await checkRoomBackground(host, guest);
        await checkLostCommandResponse(tabs);

        // Repeated cuts are possible before a valid deal.
        // До успешной раздачи возможны повторные снятия.
        const deadline = Date.now() + 90000;
        while (await host.locator(".hand-slot").count() === 0) {
            assert(Date.now() < deadline, "No deal in the two-tab game");
            for (const page of tabs) {
                const cut = page.locator(".cut-controls button");
                if (await cut.isVisible()) await cut.click();
            }
            await host.waitForTimeout(120);
        }
        const hands = [];
        for (const [i, page] of tabs.entries()) {
            await page.locator(".hand-slot").nth(9).waitFor();
            const cards = await page.locator(".hand-slot").evaluateAll(slots => slots.map(slot => slot.dataset.cardId));
            assert.equal(cards.length, 10);
            hands.push(cards);
            await page.screenshot({ path: join(root, "duel-player-" + (i + 1) + ".png"), animations: "disabled" });
        }
        assert.equal(new Set(hands.flat()).size, 20);
        const started = await guest.evaluate(() => {
            window.testRoomSocket.close();
            return performance.timeOrigin;
        });
        await guest.getByRole("button", { name: "Повторить сейчас" }).waitFor();
        await guest.locator(".hand-slot").nth(9).waitFor();
        assert.equal(await guest.evaluate(() => performance.timeOrigin), started);
        assert.deepEqual(await guest.locator(".hand-slot").evaluateAll(slots => slots.map(slot => slot.dataset.cardId)), hands[1]);
        await guest.reload();
        await guest.locator(".hand-slot").nth(9).waitFor();
        assert.deepEqual(await guest.locator(".hand-slot").evaluateAll(slots => slots.map(slot => slot.dataset.cardId)), hands[1]);

        await guest.close();
        const timer = host.locator(".room-countdown [role=timer]");
        await host.locator('.player-seat[data-player-id="1"] .room-offline').filter({ hasText: "Нет связи" }).waitFor();
        assert.equal(await host.locator(".seat-bottom .room-offline").count(), 0);
        const firstTime = await timer.innerText();
        assert.match(firstTime, /^(30:00|29:5[0-9])$/);
        await host.waitForFunction(value => document.querySelector(".room-countdown strong")?.textContent < value, firstTime);
        await host.screenshot({ path: join(root, "room-countdown.png"), animations: "disabled" });
        await host.setViewportSize({ width: 390, height: 844 });
        await fit(host, "room countdown", 390);
        await host.screenshot({ path: join(root, "room-countdown-mobile.png"), animations: "disabled" });
        await host.setViewportSize({ width: 1180, height: 820 });

        const phone = await device.newPage();
        await phone.goto(base);
        await phone.locator(".menu-language select").selectOption("ru");
        await phone.locator(".menu-account").click();
        await phone.locator(".room-form [name=email]").fill(visitor.email);
        await phone.locator(".room-form [name=password]").fill(visitor.password);
        await phone.locator(".room-form button[type=submit]").click();
        await phone.locator(".room-return").waitFor();
        await fit(phone, "return from profile", 390);
        await phone.screenshot({ path: join(root, "room-profile.png"), animations: "disabled" });
        await phone.getByRole("button", { name: "Вернуться за стол" }).click();
        await phone.locator(".hand-slot").nth(9).waitFor();
        assert.match(await phone.title(), /Игрок 2/);
        assert.equal(await phone.locator(".play-screen").getAttribute("data-room-background"), "navy");
        assert.deepEqual(await personalImages(phone), []);
        assert.equal(new URL(phone.url()).hash, "");
        assert.deepEqual(await phone.locator(".hand-slot").evaluateAll(slots => slots.map(slot => slot.dataset.cardId)), hands[1]);
        await timer.waitFor({ state: "detached" });
        assert.equal(await host.locator(".room-offline").count(), 0);

        const returned = await other.newPage();
        await returned.goto(base);
        await returned.locator(".menu-account").click();
        await returned.getByText(/Если продолжите здесь/).waitFor();
        await returned.getByRole("button", { name: "Вернуться за стол" }).click();
        await phone.getByText(/Игра продолжается на другом устройстве/).waitFor();
        await returned.locator(".hand-slot").nth(9).waitFor();
        assert.deepEqual(await returned.locator(".hand-slot").evaluateAll(slots => slots.map(slot => slot.dataset.cardId)), hands[1]);
        assert.equal(await returned.locator("vite-error-overlay").count(), 0);
        tabs[1] = returned;
        await playRoomDeal(tabs);
        await host.locator(".next-round-button").click();
        for (const page of tabs)
            await page.locator(".table-phase").filter({ hasText: "№2" }).waitFor();
        returned.once("dialog", dialog => dialog.accept());
        await returned.locator(".exit-trigger").click();
        await returned.locator(".main-menu").waitFor();
        assert.equal(await returned.locator(".main-menu").getAttribute("data-room-background"), null);
        const personal = returned.locator(".personal-background");
        await returned.locator(".settings-trigger").first().click();
        await selectCategory(returned, "Оформление");
        await personal.locator("summary").click();
        await personal.locator('input[value="uploaded"]:checked').waitFor();
        assert.equal((await personalImages(returned)).length, 1);
        await host.getByText("Стол закрыт", { exact: false }).waitFor();
        assert.deepEqual(errors, []);
        console.log("Local duel: private hands, reconnect, countdown, profile transfer, scoring, next round and exit OK");
    } finally {
        await context.close();
        await other.close();
        await device.close();
    }
}

async function checkLanRoom(count) {
    const pages = [];
    const snapshots = [];
    const errors = [];
    async function open(url, width) {
        const seat = pages.length;
        const page = await browser.newPage({ viewport: { width, height: 844 }, hasTouch: seat !== 0, ignoreHTTPSErrors: seat !== 0, reducedMotion: "reduce" });
        pages.push(page);
        page.on("pageerror", error => errors.push(error.message));
        page.on("console", message => {
            if (message.type() === "error") errors.push(message.text());
        });
        page.on("websocket", socket => {
            if (!socket.url().endsWith("/__thousand/rooms")) return;
            socket.on("framereceived", ({ payload }) => {
                const message = JSON.parse(payload);
                if (message.kind === "game") snapshots[seat] = message.snapshot;
            });
        });
        await page.goto(url);
        return page;
    }
    try {
        const host = await open(base, 1180);
        const { nickname } = await openRoomSetup(host);
        await host.getByRole("button", { name: String(count), exact: true }).click();
        await host.screenshot({ path: join(root, "room-setup.png") });
        await host.locator(".room-form button[type=submit]").click();
        const link = await host.locator(".room-link input").inputValue();
        assert.match(link, /^https:\/\/[0-9.]+:\d+\/#room=[a-f0-9-]+$/);
        assert.notEqual(new URL(link).origin, new URL(base).origin);
        for (let seat = 1; seat < count; seat++) {
            const guest = await open(link, seat === 1 ? 320 : 390);
            const submit = guest.locator(".room-form button[type=submit]");
            await guest.locator("input[name=email]").waitFor();
            assert.equal(await guest.locator(".duel-lobby, .play-screen").count(), 0);
            await fit(guest, "join", guest.viewportSize().width);
            await registerPlayer(guest, seat === 1 ? nickname : undefined);
            if (seat === 1)
                await guest.screenshot({ path: join(root, "room-join.png") });
            await submit.click();
            if (seat < count - 1) {
                await guest.locator(".duel-lobby").waitFor();
                await fit(guest, "lobby", guest.viewportSize().width);
                await guest.screenshot({ path: join(root, "room-wait.png") });
                if (seat === 1) {
                    await guest.goto("about:blank");
                    await host.locator(".duel-seats [data-offline] .room-offline").waitFor();
                    await host.locator(".room-countdown").waitFor();
                    await host.screenshot({ path: join(root, "room-lobby-offline.png") });
                    await guest.goto(new URL("/", link).href);
                    await guest.locator(".duel-lobby").waitFor();
                    await host.locator(".room-countdown").waitFor({ state: "detached" });
                    assert.equal(await host.locator(".room-offline").count(), 0);
                }
            }
        }
        for (const page of pages) await page.locator(".play-screen").waitFor();
        const deadline = Date.now() + 45000;
        while (!snapshots.some(view => view.observation.hand.length)) {
            assert(Date.now() < deadline, "No deal in LAN room");
            for (const page of pages) {
                const cut = page.locator(".cut-controls button");
                if (await cut.isVisible()) await cut.click();
            }
            await host.waitForTimeout(120);
        }
        await pages[snapshots.findIndex(view => view.observation.hand.length)].locator(".hand-slot").first().waitFor();
        assert.equal(new Set(snapshots.map(view => view.gameId)).size, 1);
        assert.deepEqual(snapshots.map(view => view.observation.playerId), pages.map((_, seat) => seat));
        assert.deepEqual(snapshots.map(view => view.observation.hand.length).sort(), count === 3 ? [7, 7, 7] : [0, 7, 7, 7]);
        assert.equal(new Set(snapshots.flatMap(view => view.observation.hand.map(getCardId))).size, 21);
        const first = snapshots[1];
        await pages[1].reload();
        await pages[1].locator(".play-screen").waitFor();
        assert.deepEqual(snapshots[1].observation.hand, first.observation.hand);
        assert.equal(snapshots[1].observation.playerId, 1);
        for (const [seat, page] of pages.entries()) {
            await fit(page, "LAN", page.viewportSize().width);
            await page.screenshot({ path: join(root, "lan-" + count + "-" + seat + ".png") });
        }
        await playRoomDeal(pages);
        for (const view of snapshots)
            assert.deepEqual(view.observation.roundResult, snapshots[0].observation.roundResult);
        host.once("dialog", dialog => dialog.accept());
        await host.locator(".exit-trigger").click();
        await pages[1].locator(".play-screen").waitFor({ state: "detached" });
        assert.deepEqual(errors, []);
        console.log("LAN room OK", count, "authenticated clients, nickname collision, private hands, reconnect and scoring");
    } finally {
        await Promise.all(pages.map(page => page.close()));
    }
}

try {
    if (mode === "lan") {
        await checkLanRoom(3);
        await checkLanRoom(4);
    } else if (mode === "duel") {
        await checkLocalDuel();
        await checkAccountBackgrounds({ browser, base, registerPlayer });
    } else if (mode === "training") {
        await checkTrainingAndRedeal();
    } else if (mode === "full" || mode === "motion") {
        const tables = [
            {count:2,width:320,height:680,language:"en",speed:"fast",theme:"light",style:"outline",layout:"full",danger:false,bananas:false},
            {count:3,width:768,height:1024,language:"ru",speed:"fast",theme:"dark",style:"filled",layout:"compact-table",danger:false,bananas:true},
            {count:4,width:1366,height:768,language:"en",speed:"fast",theme:"dark",style:"mixed",layout:"compact",danger:false,bananas:true}
        ];
        for (const table of tables)
            await run({ ...table, reducedMotion: mode === "motion" ? (table.count === 3 ? "all" : "game") : "off" });
    } else {
        await checkStaticMetadata();
        await checkAudioReturn();
        await checkPreferences();
        await checkPersonalBackgrounds({ browser, chromium, base });
        await checkGameGuide();
        await checkTrainingAndRedeal();
        await run({count:4,width:320,height:600,language:"ru",speed:"slow",theme:"light",style:"mixed",layout:"compact-table",danger:true,bananas:true,touch:true});
        await run({count:3,width:844,height:390,language:"en",speed:"normal",theme:"dark",style:"filled",layout:"compact",danger:true,bluff:true,penalties:false,bananas:false});
        const bluffSession = await openSession({count:3,width:844,height:480,language:"en",speed:"normal",theme:"dark",style:"filled",danger:false,bluff:true,bananas:false});
        await bluffSession.ctx.close();
        const studio=await browser.newPage({viewport:{width:390,height:844}});
        const studioErrors=[];
        studio.on("pageerror",err=>studioErrors.push(err.message));
        await studio.goto(studioUrl);
        await studio.locator(".playing-card").first().waitFor();
        assert.match(await studio.locator(".brand .icon use").getAttribute("href"), /\/assets\/tabler\.svg#outline-cards$/);
        await checkCardFace(studio.locator(".in-hand .playing-card").first(),false,"mixed");
        for (const group of await studio.locator('.deck-suit[data-compact="true"]').all())
            await checkCardFace(group.locator(".playing-card").first(),true,"mixed");
        await fit(studio,"Card Studio",390);
        assert.equal(studioErrors.length,0);
        await studio.screenshot({path:`${root}/studio.png`});
        await studio.getByRole("link", { name: "Иконки" }).click();
        await studio.locator(".icon-catalog").waitFor();
        const filenames = await studio.locator(".icon-catalog article code").allTextContents();
        assert.equal(filenames.length, 60);
        assert.equal(new Set(filenames).size, filenames.length);
        assert(filenames.includes("exchange.svg"));
        await fit(studio, "Card Studio icons", 390);
        await studio.getByRole("link", { name: "Фоны" }).click();
        const stage = studio.locator(".felt-preview");
        await stage.waitFor();
        assert.equal(await stage.locator(".playing-card").count(), 8);
        await studio.locator(".background-gallery").getByRole("button", { name: "Волны", exact: true }).first().click();
        assert.equal(await stage.evaluate(element => element.style.backgroundSize), "96px auto");
        await studio.getByRole("button", { name: "Телефон", exact: true }).click();
        assert.equal(await stage.getAttribute("data-portrait"), "true");
        await studio.locator(".background-editor input[type=file]").setInputFiles({
            name: "garden.svg", mimeType: "image/svg+xml", buffer: await readFile(new URL("../src/web/assets/felt-jade.svg", import.meta.url))
        });
        const guide = studio.locator(".background-guide");
        await guide.locator('[download="felt-garden.svg"]').waitFor();
        await studio.getByRole("button", { name: "Заполнить" }).click();
        const entry = JSON.parse((await guide.locator("textarea").inputValue()).trim().slice(0, -1));
        assert.equal(entry.id, "garden");
        assert.equal(entry.file, "felt-garden.svg");
        assert.equal(entry.width, 0);
        assert.equal(await stage.evaluate(element => element.style.backgroundSize), "cover");
        await fit(studio, "Card Studio backgrounds", 390);
        await studio.screenshot({ path: join(root, "studio-backgrounds.png"), fullPage: true });
        await studio.locator(".background-editor input[type=file]").setInputFiles({
            name: "felt-jade.svg", mimeType: "image/svg+xml", buffer: await readFile(new URL("../src/web/assets/felt-navy.svg", import.meta.url))
        });
        await guide.locator('[download="felt-jade.svg"]').waitFor();
        assert.equal(await stage.evaluate(element => element.style.backgroundSize), "72px auto");
        assert.equal(await guide.locator("h2").textContent(), "Как заменить этот фон");
        await studio.getByRole("link", { name: "Звуки" }).click();
        await studio.getByRole("button", { name: "Игра", exact: true }).click();
        await studio.getByRole("button", { name: "Мой марьяж" }).click();
        await studio.locator('[data-scene="own"]').waitFor();
        assert.deepEqual(await studio.locator(".sample-files button").allTextContents(), ["▷ play.wav", "▷ marriage-own.wav"]);
        await fit(studio, "Card Studio sounds", 390);
        await studio.getByRole("button", { name: "Все подряд" }).click();
        await studio.locator('[data-scene="shuffle"]').waitFor();
        await studio.getByRole("button", { name: "Стоп" }).click();
        assert.equal(await studio.locator(".stage-effects > *").count(), 0);
        await studio.getByRole("link", { name: "Карты" }).click();
        await studio.locator(".in-hand").first().waitFor();
        assert.deepEqual(studioErrors, []);
        console.log("Card Studio OK");
    }
    console.log(`Screenshots saved in ${root}`);
} finally {
    await browser.close();
}
