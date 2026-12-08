import assert from "node:assert/strict";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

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
}

async function press(loc, key = "Enter") {
    await loc.focus();
    await loc.press(key);
}

async function option(page, name) {
    await press(page.getByRole("radio", {name, exact:true}), "Space");
}

async function openSession({count, width, height, language, touch = false, danger, bananas, style, theme, speed}) {
    const ctx = await browser.newContext({viewport:{width,height},hasTouch:touch,isMobile:touch});
    await ctx.addInitScript(({language, style, theme, speed, count}) => {
        localStorage.setItem("thousand.table.design",JSON.stringify({language,style,theme,botSpeed:speed}));
        let seed = 832301 + count;
        const next = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0);
        Math.random = () => next() / 2 ** 32;
        Object.defineProperty(Crypto.prototype, "getRandomValues", { value(array) { for(let i=0;i<array.length;i++) array[i]=next(); return array; } });
    }, {language, style, theme, speed, count});
    const page = await ctx.newPage();
    const errors = [];
    page.on("pageerror", err=>errors.push(err.message));
    page.on("console", msg=> {if(msg.type()==="error" || msg.type()==="warning") errors.push(msg.text());});
    page.on("dialog", dialog=>dialog.accept());
    await page.clock.install();
    await page.goto(base);
    await page.getByRole("heading",{name:"Thousand",exact:true}).waitFor();
    assert.match(await page.title(), /Thousand/);
    assert.equal(await page.locator("html").getAttribute("lang"), language);
    await fit(page,"menu",width);
    const ru = language === "ru";
    await page.keyboard.press("Tab");
    assert.match(await page.locator(":focus").innerText(), /^(New game|Новая партия)$/);
    await page.keyboard.press("Enter");
    assert(await page.getByRole("radio",{name:"4",exact:true}).isChecked());
    await option(page,String(count));
    const distribution = await page.locator(".table-distribution").innerText();
    assert.match(distribution, count===2 ? /10.*\n.*2/s : /7.*\n.*3/s);
    assert.equal(distribution.includes(ru ? "Сдающий" : "Dealer"), count===4);
    if (danger) await press(page.locator(".rule-option[data-warning=true] input"),"Space");
    if (bananas) await press(page.getByRole("checkbox",{name:/Бананы|Bananas/}),"Space");
    await fit(page,"setup",width);
    if (mode === "smoke" && count === 4 && width===320) await page.screenshot({path:`${root}/setup-mobile.png`});
    await press(page.getByRole("button",{name:ru?"Далее":"Next",exact:true}));
    await press(page.getByRole("button",{name:ru?"Случайно":"Random",exact:true}),"Space");
    await fit(page,"opponents",width);
    await press(page.getByRole("button",{name:ru?"Создать партию":"Create game",exact:true}));
    const start = page.getByRole("button",{name:ru?"Начать партию":"Start game",exact:true});
    assert(await start.evaluate(el=>el.closest(".table-middle")!==null));
    assert.equal(await page.locator(".player-seat").count(),count);
    assert.equal(await page.locator(".seat-bottom").count(),1);
    assert.equal(await page.locator(".danger-zone-label").count(),danger?1:0);
    await fit(page,"table waiting",width);
    await press(page.getByRole("button",{name:/Управление с клавиатуры|Keyboard controls/}));
    assert(await page.locator("#keyboard-help:popover-open").isVisible());
    await page.keyboard.press("Escape");
    assert.equal(await page.locator("#keyboard-help:popover-open").count(),0);
    await press(start);
    return {page,ctx,errors,ru};
}

const choices = {
    review: /^(Continue|Продолжить)$/,
    challenge: /^(Skip|Пропустить)$/,
    pass: /^(Pass|Пас)$/,
    cut: /^(Cut deck|Снять колоду)$/,
    take: /^(Take talon|Взять прикуп)( 1)?$/,
    give: /^(Transfer cards|Передать карты)$/,
    order: /^(Declare |Заказать )\d+$/,
    play: /^(Start playing|Начать розыгрыш)$/,
    next: /^(Next round|Следующая раздача)$/
};

async function run(config) {
    const {page,ctx,errors,ru} = await openSession(config);
    try {
        const {count,width,height,touch} = config;
        let actions = 0;
        let completed = 0;
        let maxHandSize = 0;
        const checkedPhases = new Set();
        let checkedTrump = false;
        let observedCardAction = false;
        let preferencesVerified = false;
        let finished = false;
        const maxSteps = mode === "full" ? 3600 : 140;
        for (let i = 0; i < maxSteps; i++) {
            if (await page.locator(".results-screen").count()) {
                finished=true;
                await fit(page,"final results",width);
                assert(await page.locator(".results-screen h1").isVisible());
                await page.screenshot({path:`${root}/results-${count}.png`});
                await press(page.getByRole("button",{name:/^(Play again|Играть снова)$/}));
                assert.equal(await page.locator(".player-seat").count(),count);
                assert(await page.getByRole("button",{name:/^(Start game|Начать партию)$/}).isVisible());
                break;
            }
            assert.equal(await page.locator(".game-error").count(), 0);
            const phase = await page.locator(".table-phase").textContent();
            if (!checkedPhases.has(phase)) {
                checkedPhases.add(phase);
                await fit(page, phase, width);
            }

            const trump = page.locator(".trump-suit");
            if (!checkedTrump && await trump.count()) {
                const icon = await trump.locator("use").getAttribute("href");
                assert(icon.endsWith("#" + config.style + "-heart") || new RegExp("#" + config.style + "-(diamonds|clubs|spade)$").test(icon));
                assert(await trump.innerText());
                checkedTrump = true;
            }
            const handSize = await page.locator(".hand-slot").count();
            maxHandSize = Math.max(maxHandSize, handSize);
            if (handSize === 12) {
                await fit(page,"12-card hand",width);
                const last = await page.locator(".hand-slot").last().boundingBox();
                assert(last.x + last.width <= width + 1);
            }
            const review = page.getByRole("button",{name:choices.review});
            if (await review.count()) {
                assert(await review.evaluate(el=>el.closest(".center-actions")!==null));
                if (count===4 && width===320 && completed===0) {
                    await page.screenshot({path:`${root}/review-mobile.png`});
                }
            }
            const next=page.getByRole("button",{name:choices.next});
            if (await next.count()) {
                completed++;
                await fit(page,"round results",width);
                if (mode === "smoke" && observedCardAction) break;
            }
            const focusCard=page.locator(".hand-zone[data-playing=true] .hand-slot:not(:disabled)").first();
            if (await focusCard.count()) {
                await fit(page,"play",width);
                if (!observedCardAction) {
                    await focusCard.focus();
                    await page.keyboard.press("ArrowRight");
                    assert(await page.locator(".hand-slot:focus").count());
                    await page.keyboard.press("ArrowUp");
                    assert.equal(await page.locator(".hand-slot[aria-pressed=true]").count(),1);
                    const chosen=page.locator(".hand-slot[aria-pressed=true]");
                    const button=page.locator(".card-actions button").first();
                    assert(await button.isVisible());
                    const bounds = await button.boundingBox();
                    const face = await chosen.locator(".playing-card").boundingBox();
                    assert(bounds.y+bounds.height <= face.y+1, JSON.stringify({bounds,face}));
                    assert(bounds.x >= 0 && bounds.x+bounds.width <= width+1);
                    await page.clock.runFor(200);
                    await page.screenshot({path:`${root}/play-${count}-${width}.png`});
                    await page.keyboard.press("Escape");
                    assert.equal(await button.count(),0);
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
                    observedCardAction=true;
                } else {
                    await press(focusCard,"ArrowUp");
                    const marriage=page.getByRole("button",{name:/^(Declare marriage|Объявить марьяж)$/});
                    await page.keyboard.press(await marriage.count() ? "m" : "Enter");
                }
                actions++;
                continue;
            }
            if (!preferencesVerified && await review.count()) {
                const before=await page.locator(".table-phase").textContent();
                const hand = await page.locator(".hand-slot");
                const handSize = await hand.count();
                await press(hand.first(), "ArrowUp");
                assert.equal(await page.locator(".hand-slot[aria-pressed=true]").count(), 1);
                if (config.bananas)
                    assert.match(await page.locator(".banana-status").innerText(), /3/);
                await press(page.getByRole("button",{name:/^(Game settings|Настройки игры)$/}));
                assert(await page.locator("#design-settings:popover-open").isVisible());
                for (const speed of ["0.5×","1×","2×"]) await option(page,speed);
                await option(page,ru?"English":"Русский");
                await page.keyboard.press("Escape");
                assert.equal(await hand.count(), handSize);
                assert.equal(await page.locator(".hand-slot[aria-pressed=true]").count(), 1);
                assert.equal((await page.locator(".table-phase").textContent()).match(/\d+/)[0],before.match(/\d+/)[0]);
                assert(await review.count());
                await page.setViewportSize({width:height,height:width});
                await fit(page,"rotated review",height);
                assert.equal(await hand.count(), handSize);
                assert.equal(await page.locator(".hand-slot[aria-pressed=true]").count(), 1);
                await page.setViewportSize({width,height});
                preferencesVerified=true;
            }
            let moved=false;
            const selects=page.locator(".exchange-recipient select");
            const give=page.getByRole("button",{name:choices.give});
            if (await give.count() && !(await give.isEnabled())) {
                for (const select of await selects.all()) {
                    if (await select.inputValue()==="") {
                        // Native list type-ahead works without the platform popup.
                        // Поиск по первой букве или цифре работает без системного меню.
                        const firstCard = await select.locator("option").nth(1).innerText();
                        await press(select, firstCard[0].toLowerCase());
                        assert.notEqual(await select.inputValue(), "", "Native card list type-ahead");

                    }
                }
            }
            for (const name of Object.values(choices)) {
                const button=page.getByRole("button",{name}).first();
                if (await button.count() && await button.isEnabled()) {
                    await press(button);
                    moved=true;actions++;break;
                }
            }
            if (!moved) await page.clock.runFor(2800);
            if (i === maxSteps - 1) throw new Error(`Never reached goal: ${count}, ${await page.locator("main").innerText()}`);
        }
        assert.equal(errors.length,0,errors.join("\n"));
        assert(observedCardAction);
        assert(preferencesVerified);
        if (mode === "full") {
            assert(finished);
            if (count === 2) assert.equal(maxHandSize, 12);
        }
        console.log(JSON.stringify({count, width, height, completed, actions, maxHandSize, touch}));
    } finally {
        await ctx.close();
    }
}

try {
    if (mode === "full") {
        await run({count:2,width:320,height:680,language:"en",speed:"fast",theme:"light",style:"outline",danger:false,bananas:false});
        await run({count:3,width:768,height:1024,language:"ru",speed:"fast",theme:"dark",style:"filled",danger:false,bananas:true});
        await run({count:4,width:1366,height:768,language:"en",speed:"fast",theme:"dark",style:"outline",danger:false,bananas:true});
    } else {
        await run({count:4,width:320,height:600,language:"ru",speed:"slow",theme:"light",style:"outline",danger:true,bananas:true,touch:true});
        await run({count:3,width:844,height:390,language:"en",speed:"normal",theme:"dark",style:"filled",danger:false,bananas:false});
        const studio=await browser.newPage({viewport:{width:390,height:844}});
        const studioErrors=[];
        studio.on("pageerror",err=>studioErrors.push(err.message));
        await studio.goto(studioUrl);
        await studio.locator(".playing-card").first().waitFor();
        await fit(studio,"Card Studio",390);
        assert.equal(studioErrors.length,0);
        await studio.screenshot({path:`${root}/studio.png`});
        console.log("Card Studio OK");
    }
    console.log(`Screenshots saved in ${root}`);
} finally {
    await browser.close();
}
