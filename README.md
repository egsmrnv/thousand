# Thousand [![Engine CI](https://github.com/egsmrnv/thousand/actions/workflows/ci.yml/badge.svg)](https://github.com/egsmrnv/thousand/actions/workflows/ci.yml)

[English](#english) · [Русская версия](#русская-версия)

[Game Rules](./RULES.md) · [Computer Opponents](./BOTS.md)

## English

Thousand («Тысяча») is an independent hobby project to design and build a browser card game. Its TypeScript engine supports two, three or four players and configurable house rules. You can play a full game in English or Russian with other players sharing one terminal.

### Play in the terminal

From the project root, run the following commands with Node.js 24 or later.

```sh
npm ci
npm run cli
```

The CLI starts in English. Press **3** in the main menu to switch to Russian, or press **3** there again for English. The choice lasts until you exit the client.

Choose **4. Play against computer opponents** for one human and up to three bots. Select the opponents yourself or let the client pick them at random. For Hot Seat choose **1. New game** and select 2, 3 or 4 players. To change house rules first, open **2. Game settings**. Settings apply to new games in this session. In a game menu, `0` leaves the game. In the main menu, `0` exits the client. End of input (Ctrl+D on an empty line on macOS or Linux) also exits the client.

Pass the terminal to the named player before pressing Enter to view their hand. To check the handoff, enable **Always reveal talon** in settings, start a two-player game and pass at the first bid. When both players have seen the selected talon, press Enter. The next screen should name the winning bidder. Their hand appears after they take the terminal and press Enter.

### Browser table

Run `npm ci` and `npm run web`, then open the local URL printed in the terminal. The browser client supports complete local games for two, three or four players against computer opponents. New games default to four players. The setup screen shows the initial hands, talons and whether the dealer sits out.

**Play over Wi-Fi.** Run `npm run lan`, open `http://localhost:8080/` and **Sign in**. Choose **Multiplayer**, select 2–4 players and share the HTTPS invitation on the same trusted Wi-Fi. Each player needs a separate account with a nickname and a device that trusts the server certificate. The game starts when all seats fill. The original tab reconnects automatically, even after a server restart. Offline seats share one 30-minute countdown. On another device, sign in to the same account and select **Return to table** in your profile. This disconnects the previous tab. SQLite keeps a temporary recovery journal. For a LAN with no outbound services, run `THOUSAND_OFFLINE=1 npm run lan`. On one computer, use `npm run web` and separate browser profiles. Email verification uses a test file until SMTP is configured. Yandex ID requires app credentials. [Setup and certificates](./MULTIPLAYER.md) · [Environment example](./.env.example)

For a local image, go to **Settings → Appearance → Personal background → Choose file**. Pick a JPG, PNG or WebP up to 8 MB and 32 MP. The processed image and selected background are stored in IndexedDB on this browser and origin, separately for the guest and each account. Preview, replace or remove the image, or select the default felt or a built-in pattern. If the browser cannot save the image, it remains available during the current session and the settings show a warning.

The main menu uses the same personal table surface, with a soft light or dark overlay behind its controls to keep them readable in both themes.

In multiplayer, open **Settings → Appearance → Table background**. The host can let others change the background. Preview a pattern or choose a table photo and select **Apply for everyone**. The shared background takes precedence while visible. Each player can hide it locally and their personal background returns upon leaving the room. A server restart resets the shared background and permission. Received room images are never saved in personal background storage.

Run `npm run build:web` to build the static Browser Edition in `src/web/dist`. Run `npm run preview:web` to try it at `http://localhost:4173/`. This build supports solo play and local history. The v0.7.0 prototype supports Wi-Fi rooms and a separate [closed VPS pilot](./deploy/README.md) with HTTPS and WebSockets. The [Vite configuration](./src/web/vite.config.ts) bundles React and React DOM separately so browsers can cache them across game updates.

The English title, description and social preview are available in the initial HTML. Switching the browser interface to Russian updates the tab title and localized metadata. Crawlers and link preview services may read only the initial HTML. The favicon uses the original SVG brand mark. The Apple touch icon and social preview use its PNG version. The menu displays the primary SVG logo and a random black and red pair with a chance of a marriage. The relative build base keeps the asset paths portable. Canonical URLs, `og:url`, robots and sitemap entries depend on the public deployment address. [HTML metadata](./src/web/index.html)

The table stays within the viewport in portrait and landscape. Setup, settings and results scroll inside their own panels. Player panels group the total score, round points, tricks and status. A gold card icon marks the dealer. The bidder’s panel shows points earned this round, the declared contract and the points still needed. A check mark indicates that the target has been reached. Bot activity appears above the acting player. Round results mark the dealer and show the contract outcome inside the contractor’s card. Trump appears next to the current trick. Turn, hand-review and talon actions appear next to the relevant cards. For a trick, select a card and confirm it above your hand. A warning label identifies active DangerZone. The deck animates on a confirmed shuffle or cut. The cut panel shows separate jack and nine counts and the result, including any penalty and the new dealer. A revealed jack or nine stays marked as the previous cut when the deck shuffles again. Bot cutting activity appears at the bot’s seat.

Open **Game rules** in the main menu for an illustrated guide from the deal to victory on the barrel. The **Strategy & Tips** chapter shows how to set up a marriage, save high cards and judge a contract. Choose four, three or two players to see how the examples change. The choice applies only to the guide. A gear marks each house rule and its default setting.

Use ↑ and ↓ to move through the main menu and Enter to open the focused item. The **Keyboard** section lists contextual shortcuts. With letter shortcuts enabled, S opens settings and H opens keyboard help from the table. In your hand, Shift + ←/→ jumps to the first or last available card. Enter on the selected card plays it and declares a marriage if available. To play that card without declaring, press P with letter shortcuts enabled or activate **Play card only**.

The browser saves appearance, language, volume, speed and accessibility settings, along with the default player count and rules for new games. Language, appearance, speed and accessibility can change during play. Reset one category or all preferences. The shortcuts and their labels can be controlled separately. In Accessibility, Text size offers 100%, 115% and 130% without resizing the cards. **Reduce motion** can skip game animations while keeping interface transitions, or reduce all optional motion. The system preference takes precedence without changing the saved choice. Skipped effects add no delay, and game results still have time to be read.

**Audio** offers mute, 30%, 60% (default) and 100%. Interface ticks, card sounds and marriage/result cues each have a mute switch and a 0–100% slider that defaults to 40%. Existing levels are preserved. Shuffle, cut, deal and play sounds use a softer mix in the game and in previews. Use the play buttons to preview all 13 effects individually at the selected levels, even before starting a game. Menu ticks load in advance. If the browser blocks audio on a new tab, click the page or press a key such as Tab to enable it. Hovering over a button or option outlines it and plays a soft tick. Pressing a button changes its background. Controls without a highlight stay silent on hover. Moving between playable cards has a distinct sound. The interface slider controls both hover sounds and the selection click. Cutting the deck has its own sound. Your marriage and an opponent’s marriage have distinct cues. The round cue follows the contract from your side of the table. The sitting dealer hears no round cue. The final game result takes priority.

Egor Smirnov (egsmrnv) produced all [13 sound effects](./src/web/audio/game-sounds.ts) for Thousand. The set includes three interface sounds, four card sounds, two marriage cues and four round and game result cues.

The main menu offers **Continue game** while the current page holds an unfinished session. Select **Sign in** in the main menu before starting. Open your nickname or **History & stats** to see completed games on this account. Filter by **All**, **Solo** or **Multiplayer**. Guest solo games stay in the local browser archive. It includes wins, net score across completed games, talons taken, fulfilled contracts and your highest successful contract. New games also record tricks, points earned during play and marriages held or declared by suit, including four aces when enabled. Previous guest results remain separate. Clearing browser data deletes the guest archive. [Account results](./src/server/results.ts) stay in SQLite on the local server. The deal sends cards to each active seat in turn, then the remaining backs go straight to the talon positions. Your cards turn face up as they arrive. Hand review opens after the deal. A label above your hand distinguishes passing cards, leading and following a trick. Played cards move to the table, then the winner collects the completed trick. On the last trick with two players, the remaining talon is revealed and moves to the same winner. A declared marriage highlights the played card and its bonus. A change of trump briefly highlights the new suit and its owner. Game speed scales the effects. Reduced motion skips the dealing animation and shows the full hands immediately. [Architecture and trust boundaries](./SCHEME.md)

The table and the [card studio](./tools/card-studio) share [PlayingCard](./src/web/PlayingCard.tsx), the custom suit icons and Outfit. Appearance offers mixed, outline-only and filled-only suits. Card faces and backs pick up a subtle tint from the felt. The card back pattern is on by default and follows the deck theme. Turn it off for plain backs. Accessibility offers full cards, mini cards on the table with full cards in hand, or mini cards everywhere. Turning off Card decorations hides the large suits on full cards and dims the inverted rank and suit to 20% opacity. Run `npm run web:studio` to preview 24-, 36- and 52-card decks, custom ranks and suits. See [card design principles](./tools/card-studio/README.md).

Use [Фоны](./tools/card-studio/README.md#фоны) in Card Studio to preview patterns and photos with cards, adjust size and shading and get the asset path and catalog entry.

In Card Studio, open [Иконки](./tools/card-studio/README.md#иконки) to compare local SVG files in `tools/card-studio/icons/` with the existing designs.

In Card Studio, open **Звуки** (#sounds) and select **EN** for English. [Sound demos](./tools/card-studio/README.md#звуки) cover all 13 effects. Replace a WAV in `tools/card-studio/sounds/` and press **Replay**. Switch between **Studio** and **Game** to compare the local take with the original.

Required decisions open over the table and block the toolbar. A flag marks the leading bidder while bidding is open. By default a small card shows the exposed talon card during bidding. You can hide this hint in Game settings. At a two-player table its talon remains unknown. If your hand qualifies for a redeal, Enter requests it. Choose Continue anyway to keep the hand. The selected talon moves to the winning bidder and clears from the center. A visible bot talon can be reviewed briefly. During exchange, cards received from the talon carry a Talon badge. Select a card and choose a recipient, or use Transfer card or Enter for a random remaining recipient. Activate an assigned card to show Undo transfer. Cards move together once all recipients have a card, then the contract dialog can open. Round history, game rules, settings and keyboard help pause local automation while open.

In Game, Highlight marriages is on by default and marks king–queen pairs in your hand as soon as the cards are dealt. During exchange, the hints reflect the cards you are keeping. On the table, a badge marks the card used to declare a marriage until the trick is collected. A game with penalties and either DangerZone or bidding bluff locks this setting off for that game.

Choose **Start with guidance** for one game or turn on **Training mode** in Game settings. Each phase has a short introduction, with tips alongside decisions. Your own bolt or spent banana pauses play for an explanation.

**Round history** shows each round, including the one in progress. Expand a deal to review bids, exchanges, contracts, marriages, tricks and scoring events. Penalties, bolts and spent bananas stay visible even for cancelled deals. All scores use the same typography. A highlighted background marks your contracts and alerts. The dealer has a dotted gold outline at the table. Round results outline your seat in dotted gold when you deal and in the theme colour otherwise. The log stays available in memory through the results and menu until you start another game, reload or close the page. The archive retains round results, score changes and final standings.

During play, the contract meter and the points left to reach the target follow the animated round score. Round results animate each score to its confirmed total and highlight the contract, bolts and barrel changes. Table penalties briefly mark the affected player's score, and the final screen highlights the winner. Reduce motion shows the exact values immediately. The next deal, game history and archive are available as soon as the result is recorded.

With the web and studio servers running, `npm run test:web:browser` checks the responsive layout, settings, mouse and touch interaction and persistent personal backgrounds in Chromium, including browser restart and storage failures. Pass `-- full` for complete keyboard-driven games at all three table sizes or `-- motion` to repeat them with reduced motion. The script uses a separately installed Playwright and Chromium. If Playwright is installed outside the project, set `THOUSAND_PLAYWRIGHT` to its `index.mjs` path.

With the static preview running, use `npm run test:web:performance -- 32` in another terminal. The [Chromium check](./scripts/check-web-performance.mjs) alternates completed and interrupted deals, measures frame intervals and heap use, and checks that muting releases the audio buffers. Both browser scripts accept `THOUSAND_BROWSER_URL` including the trailing slash to test a deployed build.

### How a game works

At tables of three or four, three players take part in each deal. At a four-player table the dealer sits out and scores from the original talon. Each active player gets seven cards. Bidding starts at 100. The winner takes the three-card talon, gives one card to each opponent and sets a contract. Eight tricks follow. Cards are worth 120 points in total, and declared marriages earn bonuses.

At a two-player table, each player receives ten cards and there are two face-down talons of two cards each. The auction winner chooses one blindly and gives one card to the opponent. Eleven two-card tricks follow. The winner of the last trick also earns the card points of the remaining talon, without marriage bonuses. The same bidding limits and barrel rules apply. [Two-player rules](./RULES.md#21-игра-вдвоём-с-двумя-прикупами).

The final contract cannot be lower than the winning bid, even if a marriage is lost during the exchange. The player remains responsible for fulfilling the contract; losing a marriage is not a penalty.

At 880 a player enters the *barrel*. They can still bid below 120, but their final contract must be at least 120 and at least their winning bid. They have three attempts to win the auction and fulfil the contract in the same deal. [Rules v1.5 and a worked deal (in Russian)](./RULES.md#пример-одной-раздачи)

### What works today

The engine plays a full game from the first deal through victory on the barrel. The automated suite covers individual rules, rejected actions, scoring boundaries and complete games at all three table sizes.

- `createGame()` initializes two, three or four players at round zero in `WAITING`. Scores start at zero, hands are empty, and the first dealer is chosen at random.
- `startRound()` shuffles the deck and assigns the cutter. After scoring, the next player deals. `cutDeck()` handles retries and penalties, and preserves the cut order after revealing the bottom card. In a two-player game, `dealRound()` shuffles only the four remaining cards after dealing the hands.
- At tables of two, three or four, `dealRound()` assigns hands and the talon (two talons for two players). A player may request a redeal on hand-based grounds (including fewer than 14 points in a seven-card hand or fewer than 28 in a ten-card hand). `startBidding()` opens at 100, `raiseBid()` advances the auction, `passBid()` passes and finishes the auction when one bidder remains, and `challengeBid()` checks the latest raise above 120 when bluffing and penalties are enabled. An unsupported bid is capped at 320. A confirmed bluff penalizes the bidder and restarts the deal with the next dealer.
- The winner uses `takeTalon()` to take the talon or choose one of two in a two-player game. `getVisibleTalon()` applies the auction’s visibility rule or the `alwaysRevealTalon` setting. At a four-player table, the engine saves the original talon value for the dealer’s later scoring.
- With redeals enabled, the winner can use `requestTalonRedeal()` after taking a talon worth fewer than five card points. If play continues, the winner uses `exchangeCards()` to give one card to each active opponent and advance to `CONTRACT`.
- `getMinContract()` and `getMaxContract()` determine the final contract range after the exchange, including the barrel minimum and the winning bid. `canDeclareContract()` validates the amount in steps of five; `declareContract()` stores it separately from the auction bid and advances to `PLAYING`, with the winner leading the first trick. `canResignContract()` and `resignContract()` allow resignation before the first card is played, except on the barrel. Resignation moves the deal to `SCORING` without playing tricks.
- With `createGameRules({ enableBananas: true })`, each player starts with three bananas. A successful redeal request based on either the hand or the talon spends one banana. The option is off by default. [Redeal rules (in Russian)](./RULES.md#41-бананы)
- `getPlayerLegalMoves()` and `canPlayCard()` check moves against the current game state. `canDeclareMarriageOnPlay()` checks the right to declare a marriage, and `playCard()` applies the move, updates trump and marriage points when applicable, and completes tricks. The last trick moves the deal to `SCORING`; in a two-player game its winner also receives the remaining talon's card points.
- With both `enablePenalties` and `enableDangerZone` enabled, an illegal attempt to play a card from the current active player's own hand incurs a standard penalty, cancels the deal and passes the deal to the next dealer. Ordinary illegal moves are rejected without scoring; network replay and stale-command protection belong to the future multiplayer layer.
- `calculateRoundScores()` computes contract success or failure from unrounded points, opponent and resignation payouts, the four-player dealer's original talon value, rounding, bolts and exact ±555 score resets. It does not modify the game state.
- `resolveBarrel()` resolves entry, attempts, displacement, simultaneous entry and victory using the calculated results of all players. `scoreRound()` commits the final scores and counters once, stores `roundResult`, and moves the game to `FINISHED` if someone wins. Otherwise `startRound()` can begin the next deal only after the result has been recorded.

After the last trick or `resignContract()`, call `scoreRound(game)` explicitly while the game is in `SCORING`. It returns the result and stores an independent copy in `game.roundResult` until the next `startRound(game)`.

### Running the checks

Use Node.js 24 or later. The tests use Node’s built-in test runner. The [CLI tests](./tests/cli.test.mjs) cover menu navigation, EOF, talon visibility and full deals at all three table sizes.

```sh
npm ci
npm run typecheck
npm test
npm run simulate -- 1 10
```

The last command plays ten games at each table size, starting with seed 1. To replay a failing seed, pass that seed and a game count of 1. The simulator drives the public game actions and checks the deck, trick points, round scoring and victory. For deterministic deals in your own tests, pass a function returning numbers in `[0, 1)` as the third argument to `createGame()`. The generator belongs to that game instance and is kept outside its serializable state. [Tests](./tests) · [Simulator](./scripts/simulate.mjs)

Run `npm run simulate:bots -- 1 10` for a tournament of all 13 characters. Every pair meets at each table size and rotates through the seats. Each seed runs 156 two-player, 78 three-player and 52 four-player games (2,860 games for ten seeds). The JSON report includes wins, contracts, challenges, score changes and hand evaluation errors for every profile. Use `npm run evaluate:bots -- 1 10` to compare policies with one seat changed per replay. The optional third argument sets the maximum scored deals per match (default 200). Games reaching this limit without a winner are counted separately. Decks and decisions use independent deterministic streams. [Tournament](./scripts/simulate-bots.mjs) · [Strategy evaluation](./scripts/evaluate-strategies.mjs)

### Computer opponents

The computer opponent module introduces 13 permanent
zodiac-inspired characters, each with individual difficulty,
risk and bluff characteristics.

The module separates player observation, decision-making
strategies and game action execution.

The mathematical models, heuristic weights, personality
coefficients and strategy architecture are documented in
[BOTS.md](./BOTS.md).

The CLI and browser use the same opponent profiles, strategies and rules engine.

### Development Roadmap

| Version | Milestone | Description | Status |
|---|---|---|---|
| v0.1.0 | Game Engine | TypeScript engine, game rules, tests and simulations | [Released](https://github.com/egsmrnv/thousand/releases/tag/v0.1.0) |
| v0.2.0 | Console Edition | CLI, Hot Seat multiplayer, English and Russian localization | [Released](https://github.com/egsmrnv/thousand/releases/tag/v0.2.0) |
| v0.3.0 | Computer Opponents | Computer players, decision algorithms, strategies and difficulty levels | [Released](https://github.com/egsmrnv/thousand/releases/tag/v0.3.0) |
| v0.4.0 | Browser Edition | React-based browser client and interactive game interface | [Released](https://github.com/egsmrnv/thousand/releases/tag/v0.4.0) |
| v0.5.0 | Visual Design | Final card and table design, interface, accessibility, preferences, game history, illustrated guide and event support for future effects | [Released](https://github.com/egsmrnv/thousand/releases/tag/v0.5.0) |
| v0.6.0 | Animations & Audio | Animate game actions and add sound effects | [Released](https://github.com/egsmrnv/thousand/releases/tag/v0.6.0) |
| v0.7.0 | Multiplayer | [WebSocket rooms for 2–4 signed-in players on Wi-Fi, durable move acknowledgements and recovery, account statistics, email and Yandex ID setup, persistent personal and host-controlled shared backgrounds](./MULTIPLAYER.md) | LAN prototype and [VPS pilot setup](./deploy/README.md) |
| v0.9.0 | Beta | Comprehensive testing, optimization and bug fixes | Planned |
| v1.0.0 | Release | First stable public release | Planned |

The roadmap reflects the current development priorities
and may evolve as the project progresses.

### Where to work

The architecture guide traces a move from the interface to the engine, explains who owns the game state, and shows how to connect another client. [Architecture guide (in Russian)](./SCHEME.md) · [Local profile and archive](./src/web/game/archive.ts) · [Multiplayer](./MULTIPLAYER.md) · [Local server](./src/server/rooms.ts) · [Protocol](./src/multiplayer/protocol.ts)

Game rules live in [src/engine](./src/engine). The [CLI controller](./src/cli/game.ts) dispatches game phases to their handlers. The [Hot Seat screen](./src/cli/hotseat.ts) handles terminal handoffs. [render.ts](./src/cli/render.ts) draws the table and cards, and [results.ts](./src/cli/results.ts) displays round scores and the game winner. The [language catalogs](./src/cli/locales) contain the CLI messages and card labels. Clients and the simulator access the engine through one public entry point. From a module in this project:

```ts
import { createGame, startRound } from "thousand-game";

const game = createGame(3);
startRound(game);
```

The package name resolves to [src/engine/index.ts](./src/engine/index.ts), which exports game actions, queries, settings, constants and types. Within the engine, modules import their dependencies directly.

| Module | What belongs here |
| --- | --- |
| [constants.ts](./src/engine/constants.ts) | Suits, ranks, card and marriage values, phases and fixed thresholds. |
| [settings.ts](./src/engine/settings.ts) | House rules, defaults and per-game overrides (`createGameRules`). |
| [types.ts](./src/engine/types.ts) | Shared types such as `Card`, `PlayedCard` and `GameState`. |
| [state.ts](./src/engine/state.ts) | Active players, score reset, standard penalties and restarting a cancelled round. |
| [engine.ts](./src/engine/engine.ts) | Game initialization, starting a round, cutting, dealing, hand-based redeals and protection against skipping scoring. |
| [cards.ts](./src/engine/cards.ts) | Card points and combinations in a hand. `findMarriages()` finds king–queen pairs. |
| [deck.ts](./src/engine/deck.ts) | Create, validate, shuffle and deal a deck. `dealCards()` returns hands and one or two talons. |
| [bidding.ts](./src/engine/bidding.ts) | Bid limits, opening and finishing the auction, raising, passing and challenging bids. |
| [exchange.ts](./src/engine/exchange.ts) | Taking and showing the selected talon, weak-talon redeals and exchanging cards. |
| [contract.ts](./src/engine/contract.ts) | Final contract limits, validation, declaration and resignation. |
| [tricks.ts](./src/engine/tricks.ts) | Legal moves, card play, marriage declarations, trick completion and DangerZone. |
| [scoring.ts](./src/engine/scoring.ts) | Rounding, contract results, resignation, dealer points, bolts, score reset and one-time recording of round results. |
| [barrel.ts](./src/engine/barrel.ts) | Barrel entry, attempts, displacement, simultaneous entry and victory resolution. |
| [Bot exchange strategy](./src/bots/strategies/exchange.ts) | Exhaustive evaluation of card exchanges and strategic talon redeals. |
| [Bot contract strategy](./src/bots/strategies/contract.ts) | Final contract planning, barrel-aware decisions and resignation assessment. |
| [Bot trick strategy](./src/bots/strategies/tricks.ts) | Heuristic card play, trick security, marriage preservation and contract-aware decisions. |
| [Card memory](./src/bots/memory.ts) | Played card tracking, void suit inference and known card ownership for advanced opponents. |

[Rules and reference scenarios](./RULES.md#18-контрольные-сценарии) give the expected results for individual plays and deals.

### Author

[Egor Smirnov (egsmrnv)](https://egsmrnv.com)

### License

All rights reserved. See [LICENSE](./LICENSE) for details.

## Русская версия

«Тысяча» — самостоятельный хобби-проект по разработке и дизайну браузерной карточной игры. Движок на TypeScript поддерживает столы на двух, трёх и четырёх игроков и договорные правила. В консольной версии можно сыграть полную партию за одним терминалом. Интерфейс доступен на русском и английском языках.

[Правила игры](./RULES.md) · [Боты](./BOTS.md)

### Как сыграть в терминале

Выполните из корня проекта на Node.js 24 или новее.

```sh
npm ci
npm run cli
```

При запуске интерфейс на английском. Чтобы перейти на русский, в главном меню выберите **3. Переключить на русский**. Повторное нажатие **3** в главном меню вернёт английский. Выбранный язык действует до выхода из приложения.

Для игры одному выберите **4. Игра против компьютера**. Можно выбрать до трёх соперников вручную или доверить выбор программе. Для Hot Seat выберите **1. Новая партия** и стол на 2, 3 или 4 игроков. Договорные правила можно заранее изменить в **2. Настройки игры**. Они действуют для новых партий до выхода из приложения. В игровом меню `0` завершает партию, в главном меню — закрывает клиент. Конец ввода (Ctrl+D на пустой строке в macOS или Linux) также закрывает клиент.

Передайте терминал указанному игроку. Он нажимает Enter и видит свою руку. Чтобы проверить передачу после открытого прикупа, включите **Всегда показывать прикуп**, начните партию вдвоём и спасуйте на первой ставке. Когда оба игрока увидят выбранный прикуп, нажмите Enter. На следующем экране должно появиться имя победителя торгов. Его рука откроется после того, как он получит терминал и сам нажмёт Enter.

### Игровой стол в браузере

Выполните `npm ci` и `npm run web`, затем откройте локальный адрес из терминала. В браузере можно сыграть полную партию с компьютером за столом на двоих, троих или четверых. По умолчанию выбраны четыре игрока. На экране настройки видно, кому раздают карты, сколько прикупов и пропускает ли сдающий розыгрыш.

**Игра по Wi-Fi.** Запустите `npm run lan`, откройте `http://localhost:8080/` и нажмите **Войти**. Выберите «Игра по сети», укажите 2–4 игрока и отправьте HTTPS-ссылку друзьям в той же доверенной сети Wi-Fi. Каждому нужен свой аккаунт с ником. Устройство должно доверять сертификату сервера. Партия начинается после заполнения стола. Вкладка сама вернётся за стол после обрыва или перезапуска сервера. Для всех отключившихся игроков показан общий отсчёт на 30 минут. На другом устройстве войдите в тот же аккаунт и нажмите [«Вернуться за стол»](./MULTIPLAYER.md#возврат-за-стол) в профиле. Предыдущая вкладка отключится. Временный журнал хранится в SQLite. Для [автономной игры](./MULTIPLAYER.md#автономная-игра) запустите `THOUSAND_OFFLINE=1 npm run lan`. На одном компьютере используйте `npm run web` и разные профили браузера. До настройки SMTP код регистрации попадает в тестовый файл. Для входа с Яндекс ID нужны ключи приложения. [Инструкция и сертификаты](./MULTIPLAYER.md) · [Настройки сервера](./.env.example)

Откройте **Настройки → Оформление → Личный фон → Выбрать файл** и выберите JPG, PNG или WebP до 8 МБ и 32 Мп. Обработанная картинка и выбранный фон сохраняются в IndexedDB в этом браузере и для этого адреса сайта, отдельно для гостя и каждого аккаунта. Изображение можно просмотреть, заменить или удалить, выбрать обычное сукно или встроенный узор. Если браузер не сможет сохранить картинку, она останется доступна в текущей сессии, а настройки покажут предупреждение.

Главное меню использует тот же личный фон стола с мягким осветлением или затемнением области элементов управления в зависимости от темы.

Во время сетевой партии откройте [Настройки → Оформление → Фон стола](./MULTIPLAYER.md#как-поменять-фон-во-время-партии). Хост может разрешить другим игрокам выбирать фон. Выберите узор или фото для стола. После предпросмотра нажмите «Применить для всех». Пока общий фон виден, он имеет приоритет. Участники могут скрыть его у себя, а после выхода из комнаты автоматически вернётся личное оформление. При перезапуске сервера общий фон и разрешение сбрасываются. Полученные от комнаты изображения не попадают в личное хранилище.

Команда `npm run build:web` создаёт статическую сборку Browser Edition в `src/web/dist`. Запустите `npm run preview:web` и откройте `http://localhost:4173/`. В этой сборке доступны одиночная игра и локальная история. В серверном прототипе v0.7.0 доступны комнаты по Wi-Fi и отдельная конфигурация для [закрытого теста на VPS](./deploy/README.md) с HTTPS и WebSocket. [Конфигурация Vite](./src/web/vite.config.ts) выносит React и React DOM в отдельный файл, который браузер может использовать из кэша при обновлении игры.

В исходном HTML заголовок, описание и метаданные предпросмотра заданы на английском. При выборе русского языка вкладка и локализуемые метаданные обновляются. Поисковые роботы и сервисы предпросмотра могут читать только исходный HTML. Вкладка использует фирменный знак в SVG, экран «Домой» и предпросмотр — его PNG-версию. В меню показаны основной SVG-логотип и две случайные карты разных цветов с шансом на марьяж. Сборка с относительной базой сохраняет переносимость этих путей. Canonical, `og:url`, robots.txt и sitemap.xml зависят от публичного адреса размещения. [Метаданные HTML](./src/web/index.html)

Стол помещается в экран в портретной и альбомной ориентации. Настройки, подготовка партии и итоги прокручиваются внутри своих окон. Общий счёт, очки раздачи, взятки и статус собраны в карточке игрока. Золотой значок карт отмечает сдающего. В карточке заказчика видны набранные за раздачу очки, размер заказа и сколько ещё нужно набрать. Галочка отмечает достижение цели. Действия ботов видны над соответствующими игроками. В итогах раздачи отмечен сдающий, а результат заказа показан в карточке заказчика. Козырь виден рядом с текущей взяткой. Действия начала партии, проверки руки и получения прикупа находятся в центре. Чтобы сыграть карту, выберите её и подтвердите ход кнопкой над рукой. Активный DangerZone отмечен предупреждающей плашкой. Перемешивание и снятие колоды сопровождаются анимацией. Панель снятия показывает отдельные счётчики валетов и девяток и результат, включая штраф и нового сдающего. При повторном перемешивании открытая карта отмечена как результат предыдущего снятия. Пока колоду снимает бот, над его местом виден статус действия.

В главном меню откройте **Правила игры**. Иллюстрированное руководство ведёт от раздачи до победы на бочке. В главе **Тактика и советы** показано, как подготовить марьяж, сберечь старшие карты и оценить заказ. Выберите игру вчетвером, втроём или вдвоём, чтобы увидеть примеры для своего стола. Выбор действует только в руководстве. Шестерёнка отмечает договорные правила и их стандартные значения.

В главном меню ↑ и ↓ перемещают фокус, а Enter открывает выбранный пункт. Сочетания по контекстам перечислены в разделе **Клавиатура**. При включённых буквенных сочетаниях S открывает настройки, а H за столом открывает справку по клавиатуре. В руке Shift + ←/→ переводит фокус к крайней доступной карте. Enter на выбранной карте разыгрывает её и объявляет марьяж, если он доступен. Чтобы сыграть без объявления, нажмите P при включённых буквенных сочетаниях или выберите **Только сыграть карту**.

Браузер сохраняет оформление, язык, громкость, скорость, настройки доступности, число игроков по умолчанию и правила для новых партий. Язык, оформление, скорость и доступность можно менять во время игры. Есть сброс отдельного раздела и всех настроек. Буквенные сочетания и подписи на кнопках можно отключить отдельно. В «Доступности» можно выбрать размер текста 100%, 115% или 130%. Размер карт от него не зависит. **Уменьшение движения** отключает только игровые анимации или всё необязательное движение. Системное предпочтение применяется поверх сохранённого выбора. Пропущенные эффекты не добавляют задержку, а на просмотр результатов остаётся время.

В разделе **«Звук»** можно отключить эффекты или выбрать громкость 30%, 60% (по умолчанию) и 100%. У звуков интерфейса, карт и сигналов марьяжей и итогов есть отдельные выключатели и ползунки от 0 до 100%. Начальный уровень каждой группы — 40%. Сохранённые уровни остаются прежними. Тасовка, снятие, раздача и ход картой звучат тише и в игре, и при прослушивании. Кнопки под ползунками позволяют прослушать каждый из 13 эффектов с выбранной громкостью ещё до начала партии. Звуки интерфейса загружаются заранее. Если браузер блокирует звук в новой вкладке, щёлкните по странице или нажмите Tab. При наведении на кнопку или вариант настройки появляется обводка и звучит тихий тик. При нажатии на кнопку меняется её фон. У доступных карт в руке свой звук наведения. Оба звука и щелчок выбора регулируются ползунком «Звуки интерфейса». У снятия колоды есть отдельный звук. Свой и чужой марьяжи звучат по-разному. Выполненный заказ означает успех для заказчика, сорванный заказ или роспись — для защитников. Пропускающий сдающий не слышит сигнал итога раздачи. В конце партии звучит только её результат.

Егор Смирнов (egsmrnv) подготовил для Thousand все [13 звуков](./src/web/audio/game-sounds.ts). В наборе три звука интерфейса, четыре звука карт, два сигнала марьяжей и четыре сигнала итогов раздачи и партии.

Пункт **Продолжить партию** доступен, пока открытая страница хранит незавершённую сессию. Нажмите **Войти** в главном меню до начала игры. Нажмите на свой ник или откройте **История и статистика**, чтобы увидеть результаты аккаунта. Доступны фильтры **Все**, **С ботами** и **По сети**. Здесь видны победы, суммарный счёт завершённых партий с учётом минусов, прикупы, выполненные заказы и лучший из них. Для новых партий также доступны взятки, очки за розыгрыш, полученные и объявленные марьяжи по мастям, а при включённом правиле и тузовые. Гостевые партии с ботами и старые итоги остаются в отдельном архиве браузера. Очистка данных сайта удалит гостевой архив. [Результаты аккаунта](./src/server/results.ts) хранятся в SQLite на локальном сервере. При раздаче карты по очереди летят активным игрокам, а последние рубашки сразу образуют прикуп. Ваши карты открываются по мере прибытия. Проверка руки доступна после показа раздачи. Подсказка над рукой различает передачу карт соперникам, первый ход и ответ во взятку. Сыгранные карты перемещаются на стол, а завершённая взятка собирается у победителя. После последней взятки вдвоём открывается остаток прикупа и перемещается к тому же игроку. Объявление марьяжа подсвечивает сыгранную карту и её бонус. При смене козыря выделяются новая масть и её владелец. Длительность эффектов зависит от скорости игры. При уменьшенном движении розданные руки сразу показаны полностью. [Архитектура и границы доверия](./SCHEME.md)

Игровой стол и [конструктор карт](./tools/card-studio) используют общий [PlayingCard](./src/web/PlayingCard.tsx), авторские SVG-масти и шрифт Outfit. В «Оформлении» можно выбрать смешанные масти, только обводку или только заливку. Лицевые стороны карт и рубашки слегка тонируются в цвет сукна. «Паттерн на рубашке» включён по умолчанию и меняет цвет по теме колоды. Отключите его для однотонных рубашек. В «Доступности» выбирается формат карт — везде обычные, мини на столе и обычные в руке или везде мини. Если отключить «Декоративные элементы», крупные масти на обычных картах скроются, а непрозрачность перевёрнутых ранга и масти снизится до 20%. Команда `npm run web:studio` запускает конструктор с колодами на 24, 36 и 52 карты и произвольными рангами и мастями. Подробнее о [дизайне карт](./tools/card-studio/README.md).

На вкладке [«Фоны»](./tools/card-studio/README.md#фоны) можно примерить узор или фотографию с картами, настроить масштаб и затемнение, получить путь к файлу и строку для каталога.

На вкладке [«Иконки»](./tools/card-studio/README.md#иконки) можно скопировать имена SVG и сравнить рисунки из `tools/card-studio/icons/` с исходными.

На вкладке [«Звуки»](./tools/card-studio/README.md#звуки) можно проверить все 13 эффектов в действии. Замените WAV в `tools/card-studio/sounds/` и нажмите «Повторить». Переключатель «Студия / Игра» позволяет сравнить запись с оригиналом.

Обязательные решения открываются поверх стола и блокируют верхнюю панель. Во время торгов флаг отмечает лидера. Миниатюру карты со снятия можно скрыть в настройках игры. По умолчанию она видна на торгах. Вдвоём её прикуп остаётся неизвестным. Если доступна пересдача, Enter запрашивает её. Чтобы оставить руку, выберите «Всё равно продолжить». Выбранный прикуп летит к победителю торгов и исчезает из центра. Открытый прикуп бота можно ненадолго посмотреть. При обмене полученные карты отмечены плашкой «Прикуп». Выберите карту и получателя либо нажмите «Передать карту» или Enter, чтобы выбрать получателя случайно. Нажмите на назначенную карту, чтобы открыть действие «Отменить передачу». Когда карты назначены всем получателям, они летят одновременно, затем открывается заказ. История раздач, правила игры, настройки и справка приостанавливают локальные автоматические действия.

Выберите **«Начать с обучением»** на одну партию или включите **«Режим обучения»** в настройках игры. При первом знакомстве с этапом появится объяснение, при выборе действия — подсказка. При получении болта или трате банана игра остановится для пояснения.

В **«Истории раздач»** видна и текущая раздача. Раскройте раскладку, чтобы посмотреть ход торгов, обмен, заказ, марьяжи, взятки и начисления. Штрафы, болты и расходы бананов видны сразу, в том числе у отменённых раскладок. Счёт всех игроков оформлен одинаково. Фон отмечает ваши заказы и предупреждения. За столом сдающего выделяет золотая точечная обводка. В итогах раздачи рамка вашего места золотая точечная, когда вы сдаёте, в остальных случаях она цвета темы. Журнал остаётся в памяти и доступен в итогах и через меню до начала другой партии, перезагрузки или закрытия страницы. В архиве сохраняются итоги раздач, изменения счёта и результаты партии.

Во время розыгрыша шкала заказа и подсказка об оставшихся очках меняются синхронно со счётом раздачи. В итогах раздачи счёт каждого игрока меняется до подтверждённого значения. Результат заказа, болты и события бочки выделяются. Штраф за столом подсвечивает счёт игрока, а итоговый экран выделяет победителя. При уменьшенном движении точные значения видны сразу. Следующая раздача, история и архив доступны сразу после записи результата.

В разделе «Игра» настройка «Подсвечивать марьяжи» по умолчанию включена. Она отмечает короля и даму одной масти сразу после раздачи. При обмене подсказки учитывают карты, которые остаются у вас. На столе плашка отмечает карту, которой объявили марьяж, до сбора взятки. Если в партии включены штрафы и действует DangerZone или блеф в торгах, подсветка отключается до конца партии.

При запущенных игровом сервере и конструкторе команда `npm run test:web:browser` проверяет раскладку, настройки, мышь, касания и сохранение личных фонов в Chromium, включая перезапуск браузера и ошибки хранилища. Аргумент `-- full` запускает полные партии с клавиатуры для трёх размеров стола, а `-- motion` повторяет их с уменьшенным движением. Для скрипта нужны отдельно установленные Playwright и Chromium. Если Playwright установлен вне проекта, укажите путь к его `index.mjs` в `THOUSAND_PLAYWRIGHT`.

При запущенном предпросмотре статической сборки выполните в другом терминале `npm run test:web:performance -- 32`. [Проверка в Chromium](./scripts/check-web-performance.mjs) чередует полные и прерванные раздачи, измеряет интервалы между кадрами и объём памяти JavaScript, проверяет освобождение аудиобуферов при выключении звука. Для проверки сборки по другому адресу оба браузерных скрипта принимают `THOUSAND_BROWSER_URL` с завершающим слешем.

### Как проходит партия

За столом на трёх или четырёх человек в каждой раздаче играют трое. За столом на четверых сдающий пропускает розыгрыш и получает очки за исходный прикуп. Каждому активному игроку раздают по семь карт. Торги начинаются со 100. Победитель забирает три карты прикупа, отдаёт по одной каждому сопернику и объявляет заказ. Затем играют восемь взяток. Карты в сумме стоят 120 очков, а объявленные марьяжи приносят бонусы.

Вдвоём каждому раздают по десять карт, а ещё четыре карты образуют два закрытых прикупа по две карты. Победитель торгов выбирает один вслепую и отдаёт одну карту сопернику. Играют одиннадцать взяток по две карты. Победитель последней взятки дополнительно получает карточные очки оставшегося прикупа без бонусов за марьяжи. Лимиты ставок и правила бочки прежние. [Правила игры вдвоём](./RULES.md#21-игра-вдвоём-с-двумя-прикупами).

Окончательный заказ не может быть меньше выигранной ставки, даже если при обмене игрок потерял марьяж. Игрок сам отвечает за выполнение заказа; штраф за потерю марьяжа не начисляется.

При достижении 880 игрок попадает на бочку. Он может торговаться ниже 120, но окончательный заказ должен быть не ниже 120 и не ниже выигранной ставки. Есть три попытки, чтобы выиграть торги и выполнить заказ в той же раздаче. [Правила v1.5 и пример раздачи](./RULES.md#пример-одной-раздачи)

### Что уже работает

Движок проводит партию от первой сдачи до победы на бочке. Автоматические тесты проверяют отдельные правила, отклонение недопустимых действий, границы начисления очков и полные партии для всех трёх размеров стола.

- `createGame()` создаёт двух, трёх или четырёх игроков в фазе `WAITING`. Номер раздачи и очки равны нулю, руки пусты. Первый сдающий выбирается случайно.
- `startRound()` перемешивает колоду и назначает снимающего. После подсчёта очков сдаёт следующий игрок. `cutDeck()` обрабатывает повторные снятия и штрафы, а после успешного показа нижней карты сохраняет порядок колоды. Только при игре вдвоём перемешиваются четыре карты для прикупов.
- Вдвоём, втроём и вчетвером `dealRound()` раздаёт руки и прикуп (вдвоём — два прикупа). Игрок может запросить пересдачу по своей руке (в том числе при менее 14 очках в семикарточной руке или менее 28 в десятикарточной). `startBidding()` открывает торги со 100, `raiseBid()` повышает ставку, `passBid()` обрабатывает пас и завершает торги, когда остаётся один участник. При включённых блефе и штрафах соперник может оспорить последнее повышение выше 120 через `challengeBid()`. Необоснованная ставка ограничена 320 очками. Подтверждённый блеф ведёт к штрафу и новой сдаче со следующим сдающим.
- Победитель торгов получает прикуп через `takeTalon()`, а вдвоём выбирает один из двух. `getVisibleTalon()` учитывает ход торгов и настройку `alwaysRevealTalon`. Вчетвером движок сохраняет исходную стоимость прикупа для последующего начисления сдающему.
- При включённых пересдачах победитель может вызвать `requestTalonRedeal()` после получения прикупа стоимостью меньше пяти карточных очков. Если раздача продолжается, победитель передаёт по одной карте каждому активному сопернику через `exchangeCards()`. Движок переходит в `CONTRACT`.
- `getMinContract()` и `getMaxContract()` определяют границы окончательного заказа после обмена с учётом бочки и выигранной ставки. `canDeclareContract()` проверяет заказ, кратный пяти; `declareContract()` сохраняет его отдельно от ставки торгов и переводит игру в `PLAYING`, оставляя первый ход заказчику. `canResignContract()` и `resignContract()` разрешают роспись до первого сыгранного хода, кроме заказчика на бочке. Роспись переводит раздачу в `SCORING` без розыгрыша взяток.
- При `createGameRules({ enableBananas: true })` у каждого игрока по три банана на партию. Успешная пересдача по руке или прикупу расходует один банан. По умолчанию опция выключена. [Правила пересдачи](./RULES.md#41-бананы)
- `getPlayerLegalMoves()` и `canPlayCard()` проверяют допустимость хода с учётом состояния партии. `canDeclareMarriageOnPlay()` проверяет право объявить марьяж, а `playCard()` выполняет ход, при необходимости обновляет козырь и очки за марьяж, завершает взятки. После последней взятки раздача переходит в `SCORING`; вдвоём её победитель также получает карточные очки оставшегося прикупа.
- При включённых `enablePenalties` и `enableDangerZone` попытка текущего активного игрока сыграть недопустимую карту из собственной руки ведёт к обычному штрафу, отмене раздачи и смене сдающего. В обычном режиме недопустимый ход блокируется без начислений. Защита от повторных и устаревших сетевых команд относится к будущему мультиплееру.
- `calculateRoundScores()` рассчитывает выполнение контракта по неокруглённым очкам, начисления соперникам, выплаты при росписи, очки исходного прикупа сдающему вчетвером, округление, болты и самосвал при точном попадании в ±555. Состояние партии при этом не изменяется.
- `resolveBarrel()` обрабатывает вход на бочку, попытки, вытеснение, одновременное попадание и победу по результатам всех игроков. `scoreRound()` однократно записывает итоговые очки и счётчики, сохраняет `roundResult` и при победе переводит партию в `FINISHED`. В остальных случаях `startRound()` разрешает начать следующую раздачу только после записи результата.

После последней взятки или `resignContract()` в фазе `SCORING` нужно явно вызвать `scoreRound(game)`. Функция возвращает итог раздачи и сохраняет его независимую копию в `game.roundResult` до следующего вызова `startRound(game)`.

### Проверка движка и CLI

Нужен Node.js 24 или новее. Для тестов используется встроенный модуль Node.js. [Тесты CLI](./tests/cli.test.mjs) проверяют меню, конец ввода, видимость прикупа и полные раздачи для всех трёх размеров стола.

```sh
npm ci
npm run typecheck
npm test
npm run simulate -- 1 10
```

Последняя команда играет по десять партий за столами на двоих, троих и четверых, начиная с seed 1. Для повтора сбоя передайте его seed и число партий 1. Симулятор вызывает игровые команды и проверяет состав колоды, очки взяток, запись результатов и победу. Для повторяемых раздач в собственном тесте передайте в `createGame()` третьим аргументом генератор чисел из диапазона `[0, 1)`. Генератор привязан к экземпляру партии и хранится вне сериализуемого состояния. [Тесты](./tests) · [Симулятор](./scripts/simulate.mjs)

Команда `npm run simulate:bots -- 1 10` проводит турнир всех 13 персонажей. Каждая пара встречается за каждым размером стола, а соперники меняются местами. На один seed приходятся 156 партий вдвоём, 78 втроём и 52 вчетвером (2 860 партий для десяти seed). В JSON по каждому профилю доступны победы, заказы, оспаривания, изменения счёта и ошибки прогноза руки. Команда `npm run evaluate:bots -- 1 10` сравнивает алгоритмы, меняя стратегию одного места в повторной партии. Третий аргумент задаёт предел записанных раздач на партию (по умолчанию 200). Партии, дошедшие до него без победителя, учитываются отдельно. Колода и решения используют отдельные воспроизводимые генераторы. [Турнир](./scripts/simulate-bots.mjs) · [Сравнение стратегий](./scripts/evaluate-strategies.mjs)

### Компьютерные соперники

Модуль компьютерных соперников предусматривает
13 постоянных персонажей, названных в честь знаков
зодиака, с индивидуальными характеристиками сложности,
риска и склонности к блефу.

Архитектура разделяет наблюдение за игровым состоянием,
принятие решений и выполнение игровых действий.

Математические модели, эвристические веса,
коэффициенты характера и алгоритмы принятия решений
описаны в [BOTS.md](./BOTS.md).

CLI и браузер используют общие профили, стратегии и движок правил.

### План разработки

| Версия | Этап | Описание | Статус |
|---|---|---|---|
| v0.1.0 | Game Engine | Движок на TypeScript, игровые правила, тесты и симуляции | [Выпущено](https://github.com/egsmrnv/thousand/releases/tag/v0.1.0) |
| v0.2.0 | Console Edition | CLI, локальная игра Hot Seat, русский и английский языки | [Выпущено](https://github.com/egsmrnv/thousand/releases/tag/v0.2.0) |
| v0.3.0 | Computer Opponents | Компьютерные соперники, алгоритмы принятия решений, стратегии и уровни сложности | [Выпущено](https://github.com/egsmrnv/thousand/releases/tag/v0.3.0) |
| v0.4.0 | Browser Edition | Браузерный клиент на React и интерактивный игровой интерфейс | [Выпущено](https://github.com/egsmrnv/thousand/releases/tag/v0.4.0) |
| v0.5.0 | Visual Design | Завершение оформления карт и стола, интерфейса, доступности, настроек, истории и иллюстрированного руководства. Подготовка событий для игровых эффектов | [Выпущено](https://github.com/egsmrnv/thousand/releases/tag/v0.5.0) |
| v0.6.0 | Animations & Audio | Анимации игровых действий и звуковое сопровождение | [Выпущено](https://github.com/egsmrnv/thousand/releases/tag/v0.6.0) |
| v0.7.0 | Multiplayer | [Комнаты WebSocket для 2–4 игроков с аккаунтами по Wi-Fi, подтверждение ходов и восстановление, статистика аккаунта, настройка почты и Яндекс ID, сохраняемые личные и общие фоны с разрешением хоста](./MULTIPLAYER.md) | Прототип для локальной сети и [настройки VPS](./deploy/README.md) |
| v0.9.0 | Beta | Комплексное тестирование, оптимизация и исправление ошибок | Запланировано |
| v1.0.0 | Release | Первая стабильная публичная версия | Запланировано |

План отражает текущие приоритеты разработки
и может изменяться по мере развития проекта.

### Файлы проекта

Архитектурная схема показывает, где хранится состояние партии, как ход человека или бота попадает в движок и как подключить другой интерфейс. [Схема проекта](./SCHEME.md) · [Локальный профиль и архив](./src/web/game/archive.ts) · [Сетевая игра](./MULTIPLAYER.md) · [Локальный сервер](./src/server/rooms.ts) · [Протокол](./src/multiplayer/protocol.ts)

Игровые правила находятся в [src/engine](./src/engine). [Контроллер CLI](./src/cli/game.ts) вызывает обработчик текущей фазы. [Экран Hot Seat](./src/cli/hotseat.ts) отвечает за передачу терминала. [render.ts](./src/cli/render.ts) выводит стол и карты, [results.ts](./src/cli/results.ts) — итог раздачи и победителя партии. [Языковые каталоги](./src/cli/locales) содержат тексты интерфейса и обозначения карт. Клиенты и симулятор обращаются к движку через единую точку входа. Пример для модуля внутри проекта:

```ts
import { createGame, startRound } from "thousand-game";

const game = createGame(3);
startRound(game);
```

Имя пакета ведёт в [src/engine/index.ts](./src/engine/index.ts). Оттуда доступны игровые команды, проверки, настройки, константы и типы. Внутри движка модули импортируют зависимости напрямую.

| Модуль | Что в нём искать |
| --- | --- |
| [constants.ts](./src/engine/constants.ts) | Масти, ранги, стоимость карт и марьяжей, фазы и фиксированные пороги. |
| [settings.ts](./src/engine/settings.ts) | Договорные правила, стандартные значения и настройки отдельной партии (`createGameRules`). |
| [types.ts](./src/engine/types.ts) | Общие типы, в том числе `Card`, `PlayedCard` и `GameState`. |
| [state.ts](./src/engine/state.ts) | Активные игроки, самосвал, стандартные штрафы и перезапуск отменённой раздачи. |
| [engine.ts](./src/engine/engine.ts) | Создание партии, начало раздачи, снятие, раздача карт, пересдача по руке и защита от пропуска подсчёта. |
| [cards.ts](./src/engine/cards.ts) | Карточные очки и комбинации в руке. Например, `findMarriages()` находит пары из короля и дамы. |
| [deck.ts](./src/engine/deck.ts) | Создание, проверка, перемешивание и раздача колоды. `dealCards()` возвращает руки и один или два прикупа. |
| [bidding.ts](./src/engine/bidding.ts) | Предел ставки, начало и завершение торгов, повышение, пас и оспаривание ставки. |
| [exchange.ts](./src/engine/exchange.ts) | Получение и показ выбранного прикупа, пересдача по слабому прикупу и обмен картами. |
| [contract.ts](./src/engine/contract.ts) | Границы окончательного заказа, проверка, объявление и роспись контракта. |
| [tricks.ts](./src/engine/tricks.ts) | Допустимые ходы, розыгрыш карт, объявление марьяжей, завершение взяток и DangerZone. |
| [scoring.ts](./src/engine/scoring.ts) | Округление, результаты контракта, роспись, очки сдающего, болты, самосвал и однократная запись итогов. |
| [barrel.ts](./src/engine/barrel.ts) | Вход на бочку, попытки, вытеснение, одновременное попадание и победа. |
| [Стратегия обмена](./src/bots/strategies/exchange.ts) | Перебор вариантов обмена, оценка передаваемых карт и пересдача по прикупу. |
| [Стратегия заказа](./src/bots/strategies/contract.ts) | Планирование окончательного заказа с учётом бочки, самосвала и росписи. |
| [Стратегия розыгрыша](./src/bots/strategies/tricks.ts) | Оценка полезности хода, надёжности взятки, сохранение марьяжей и учёт заказа. |
| [Память карт](./src/bots/memory.ts) | Запоминание сыгранных карт, определение отсутствующих мастей и известных владельцев карт. |

В [контрольных сценариях](./RULES.md#18-контрольные-сценарии) можно сверить ожидаемый результат хода или раздачи.

### Об авторе

[Егор Смирнов (egsmrnv)](https://egsmrnv.com)

### Лицензия

Все права защищены. Подробности — в [LICENSE](./LICENSE).
