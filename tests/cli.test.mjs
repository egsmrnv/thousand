import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import test from 'node:test';
import { createGame, declareContract, getMinContract, getPlayerLegalMoves, playCard, GAME_PHASES } from 'thousand-game';
import { setLanguage, messages } from '../src/cli/i18n.ts';
import { runGame } from '../src/cli/game.ts';
import { handleExchange } from '../src/cli/exchange.ts';
import { handlePlaying } from '../src/cli/tricks.ts';
import { formatCard, formatPlayer } from '../src/cli/render.ts';
import { finishExchange, takeWinningTalon } from './fixtures.mjs';

function launch(input) {
    const result = spawnSync(process.execPath, ['src/cli/index.ts'], {
        cwd: new URL('../', import.meta.url), input, encoding: 'utf8', timeout: 5000
    });
    assert.ifError(result.error);
    assert.equal(result.status, 0, result.stderr);
    assert.equal(result.stderr, '');
    return result.stdout;
}

test('EOF at the main menu exits cleanly', () => {
    assert.match(launch(''), /MAIN MENU[\s\S]*Goodbye!/);
});

test('piped commands retry invalid input, save settings and return from cutting with 0', () => {
    const output = launch('bad\n2\n12\n0\n1\n4\n0\n2\nr\n0\n0\n');
    assert.match(output, /Invalid option/);
    assert.match(output, /Always reveal talon: ON/);
    assert.match(output, /DECK CUTTING[\s\S]*0\. Quit game[\s\S]*MAIN MENU/);
    assert.match(output, /DECK CUTTING[\s\S]*Always reveal talon: ON[\s\S]*Always reveal talon: OFF/);
    assert.match(output, /Goodbye!/);
});

test('EOF during a game stops at the active prompt', () => {
    const output = launch('1\n2\n');
    assert.match(output, /DECK CUTTING[\s\S]*Cut cards[\s\S]*Goodbye!/);
    assert.doesNotMatch(output, /Revealed card/);
});

test('switching languages redraws menus and preserves the selected rules', () => {
    const output = launch('3\nbad\n2\n12\n0\n3\n2\n0\n0\n');
    assert.match(output, /MAIN MENU[\s\S]*3\. Переключить на русский/);
    assert.match(output, /ГЛАВНОЕ МЕНЮ[\s\S]*3\. Switch to English/);
    assert.match(output, /Выберите действие: Такого варианта нет/);
    assert.match(output, /Всегда показывать прикуп: ВЫКЛ[\s\S]*Всегда показывать прикуп: ВКЛ/);
    assert.match(output, /Всегда показывать прикуп: ВКЛ[\s\S]*MAIN MENU[\s\S]*Always reveal talon: ON[\s\S]*Goodbye!/);
});

test('EOF uses the selected language during a game', () => {
    const output = launch('3\n1\n2\n');
    assert.match(output, /НОВАЯ ПАРТИЯ[\s\S]*СНЯТИЕ КОЛОДЫ[\s\S]*Сколько карт снять.*До встречи!/);
});

// Record what is visible when input is requested, including screen clears.
function recordScreens(t, answer) {
    let lines = [];
    t.mock.method(console, 'clear', () => { lines = []; });
    t.mock.method(console, 'log', line => lines.push(line));
    const screens = [];
    const input = {
        async question(prompt) {
            const screen = lines.join('\n');
            screens.push({ prompt, screen });
            return answer(prompt, screen);
        }
    };
    return { screens, input };
}

test('DangerZone shows the penalty without exposing the rejected card at handoff', async t => {
    const game = takeWinningTalon(2, { enablePenalties: true, enableDangerZone: true });
    const leader = finishExchange(game);
    declareContract(game, leader.id, getMinContract(game, leader.id));
    const opponent = game.players.find(player => player !== leader);
    const lead = leader.hand.find(card => opponent.hand.some(other => other.suit === card.suit));
    assert.ok(lead);
    playCard(game, leader.id, lead);
    assert.equal(game.currentPlayerId, opponent.id);

    const legalMoves = getPlayerLegalMoves(game, opponent.id);
    const index = opponent.hand.findIndex(card => !legalMoves.includes(card));
    assert.ok(index >= 0);
    const rejected = formatCard(opponent.hand[index]);
    const answers = ['', String(index + 1), '1', ''];
    const { screens, input } = recordScreens(t, prompt => {
        assert.ok(answers.length, `Unexpected prompt: ${prompt}`);
        return answers.shift();
    });

    assert.equal(await handlePlaying(input, game), true);
    assert.equal(answers.length, 0);
    assert.equal(game.phase, GAME_PHASES.CUTTING);
    assert.ok(screens.at(-2).screen.includes(rejected));
    const publicScreen = screens.at(-1).screen;
    assert.ok(publicScreen.includes(messages.playPenalty(formatPlayer(opponent.id, game), 100)));
    assert.ok(publicScreen.includes(messages.cancelled));
    assert.ok(!publicScreen.includes(rejected));
});

for (const [visibility, alwaysRevealTalon, raised] of [
    ['private', false, false], ['public after raise', false, true], ['always public', true, false]
]) {
    test(`exchange handoff with ${visibility} talon`, async t => {
        const game = takeWinningTalon(2, { alwaysRevealTalon }, [], 1, raised);
        const winner = game.players[game.currentPlayerId];
        const { screens, input } = recordScreens(t, prompt => prompt === 'Select option: ' ? '0' : '');
        const before = structuredClone(game);
        assert.equal(await handleExchange(input, game), false);
        assert.deepEqual(game, before);

        const ready = 'Press Enter when ready...';
        const expected = alwaysRevealTalon || raised
            ? [ready, 'Press Enter to continue...', ready, 'Select option: ']
            : [ready, 'Select option: '];
        assert.deepEqual(screens.map(s => s.prompt), expected);
        for (const { prompt, screen } of screens.slice(0, -1)) {
            assert.doesNotMatch(screen, /YOUR HAND/);
            for (const card of game.talon)
                assert.ok(!screen.includes(formatCard(card)));
            if (prompt === ready) {
                assert.ok(screen.includes(`Pass the terminal to ${formatPlayer(winner.id)}.`));
                for (const card of winner.hand)
                    assert.ok(!screen.includes(formatCard(card)));
            } else {
                assert.match(screen, /PUBLIC TALON/);
                assert.ok(screen.includes(game.exchange.selectedTalon.map(formatCard).join('  ')));
                for (const card of winner.hand.filter(card => !game.exchange.selectedTalon.includes(card)))
                    assert.ok(!screen.includes(formatCard(card)));
            }
        }
        assert.ok(screens.at(-1).screen.includes(winner.hand.map(formatCard).join('  ')));
    });
}

for (const [count, language] of [[2, 'en'], [3, 'en'], [4, 'en'], [2, 'ru']]) {
    test(`play a round through the CLI at a table of ${count} in ${language}`, async t => {
        setLanguage(language);
        t.after(() => setLanguage('en'));
        const game = createGame(count, undefined, () => 0);
        const active = Math.min(count, 3);
        const tricks = count === 2 ? 11 : 8;
        const answers = ['1', '']; // Cut and acknowledge the result.
        for (let i = 0; i < active; i++)
            answers.push('', '1'); // Review each hand.
        for (let i = 1; i < active; i++)
            answers.push('', '2', ''); // Pass and acknowledge.
        answers.push('', '1', '1'); // Take the talon and continue to exchange.
        for (let i = 1; i < active; i++)
            answers.push('1'); // Give one card to each opponent.
        answers.push('', '', '100', '1'); // Acknowledge exchange, declare and play.
        for (let i = 0; i < tricks * active; i++)
            answers.push('', '1', '1', ''); // Choose and confirm the first legal card.
        answers.push('0');

        const { input, screens } = recordScreens(t, prompt => {
            assert.ok(answers.length, `Unexpected prompt: ${prompt}`);
            return answers.shift();
        });
        await runGame(input, game);
        assert.equal(answers.length, 0);
        assert.equal(game.phase, GAME_PHASES.SCORING);
        assert.equal(game.roundResult.roundNumber, 1);
        assert.ok(screens.at(-1).screen.includes(messages.roundResults(1)));
        if (language === 'ru') {
            const transcript = screens.map(({ prompt, screen }) => screen + '\n' + prompt).join('\n');
            assert.match(transcript, /Передайте терминал игроку [12]/);
            assert.match(transcript, /ВАШИ КАРТЫ/);
            assert.match(transcript, /[ТКДВ][♥♦♣♠]/);
            assert.match(transcript, /ОСТАВШИЙСЯ ПРИКУП/);
            assert.match(transcript, /ИТОГИ РАЗДАЧИ 1/);
            assert.doesNotMatch(transcript.replaceAll('Enter', ''), /[a-z]/i);
        }
        const completed = screens.filter(s => s.screen.includes(messages.trickDone));
        assert.equal(completed.length, tricks);
        const remaining = screens.filter(s => s.screen.includes(messages.remainingTalon));
        assert.deepEqual(remaining, count === 2 ? [completed.at(-1)] : []);

        const reviews = screens.filter(s => s.screen.includes(messages.handReview));
        assert.equal(reviews.length, active);
        if (count === 4) {
            const dealer = formatPlayer(game.dealerId);
            assert.ok(reviews.every(s => !s.screen.includes(`${dealer} — YOUR HAND`)));
            assert.match(screens.at(-1).screen, /Inactive dealer/);
        }
    });
}

test('interactive Ctrl+D drains previously submitted lines before exiting', () => {
    const result = spawnSync(process.execPath, ['--input-type=module', '-e',
        "process.stdout.isTTY = true; await import('./src/cli/index.ts');"
    ], { input: '3\r4\r2\r0\r3\r\x04', encoding: 'utf8' });
    assert.equal(result.status, 0, result.stdout + result.stderr);
    assert.match(result.stdout, /ВЫБОР СОПЕРНИКОВ[\s\S]*MAIN MENU[\s\S]*Goodbye!/);
});
