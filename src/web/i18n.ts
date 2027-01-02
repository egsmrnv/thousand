import { GAME_PHASES } from "thousand-game";
import type { GamePhase, GameRules } from "thousand-game";
import { GUIDE_MESSAGES } from "./guide-messages.ts";

// ##############
// Browser localization.
// Локализация браузерного клиента.
// ##############

export type Language = "ru" | "en";

export const DEFAULT_LANGUAGE: Language = "en";

type LocalizedText = Readonly<Record<Language, string>>;

// ##############
// Browser translation catalog.
// Словарь браузерного клиента.
// ##############

export const MESSAGES = {
    // Common. / Общие строки.

    you: { ru: "Вы", en: "You" },
    player: { ru: "Игрок {number}", en: "Player {number}" },
    opponent: { ru: "Соперник", en: "Opponent" },
    back: { ru: "Назад", en: "Back" },
    next: { ru: "Далее", en: "Next" },
    continue: { ru: "Продолжить", en: "Continue" },
    skip: { ru: "Пропустить", en: "Skip" },
    points: { ru: "Очки", en: "Points" },
    seatRoundPoints: { ru: "За раздачу", en: "This round" },
    tricks: { ru: "Взятки", en: "Tricks" },
    round: { ru: "Раздача", en: "Round" },
    winner: { ru: "Победитель", en: "Winner" },
    winnerName: { ru: "Победитель: {name}", en: "Winner: {name}" },
    dealer: { ru: "Сдающий", en: "Dealer" },
    contractor: { ru: "Заказчик", en: "Contract player" },
    trickInitiative: { ru: "Игровая инициатива", en: "Trick initiative" },
    contract: { ru: "Заказ", en: "Contract" },
    contractProgress: { ru: "Прогресс заказа", en: "Contract progress" },
    contractPoints: { ru: "Набрано {points} из {amount}", en: "{points} of {amount} points" },
    contractRemaining: { ru: "Ещё {count}", en: "{count} left" },
    contractTargetReached: { ru: "✓ Набрано", en: "✓ Target reached" },
    result: { ru: "Результат", en: "Result" },
    gameTable: { ru: "Игровой стол", en: "Game table" },
    pageTitle: { ru: "Thousand — Карточная игра «Тысяча»", en: "Thousand — Classic Card Game" },
    pageDescription: {
        ru: "Играйте в Тысячу онлайн с компьютерными соперниками. Настраивайте правила, изучайте стратегии и играйте в классическую карточную игру прямо в браузере.",
        en: "Play Thousand against computer opponents, customize game rules, explore strategies and enjoy the classic card game in your browser."
    },
    pageImageAlt: { ru: "Фирменный знак Thousand", en: "Thousand brand mark" },

    // Menu. / Меню.

    mainMenu: { ru: "Главное меню", en: "Main menu" },
    gameMenu: { ru: "Игровое меню", en: "Game menu" },
    localDuel: { ru: "Игра по сети", en: "Multiplayer" },
    duelYourTurn: { ru: "Ваш ход", en: "Your turn" },
    duelWaiting: { ru: "Ждём игроков", en: "Waiting for players" },
    duelOpenSeat: { ru: "Свободно", en: "Open seat" },
    onlineInstructions: { ru: "Отправьте ссылку участникам. Каждый входит в свой аккаунт. Игра начнётся, когда все займут места.", en: "Share the link with the players. Each player signs in with their own account. Play starts when all seats are taken." },
    duelInstructions: { ru: "Отправьте ссылку друзьям в той же сети Wi-Fi. Игра начнётся, когда все займут места.", en: "Share this link with friends on the same Wi-Fi. Play starts when all seats are taken." },
    localOnly: { ru: "Откройте ссылку в другом профиле браузера и войдите в другой аккаунт.", en: "Open the link in another browser profile and sign in to a different account." },
    roomBusy: { ru: "Вы уже за столом. Вернитесь за стол через профиль или смените аккаунт.", en: "You already have a seat. Return from your profile or switch accounts." },
    roomCreate: { ru: "Создать комнату", en: "Create room" },
    roomJoin: { ru: "Занять место", en: "Take a seat" },
    roomLink: { ru: "Ссылка на комнату", en: "Room link" },
    roomCopy: { ru: "Копировать", en: "Copy" },
    roomCopied: { ru: "Скопировано", en: "Copied" },
    roomSelect: { ru: "Скопируйте выделенную ссылку", en: "Copy the selected link" },
    roomRules: { ru: "Действуют правила из ваших настроек.", en: "Your preferred rules apply." },
    roomSignIn: { ru: "Для игры по сети войдите в аккаунт", en: "Sign in to play multiplayer" },
    sharedBackground: { ru: "Фон стола", en: "Table background" },
    allowBackground: { ru: "Разрешить игрокам менять фон", en: "Let players change the background" },
    hideBackground: { ru: "Скрыть общий фон у меня", en: "Hide the shared background for me" },
    hostBackground: { ru: "Фон выбирает создатель комнаты.", en: "The host chooses the background." },
    applyBackground: { ru: "Применить для всех", en: "Apply for everyone" },
    backgroundRejected: { ru: "Изменение не принято. Проверьте разрешение и повторите через 3 секунды.", en: "Change declined. Check permission and try again in 3 seconds." },
    backgroundPersonal: { ru: "Личный", en: "Personal" },
    personalBackground: { ru: "Личный фон", en: "Personal background" },
    backgroundDefault: { ru: "Сукно", en: "Felt" },
    backgroundFile: { ru: "Выбрать файл", en: "Choose file" },
    backgroundFileRoom: { ru: "Выбрать фото для стола", en: "Choose a table photo" },
    backgroundLocal: { ru: "Сохраняется в этом браузере отдельно для каждого аккаунта и гостя. Между устройствами не синхронизируется.", en: "Saved in this browser separately for each account and guest. It does not sync across devices." },
    backgroundReplace: { ru: "Заменить фото", en: "Replace photo" },
    backgroundDelete: { ru: "Удалить фото", en: "Delete photo" },
    backgroundUseSaved: { ru: "Выбрать личное фото", en: "Choose personal photo" },
    backgroundRestoring: { ru: "Восстанавливаем личный фон…", en: "Restoring personal background…" },
    backgroundUnavailable: { ru: "Не удалось сохранить или загрузить фон. Выбранное оформление действует до закрытия вкладки.", en: "Cannot save or load the background. Your selection works until this tab closes." },
    backgroundCorrupt: { ru: "Сохранённый фон повреждён. Выберите фон заново или удалите его через сброс оформления.", en: "The saved background is damaged. Choose it again or reset appearance to remove it." },
    backgroundNewer: { ru: "Фон сохранён более новой версией игры. Изменения действуют только в этой вкладке.", en: "The background was saved by a newer game version. Changes apply only to this tab." },
    backgroundSharing: { ru: "После применения фото увидят все участники комнаты.", en: "Everyone at the table will see this photo once applied." },
    backgroundType: { ru: "JPG, PNG или WebP до 8 МБ", en: "JPG, PNG or WebP up to 8 MB" },
    backgroundFailure: { ru: "Не удалось открыть изображение. Выберите JPG, PNG или WebP до 8 МБ и 32 Мп.", en: "Cannot open image. Choose JPG, PNG or WebP up to 8 MB and 32 MP." },
    backgroundLoading: { ru: "Подготовка фото…", en: "Preparing photo…" },
    backgroundUploaded: { ru: "Фото", en: "Photo" },
    roomOffline: { ru: "Нет связи", en: "Offline" },
    roomCloses: { ru: "До закрытия стола", en: "Table closes in" },
    roomActive: { ru: "Активная комната", en: "Active room" },
    roomTransfer: { ru: "Если продолжите здесь, другая вкладка или устройство отключится.", en: "Continuing here will disconnect your other device or tab." },
    roomReturnHelp: { ru: "Ваше место сохранено.", en: "Your seat is reserved." },
    roomResume: { ru: "Вернуться за стол", en: "Return to table" },
    roomNeedProfile: { ru: "Задайте ник в профиле", en: "Choose a profile nickname" },
    roomAuth: { ru: "Войдите в аккаунт, с которым вы заняли место.", en: "Sign in with the account that took this seat." },
    accountTitle: { ru: "Мой профиль", en: "My profile" },
    accountLogin: { ru: "Вход и регистрация", en: "Sign in or register" },
    accountIntro: { ru: "Войдите до начала партии, чтобы сохранить результат в профиле.", en: "Sign in before you play to save your results." },
    accountScope: { ru: "Завершённые партии этого аккаунта", en: "Completed games on this account" },
    accountLoading: { ru: "Загружаем статистику…", en: "Loading statistics…" },
    accountEmpty: { ru: "Здесь появятся итоги первой завершённой партии.", en: "Finish your first game to see your results here." },
    accountPending: { ru: "Итог пока не сохранён. Оставьте вкладку открытой и снова войдите в исходный профиль.", en: "Result pending. Keep this tab open and sign back into the original account." },
    accountOffline: { ru: "Профиль недоступен. Проверьте соединение и повторите вход.", en: "Profile unavailable. Check your connection and sign in again." },
    accountStatistics: { ru: "Статистика", en: "Statistics" },
    accountAll: { ru: "Все", en: "All" },
    accountSolo: { ru: "С ботами", en: "Solo" },
    accountRoom: { ru: "По сети", en: "Multiplayer" },
    roomLogin: { ru: "Войти", en: "Sign in" },
    roomExit: { ru: "Выйти из аккаунта", en: "Sign out" },
    roomRegister: { ru: "Регистрация", en: "Register" },
    roomSave: { ru: "Сохранить профиль", en: "Save profile" },
    roomEdit: { ru: "Редактировать", en: "Edit" },
    roomEmail: { ru: "Электронная почта", en: "Email address" },
    roomPassword: { ru: "Пароль · от 12 символов", en: "Password · 12 characters minimum" },
    roomCode: { ru: "Код из письма", en: "Email code" },
    roomSend: { ru: "Получить код", en: "Send code" },
    roomConfirm: { ru: "Подтвердить регистрацию", en: "Confirm registration" },
    roomRegistrationPaused: { ru: "Автономный режим. Доступен вход по почте и паролю. Регистрация временно отключена.", en: "Offline mode. Sign in with email and password. Registration is temporarily disabled." },
    roomTest: { ru: "Тестовый режим. Код появится на Mac в ~/.thousand/test-code.txt. Письмо не отправляется.", en: "Test mode. Find the code on the Mac in ~/.thousand/test-code.txt. No email will be sent." },
    roomNick: { ru: "Никнейм", en: "Nickname" },
    roomNickHelp: { ru: "2–16 букв или цифр. Можно использовать дефис и подчёркивание.", en: "2–16 letters or digits. Hyphens and underscores are allowed." },
    roomAvatar: { ru: "Аватар", en: "Avatar" },
    roomYandex: { ru: "Войти с Яндекс ID", en: "Sign in with Yandex ID" },
    roomYandexImage: { ru: "Фото Яндекса", en: "Yandex photo" },
    roomTaken: { ru: "Этот ник уже занят. Выберите другой.", en: "This nickname is taken. Choose another." },
    roomInvalid: { ru: "Проверьте введённые данные.", en: "Check your details." },
    roomLimit: { ru: "Слишком много попыток. Подождите минуту.", en: "Too many attempts. Wait a minute." },
    roomWrongCode: { ru: "Код неверный или устарел.", en: "Invalid or expired code." },
    roomExists: { ru: "Почта уже зарегистрирована. Войдите в аккаунт.", en: "Email already registered. Sign in instead." },
    roomCredentials: { ru: "Неверная почта или пароль.", en: "Incorrect email or password." },
    roomFailure: { ru: "Не удалось выполнить вход. Проверьте подключение и настройки сервера.", en: "Sign-in failed. Check your connection and server configuration." },
    roomReplaced: { ru: "Игра продолжается на другом устройстве или в другой вкладке.", en: "Play continues on another device or tab." },
    duelReconnecting: { ru: "Связь прервалась. Возвращаем вас за стол автоматически…", en: "Connection lost. Rejoining your table automatically…" },
    duelRetry: { ru: "Повторить сейчас", en: "Retry now" },
    duelConnecting: { ru: "Подключаемся к столу…", en: "Connecting to the table…" },
    duelCommandPending: { ru: "Ожидаем подтверждение хода…", en: "Waiting for move confirmation…" },
    duelCommandRejected: { ru: "Ход отклонён. Проверьте состояние стола.", en: "Move rejected. Check the current table." },
    duelClosed: { ru: "Стол закрыт или все места заняты.", en: "This table is closed or full." },
    duelUnavailable: { ru: "Связь со столом прервалась. Обновите вкладку, чтобы вернуться.", en: "Connection interrupted. Reload the tab to rejoin." },
    duelReconnect: { ru: "Обновить вкладку", en: "Reload tab" },
    confirmLeaveDuel: { ru: "Выйти и закончить партию для всех игроков?", en: "Leave and end the game for all players?" },
    newGame: { ru: "Новая партия", en: "New game" },
    mainStart: { ru: "Начать игру", en: "Start game" },
    continueGame: { ru: "Продолжить партию", en: "Continue game" },
    menuPlayers: { ru: "Игроков: {count}", en: "Players: {count}" },
    menuGameScore: { ru: "Счёт: {score}", en: "Score: {score}" },
    confirmReplaceGame: { ru: "Начать новую партию? Незавершённая партия будет потеряна.", en: "Start a new game? The unfinished game will be lost." },
    gameHistory: { ru: "История и статистика", en: "History & stats" },
    localProfile: { ru: "Ваш профиль", en: "Your profile" },
    profileScope: { ru: "Завершённые партии с ботами в этом браузере", en: "Completed games against bots in this browser" },
    gamesPlayed: { ru: "Партий", en: "Games" },
    gamesWon: { ru: "Побед", en: "Wins" },
    winRate: { ru: "Доля побед", en: "Win rate" },
    careerScore: { ru: "Общий счёт", en: "Net score" },
    talonsTaken: { ru: "Взято прикупов", en: "Talons taken" },
    bestContract: { ru: "Лучший выполненный заказ", en: "Highest contract fulfilled" },
    tricksPlayed: { ru: "Разыграно взяток", en: "Tricks played" },
    marriageStats: { ru: "Марьяжи", en: "Marriages" },
    heldMarriages: { ru: "На руке", en: "Held" },
    declaredMarriages: { ru: "Объявлено", en: "Declared" },
    fourAces: { ru: "Четыре туза", en: "Four aces" },
    profileDetailsNote: { ru: "Данные о взятках, очках за розыгрыш и марьяжах есть для {count} из {total} партий.", en: "Tricks, points earned during play and marriages are available for {count} of {total} games." },
    profileCounting: { ru: "Общий счёт складывается из итогов партий со всеми штрафами. Прикупы, взятки и марьяжи учитываются только в зачтённых раздачах. Марьяж на руке считается один раз, даже если вы отдали одну из карт при обмене.", en: "Net score includes all penalties. Talons, tricks and marriages count only in scored rounds. A marriage counts once, even if you gave away one of its cards." },
    finishedGames: { ru: "Завершённые партии", en: "Completed games" },
    archiveNotSaved: { ru: "Не удалось обновить архив в браузере. Новые результаты доступны до перезагрузки страницы.", en: "Could not update the browser archive. New results will be lost on reload." },
    aboutGame: { ru: "О проекте", en: "About" },
    emptyGameHistory: { ru: "Завершённых партий пока нет.", en: "No completed games yet." },
    emptyRoundHistory: { ru: "Завершённых раздач пока нет.", en: "No completed rounds yet." },
    gotIt: { ru: "Понятно", en: "Got it" },
    noticeAttempt: { ru: "Раскладка №{attempt}", en: "Deal #{attempt}" },
    historyInProgress: { ru: "Идёт раздача", en: "In progress" },
    historyToggle: { ru: "Раздача №{number}, раскладка №{attempt}, событий · {count}", en: "Round #{number}, deal #{attempt}, events · {count}" },
    historyEvents: { ru: "Событий · {count}", en: "Events · {count}" },
    historyCancelled: { ru: "Отменена", en: "Cancelled" },
    logAttempt: { ru: "Сдающий", en: "Dealer" },
    logCut: { ru: "Снятие колоды · {value}", en: "Deck cut · {value}" },
    logCutRetry: { ru: "Нужно снять ещё раз", en: "Another cut required" },
    logDealerChange: { ru: "Снятие завершилось сменой сдающего", en: "Cut ended with a dealer change" },
    logDealt: { ru: "Карты розданы", en: "Cards dealt" },
    logHandRedeal: { ru: "Пересдача по руке", en: "Redeal requested on the hand" },
    logTalonRedeal: { ru: "Пересдача по прикупу", en: "Redeal requested on the talon" },
    logOpening: { ru: "Начальная ставка · {value}", en: "Opening bid · {value}" },
    logBid: { ru: "Повышение до {value}", en: "Raised to {value}" },
    logPass: { ru: "Пас", en: "Passed" },
    logChallenge: { ru: "Проверка ставки {value}", en: "Challenged the bid of {value}" },
    logJustified: { ru: "Ставка {value} обоснована", en: "Bid of {value} justified" },
    logTalon: { ru: "Получен прикуп", en: "Took the talon" },
    logExchange: { ru: "Обмен завершён", en: "Finished passing cards" },
    logContract: { ru: "Заказ · {value}", en: "Contract · {value}" },
    logResignation: { ru: "Роспись", en: "Resigned the contract" },
    logMarriage: { ru: "Марьяж · +{value}", en: "Marriage · +{value}" },
    logAceMarriage: { ru: "Тузовый марьяж · +{value}", en: "Ace marriage · +{value}" },
    logTrump: { ru: "Новый козырь · {suit}", en: "New trump · {suit}" },
    logTrick: { ru: "Взятка · +{value}", en: "Won a trick · +{value}" },
    logRemainingTalon: { ru: "Оставшийся прикуп · +{value}", en: "Remaining talon · +{value}" },
    logEnteredBarrel: { ru: "Выход на бочку", en: "Entered the barrel" },
    logStaysOnBarrel: { ru: "Остаётся на бочке", en: "Stayed on the barrel" },
    logScoreReset: { ru: "Самосвал · счёт обнулён", en: "Score reset to zero" },
    logVictory: { ru: "Победа · {value}", en: "Won the game · {value}" },
    bananaSpent: { ru: "Банан потрачен", en: "Banana spent" },
    boltReceived: { ru: "Вы получили болт", en: "You received a bolt" },
    explainBanana: { ru: "Каждая пересдача по вашей просьбе стоит один банан. Когда они закончатся, просить пересдачу до конца партии нельзя.", en: "Each redeal you request costs one banana. Once you run out, you cannot request another redeal in this game." },
    explainBolt: { ru: "Вы не взяли ни одной взятки. За каждые {limit} болта снимается {points} очков, и отсчёт начинается заново.", en: "You took no tricks. Every {limit} bolts cost {points} points and reset the bolt counter." },
    noticeBanana: { ru: "Потрачен банан на пересдачу. Осталось {value}", en: "Spent a banana on a redeal. Remaining bananas · {value}" },
    noticeBolt: { ru: "Болт за игру без взяток · {value} из {limit}", en: "Bolt for taking no tricks · {value} of {limit}" },
    noticeBolts: { ru: "−{value} за {limit} болта", en: "−{value} for {limit} bolts" },
    noticeJacks: { ru: "−{value} за валетов при снятии", en: "−{value} for jacks on the cut" },
    noticeNines: { ru: "−{value} за девятки при снятии", en: "−{value} for nines on the cut" },
    noticeForeignTrump: { ru: "−{value} за заход с чужого козыря", en: "−{value} for leading with another player’s trump" },
    noticeFollowSuit: { ru: "−{value} за ход не в масть", en: "−{value} for failing to follow suit" },
    noticeMustTrump: { ru: "−{value} за пропуск обязательного хода козырем", en: "−{value} for failing to play a required trump" },
    noticeMustBeat: { ru: "−{value} за пропуск обязательного перебивания", en: "−{value} for failing to beat the winning card" },
    noticeBluff: { ru: "−{value} за необоснованную ставку", en: "−{value} for an unjustified bid" },
    noticeBarrel: { ru: "−{value} за слёт с бочки", en: "−{value} for falling off the barrel" },
    noticeSimultaneous: { ru: "−{value} за одновременный выход на бочку", en: "−{value} for simultaneous barrel entry" },
    archivedScoresNote: { ru: "Счёт после каждой завершённой раздачи.", en: "Scores after each completed round." },
    roundHistoryNote: { ru: "Счёт после каждой завершённой раздачи. Раскройте раскладку, чтобы увидеть ход игры и причины изменения счёта.", en: "Scores after each completed round. Expand a deal to see what happened and why the score changed." },
    currentScore: { ru: "Текущий счёт", en: "Current score" },
    scoreChange: { ru: "Изменение счёта", en: "Score change" },
    fullRules: { ru: "Полные правила на GitHub", en: "Full rules on GitHub" },
    ...GUIDE_MESSAGES,
    aboutDescription: { ru: "Независимый проект карточной игры с собственным движком на TypeScript, компьютерными соперниками и браузерным интерфейсом на React.", en: "An independent card game project with a custom TypeScript engine, computer opponents and a React browser interface." },
    localGame: { ru: "Локальная игра с компьютером", en: "Local game against computer opponents" },
    exit: { ru: "В меню", en: "Menu" },
    returnToMenu: { ru: "В главное меню", en: "Main menu" },
    confirmExit: { ru: "Приостановить партию и вернуться в меню?", en: "Pause the game and return to the menu?" },
    confirmReturnToMenu: { ru: "Вернуться в главное меню?", en: "Return to the main menu?" },
    startGame: { ru: "Начать партию", en: "Start game" },
    replay: { ru: "Играть снова", en: "Play again" },

    // Settings. / Настройки.

    settings: { ru: "Настройки", en: "Settings" },
    gameSettings: { ru: "Настройки игры", en: "Game settings" },
    closeSettings: { ru: "Закрыть настройки", en: "Close settings" },
    closeGameRules: { ru: "Закрыть правила игры", en: "Close game rules" },
    closeRoundHistory: { ru: "Закрыть историю раздач", en: "Close round history" },
    continueAnyway: { ru: "Всё равно продолжить", en: "Continue anyway" },
    showKnownTalon: { ru: "Показывать открытую карту прикупа на торгах", en: "Show the exposed talon card during bidding" },
    knownTalon: { ru: "В прикупе", en: "In the talon" },
    knownEitherTalon: { ru: "В одном из прикупов", en: "In one of the talons" },
    resignationDecision: { ru: "Роспись заказа", en: "Contract resignation" },
    showKeyHints: { ru: "Показывать подсказки клавиш", en: "Show keyboard hints" },
    preferencesCategories: { ru: "Разделы настроек", en: "Preference categories" },
    preferencesAppearance: { ru: "Оформление", en: "Appearance" },
    preferencesGameplay: { ru: "Игра", en: "Game" },
    preferencesGeneral: { ru: "Общие", en: "General" },
    preferencesAccessibility: { ru: "Доступность", en: "Accessibility" },
    textSize: { ru: "Размер текста", en: "Text size" },
    textSizeDefault: { ru: "Обычный", en: "Default" },
    textSizeLarge: { ru: "Увеличенный", en: "Large" },
    textSizeExtraLarge: { ru: "Крупный", en: "Extra large" },
    preferencesKeyboard: { ru: "Клавиатура", en: "Keyboard" },
    preferencesAudio: { ru: "Звук", en: "Audio" },
    gameVolume: { ru: "Общая громкость", en: "Master volume" },
    interfaceSounds: { ru: "Звуки интерфейса", en: "Interface sounds" },
    cardSounds: { ru: "Звуки карт", en: "Card sounds" },
    eventSounds: { ru: "Марьяжи и итоги", en: "Marriages and results" },
    previewSound: { ru: "Прослушать «{name}»", en: "Play {name}" },
    audioMuted: { ru: "Для прослушивания включите общую громкость.", en: "Turn up the master volume to preview sounds." },
    audioUnavailable: { ru: "Браузер не запустил звук. Проверьте разрешение на воспроизведение и попробуйте ещё раз.", en: "Audio could not start. Check the site's autoplay permission and try again." },
    audioLoadFailed: { ru: "Не удалось загрузить или прочитать запись. Попробуйте ещё раз.", en: "Could not load or decode this sound. Try again." },
    soundHover: { ru: "Наведение", en: "Hover" },
    soundCardHover: { ru: "Наведение на карту", en: "Card hover" },
    soundSelect: { ru: "Выбор", en: "Select" },
    soundShuffle: { ru: "Тасовка", en: "Shuffle" },
    soundCut: { ru: "Снятие колоды", en: "Cut the deck" },
    soundDeal: { ru: "Раздача", en: "Deal" },
    soundPlay: { ru: "Ход картой", en: "Play a card" },
    soundMarriage: { ru: "Чужой марьяж", en: "Opponent’s marriage" },
    soundOwnMarriage: { ru: "Мой марьяж", en: "My marriage" },
    soundRoundWin: { ru: "Победа в раздаче", en: "Round won" },
    soundRoundLoss: { ru: "Поражение в раздаче", en: "Round lost" },
    soundGameWin: { ru: "Победа в партии", en: "Game won" },
    soundGameLoss: { ru: "Поражение в партии", en: "Game lost" },
    soundCredits: { ru: "Звуковое оформление", en: "Sound design" },
    originalSoundCredits: { ru: "Егор Смирнов (egsmrnv) подготовил все 13 звуков игры, включая звуки интерфейса и карт, сигналы марьяжей и итогов раздачи и партии.", en: "Egor Smirnov (egsmrnv) produced all 13 sound effects, including interface and card sounds, marriage cues and round and game results." },
    soundOff: { ru: "Выкл.", en: "Off" },
    defaultPlayerCount: { ru: "Игроков по умолчанию", en: "Default number of players" },
    preferredRules: { ru: "Правила новых партий", en: "Rules for new games" },
    cardLayout: { ru: "Формат карт", en: "Card layout" },
    cardLayoutFull: { ru: "Только обычные", en: "Full cards only" },
    cardLayoutCompactTable: { ru: "Стол — мини, рука — обычные", en: "Mini on table, full in hand" },
    cardLayoutCompact: { ru: "Только мини", en: "Mini cards only" },
    cardDecorations: { ru: "Декоративные элементы", en: "Card decorations" },
    highlightMarriages: { ru: "Подсвечивать марьяжи", en: "Highlight marriages" },
    marriageHighlightRestricted: { ru: "Подсветка недоступна в партиях с DangerZone или блефом в торгах при включённых штрафах.", en: "Highlights are unavailable when penalties are on and DangerZone or bidding bluff is active." },
    marriageCardHint: { ru: "Часть марьяжа", en: "Part of a marriage" },
    marriage: { ru: "Марьяж", en: "Marriage" },
    reduceMotion: { ru: "Уменьшение движения", en: "Reduce motion" },
    reduceMotionOff: { ru: "Выкл.", en: "Off" },
    reduceMotionGame: { ru: "Только игровые анимации", en: "Game animations only" },
    reduceMotionAll: { ru: "Все анимации", en: "All motion" },
    enableLetterShortcuts: { ru: "Буквенные горячие клавиши", en: "Letter shortcuts" },
    resetPreferenceCategory: { ru: "Сбросить раздел", en: "Reset category" },
    resetAllPreferences: { ru: "Сбросить все настройки", en: "Reset all preferences" },
    language: { ru: "Язык", en: "Language" },
    tableTheme: { ru: "Тема стола", en: "Table theme" },
    deckTheme: { ru: "Тема колоды", en: "Deck theme" },
    cardBackPattern: { ru: "Паттерн на рубашке", en: "Card back pattern" },
    day: { ru: "День", en: "Day" },
    night: { ru: "Ночь", en: "Night" },
    automaticTheme: { ru: "Как у стола", en: "Match table" },
    feltColor: { ru: "Цвет сукна", en: "Felt color" },
    feltGreen: { ru: "Зелёный", en: "Green" },
    feltTeal: { ru: "Бирюзовый", en: "Teal" },
    feltBlue: { ru: "Синий", en: "Blue" },
    feltViolet: { ru: "Фиолетовый", en: "Violet" },
    feltRed: { ru: "Красный", en: "Red" },
    feltOrange: { ru: "Оранжевый", en: "Orange" },
    feltGold: { ru: "Жёлтый", en: "Gold" },
    feltNeutral: { ru: "Белый / графитовый", en: "White / graphite" },
    suitStyle: { ru: "Стиль мастей", en: "Suit style" },
    mixedSuitStyle: { ru: "Смешанный", en: "Mixed" },
    mixedSuitStyleDescription: { ru: "В смешанном стиле пики и черви с заливкой, бубны и трефы с обводкой.", en: "Mixed style fills spades and hearts and outlines diamonds and clubs." },
    outline: { ru: "Только обводка", en: "Outline only" },
    filled: { ru: "Только заливка", en: "Filled only" },
    training: { ru: "Режим обучения", en: "Training mode" },
    startTraining: { ru: "Начать с обучением", en: "Start with guidance" },
    trainingNote: { ru: "В каждой партии игра объясняет этапы при первом знакомстве и подсказывает, что делать при выборе. Кнопка в меню включает подсказки на одну партию.", en: "Get an introduction to each phase and tips when making decisions. The menu shortcut enables guidance for one game." },
    lessonStart: { ru: "Это обычная партия с ботами. Сначала выиграйте торги и выполните заказ, чтобы набрать очки. На бочке выполненный заказ принесёт победу. Подсказки можно выключить в настройках игры.", en: "This is a regular game against bots. Win bids and fulfil contracts to earn points. Once on the barrel, fulfil a contract to win. You can turn off guidance in gameplay settings." },
    lessonTalon: { ru: "Победитель торгов берёт прикуп, затем передаёт по одной карте каждому играющему сопернику. Учитывайте, какие пары останутся в руке.", en: "The highest bidder takes the talon and gives one card to each active opponent. Consider which pairs will stay in your hand." },
    lessonContract: { ru: "Теперь победитель торгов выбирает окончательный заказ. Он не может быть ниже выигравшей ставки. Чем выше заказ, тем больше очков на кону.", en: "The highest bidder sets the final contract. It must cover the winning bid. A higher contract puts more points at stake." },
    lessonPlay: { ru: "Первым заходит заказчик. Каждый играет по одной карте. Победитель взятки получает очки за карты и начинает следующую взятку.", en: "The contract holder leads first. Each player plays one card. The winner takes the card points and leads the next trick." },
    lessonEnd: { ru: "Партия окончена. Посмотрите историю раздач и сравните заказы с результатами.", en: "The game is over. Review the round history and compare contracts with results." },
    tipCut: { ru: "Выберите, сколько верхних карт перенести вниз, и снимите колоду.", en: "Choose how many cards to move from the top to the bottom and cut the deck." },
    tipReview: { ru: "Пересдача заменит раскладку всем игрокам. Продолжить с этой рукой тоже можно.", en: "A redeal replaces everyone’s hand. You can also keep this hand." },
    tipBid: { ru: "Пас завершит ваше участие в торгах. Карта из прикупа может дополнить пару после торгов, но предел ставки определяет только рука.", en: "Passing ends your bidding. The exposed card may complete a pair later, but only your hand justifies a bid." },
    tipChallenge: { ru: "Проверка выявит ставку выше возможностей руки. Если блеф подтвердится, нарушитель получит штраф, и карты раздадут заново.", en: "A challenge checks the bidder’s hand. A proven bluff costs the bidder a penalty and triggers a new deal." },
    tipTake: { ru: "Возьмите прикуп. После обмена нужно будет объявить заказ.", en: "Take the talon. After passing cards you will declare your contract." },
    tipExchange: { ru: "Выберите карту и получателя. Последняя передача завершает обмен.", en: "Choose a card and a recipient. The last transfer completes the exchange." },
    tipContract: { ru: "Оцените очки взяток и марьяжей. Заказ определит вашу цель на эту раздачу.", en: "Estimate your trick and marriage points. The contract sets your target for this round." },
    tipPlay: { ru: "Ответьте в масть, если можете. Старайтесь забрать взятки с тузами и десятками.", en: "Follow suit if possible. Try to win tricks with aces and tens in them." },
    tipLead: { ru: "Ваша карта задаст масть взятки. При заходе можно объявить доступный марьяж.", en: "Your card sets the suit of the trick. You may declare an eligible marriage when leading." },
    tipDanger: { ru: "Проверьте ход перед подтверждением. За нарушение правил последует штраф и отмена раздачи.", en: "Check before confirming. An illegal play incurs a penalty and cancels the deal." },
    gameSpeed: { ru: "Скорость игры", en: "Game speed" },

    // Game configuration. / Настройки партии.

    configureRules: { ru: "Настройте правила игры", en: "Configure game rules" },
    playerCount: { ru: "Количество игроков", en: "Number of players" },
    gameRules: { ru: "Правила игры", en: "Game rules" },
    resetRules: { ru: "Сбросить правила", en: "Reset rules" },
    ruleRequires: { ru: "Неактивно: требуется «{rule}»", en: "Disabled: requires {rule}" },

    // Opponent selection. / Выбор соперников.

    opponents: { ru: "Соперники", en: "Opponents" },
    selectOpponents: { ru: "Выберите компьютерных игроков", en: "Choose computer opponents" },
    selected: { ru: "Выбрано: {count} / {total}", en: "Selected: {count} / {total}" },
    random: { ru: "Случайно", en: "Random" },
    createGame: { ru: "Создать партию", en: "Create game" },
    difficulty: { ru: "Сложность", en: "Difficulty" },
    difficultyEasy: { ru: "Лёгкая", en: "Easy" },
    difficultyNormal: { ru: "Средняя", en: "Normal" },
    difficultyHard: { ru: "Высокая", en: "Hard" },
    risk: { ru: "Риск", en: "Risk" },
    riskLow: { ru: "Низкий", en: "Low" },
    riskMedium: { ru: "Средний", en: "Medium" },
    riskHigh: { ru: "Высокий", en: "High" },
    bluff: { ru: "Блеф", en: "Bluff" },
    bluffNever: { ru: "Никогда", en: "Never" },
    bluffOccasional: { ru: "Иногда", en: "Occasional" },
    bluffFrequent: { ru: "Часто", en: "Frequent" },

    // Card suits. / Масти.

    hearts: { ru: "Черви", en: "Hearts" },
    diamonds: { ru: "Бубны", en: "Diamonds" },
    clubs: { ru: "Трефы", en: "Clubs" },
    spades: { ru: "Пики", en: "Spades" },

    // Table and cards. / Стол и карты.

    inactivePlayer: { ru: "Вне розыгрыша", en: "Inactive" },
    inactiveDealer: { ru: "Неиграющий сдающий", en: "Inactive dealer" },
    turn: { ru: "Ход", en: "Turn" },
    leadingBidder: { ru: "Лидер торгов", en: "Leading bidder" },
    pass: { ru: "Пас", en: "Pass" },
    hiddenCards: { ru: "Закрытые карты: {count}", en: "Hidden cards: {count}" },
    deck: { ru: "Колода", en: "Deck" },
    cardCount: { ru: "{label}: {count} карт", en: "{label}: {count} cards" },
    tableDistribution: { ru: "Распределение карт", en: "Card distribution" },
    activeDistribution: { ru: "Играют {players} · по {cards} карт", en: "{players} active players · {cards} cards each" },
    dealerDistribution: { ru: "Сдающий вне розыгрыша · получает очки прикупа", en: "Dealer sits out · scores the talon" },
    talonDistribution: { ru: "Общий прикуп · {cards} карты", en: "Shared talon · {cards} cards" },
    twoTalonDistribution: { ru: "Два закрытых прикупа · по {cards} карты", en: "Two face-down talons · {cards} cards each" },
    yourHand: { ru: "Ваша рука", en: "Your hand" },
    tableCenter: { ru: "Карты в центре стола", en: "Cards on the table" },
    currentTrick: { ru: "Текущая взятка", en: "Current trick" },
    completedTrick: { ru: "Завершённая взятка", en: "Completed trick" },

    // Game phases. / Фазы партии.

    phaseWaiting: { ru: "Ожидание", en: "Waiting" },
    phaseCutting: { ru: "Снятие колоды", en: "Deck cutting" },
    phaseDealing: { ru: "Раздача карт", en: "Dealing" },
    phaseBidding: { ru: "Торговля", en: "Bidding" },
    phaseExchanging: { ru: "Прикуп и обмен", en: "Talon and exchange" },
    phaseContract: { ru: "Окончательный заказ", en: "Final contract" },
    phasePlaying: { ru: "Розыгрыш", en: "Playing" },
    phaseScoring: { ru: "Запись очков", en: "Scoring" },
    phaseFinished: { ru: "Партия завершена", en: "Game over" },

    // Cutting and dealing. / Снятие и раздача.

    cutDeck: { ru: "Снять колоду", en: "Cut deck" },
    cutAgain: { ru: "Снять ещё раз", en: "Cut again" },
    cutJacks: { ru: "Валеты: {count}/{limit}", en: "Jacks: {count}/{limit}" },
    cutNines: { ru: "Девятки: {count}/{limit}", en: "Nines: {count}/{limit}" },
    cutSucceeded: { ru: "Колода снята.", en: "Cut complete." },
    cutRetry: { ru: "Колода перемешана. Нужно повторить снятие.", en: "Deck shuffled. Cut again." },
    cutPreviousCard: { ru: "Предыдущее снятие", en: "Previous cut" },
    cutPenalty: { ru: "Штраф: {name} (−{points}).", en: "Penalty: {name} (−{points})." },
    cutNoPenalty: { ru: "Без списания очков.", en: "No points deducted." },
    cutNewDealer: { ru: "Сдаёт: {name}.", en: "New dealer: {name}." },
    cutCount: { ru: "Количество снимаемых карт", en: "Number of cards to cut" },
    reviewHand: { ru: "Проверьте свою руку", en: "Review your hand" },
    redeal: { ru: "Пересдача", en: "Redeal" },
    handRedealPoints: { ru: "Очки в руке — {points}. Минимум — {min}.", en: "Hand points — {points}. Minimum — {min}." },
    handRedealNines: { ru: "В руке четыре девятки.", en: "You have four nines." },
    handRedealJacks: { ru: "В руке четыре валета.", en: "You have four jacks." },

    // Bidding. / Торговля.

    currentBid: { ru: "Текущая ставка", en: "Current bid" },
    seatBid: { ru: "Ставка игрока", en: "Player bid" },
    noSeatBid: { ru: "Ставки пока нет", en: "No bid yet" },
    justifiedBid: { ru: "Обоснованная ставка: {amount}", en: "Justified bid: {amount}" },
    bluffConfirmed: { ru: "Блеф подтверждён", en: "Bluff confirmed" },
    bidJustified: { ru: "Ставка обоснована", en: "Bid justified" },
    challengePrompt: { ru: "Оспорить ставку?", en: "Challenge the bid?" },
    challenge: { ru: "Оспорить", en: "Challenge" },
    roundCancelled: { ru: "Раздача отменена. Сдающий меняется.", en: "Round cancelled. The dealer changes." },
    biddingContinues: { ru: "Торговля продолжается.", en: "Bidding continues." },

    // Talon and exchange. / Прикуп и обмен.

    talon: { ru: "Прикуп", en: "Talon" },
    selectedTalon: { ru: "Полученный прикуп", en: "Selected talon" },
    remainingTalon: { ru: "Оставшийся прикуп", en: "Remaining talon" },
    takeTalon: { ru: "Взять прикуп", en: "Take talon" },
    talonPoints: { ru: "Очки прикупа: {points}", en: "Talon points: {points}" },
    talonRedeal: { ru: "Пересдача по прикупу", en: "Talon redeal" },
    talonRedealPoints: { ru: "Очки в прикупе — {points}. Минимум — {min}.", en: "Talon points — {points}. Minimum — {min}." },
    handGiveOne: { ru: "Передайте карту сопернику", en: "Give your opponent a card" },
    handGiveTwo: { ru: "Передайте две карты · {count} из 2", en: "Give away two cards · {count} of 2" },
    handFollow: { ru: "Положите карту во взятку", en: "Play a card to the trick" },
    exchangeChooseCard: { ru: "Выберите карту для передачи", en: "Choose a card to transfer" },
    exchangeChooseRecipient: { ru: "Выберите получателя", en: "Choose a recipient" },
    exchangeRemaining: { ru: "Осталось передать: {count}", en: "Cards left to transfer: {count}" },
    transferCard: { ru: "Передать карту", en: "Transfer card" },
    transferCardTo: { ru: "Передать карту игроку {name}", en: "Transfer card to {name}" },
    exchangeRandomHint: { ru: "Кнопка «Передать карту» выбирает случайного получателя из оставшихся.", en: "Transfer card picks a random recipient from those remaining." },
    exchangeCardAssigned: { ru: "Получатель карты: {name}. Активируйте карту, чтобы открыть действие отмены.", en: "Card recipient: {name}. Activate the card to show the undo action." },
    exchangeUndo: { ru: "Отменить", en: "Undo" },
    undoTransfer: { ru: "Отменить передачу", en: "Undo transfer" },
    undoCardTransfer: { ru: "Отменить передачу карты игроку {name}", en: "Undo card transfer to {name}" },
    biddingWinner: { ru: "Победитель торгов: {name}", en: "Bidding winner: {name}" },
    youWonBidding: { ru: "Вы победитель торгов ({amount})", en: "You won the bidding ({amount})" },

    // Contract. / Заказ.

    finalContract: { ru: "Окончательный заказ", en: "Final contract" },
    declaredContract: { ru: "Объявленный заказ", en: "Declared contract" },
    contractRange: { ru: "Допустимый заказ: {min}–{max}", en: "Available contract: {min}–{max}" },
    decreaseContract: { ru: "Уменьшить заказ", en: "Decrease contract" },
    increaseContract: { ru: "Увеличить заказ", en: "Increase contract" },
    orderAmount: { ru: "Заказать {amount}", en: "Declare {amount}" },
    winningBid: { ru: "Выигранная ставка: {amount}", en: "Winning bid: {amount}" },
    startPlaying: { ru: "Начать розыгрыш", en: "Start playing" },
    resign: { ru: "Расписаться", en: "Resign contract" },
    resignationIntro: { ru: "Вы можете отказаться от розыгрыша, если не уверены, что сможете выполнить заказ.", en: "You can resign if you’re unsure you can fulfill the contract." },
    resignationBaseScores: { ru: "Базовые изменения счёта", en: "Base score changes" },
    resignationDealer: { ru: "очки прикупа сдающего", en: "dealer’s talon points" },
    resignationScoreNote: { ru: "Самосвал и правила бочки могут изменить итоговый счёт.", en: "Score resets and barrel rules may change the final score." },
    resignationEnd: { ru: "Раздача завершится без розыгрыша и начисления болтов.", en: "The round will end without play or any bolts being awarded." },
    contractResigned: { ru: "Заказчик расписался. Раздача завершена.", en: "The contract was resigned. Round completed." },

    // Trick play. / Розыгрыш взяток.

    trickPlay: { ru: "Розыгрыш взятки", en: "Trick play" },
    keyboardHelp: { ru: "Управление с клавиатуры", en: "Keyboard controls" },
    keyboardBasics: { ru: "Основное управление", en: "Basic controls" },
    keyboardTab: { ru: "Переходить между элементами.", en: "Move between controls." },
    keyboardActivate: { ru: "Активировать кнопку в фокусе. Пробел также переключает флажки.", en: "Activate the focused button. Space also toggles checkboxes." },
    keyboardEscape: { ru: "Закрыть вспомогательное окно.", en: "Close a secondary dialog." },
    keyboardMenu: { ru: "Перемещаться по пунктам меню.", en: "Move between menu items." },
    keyboardMenuEnter: { ru: "Открыть пункт в фокусе.", en: "Open the focused item." },
    keyboardCutAndContract: { ru: "Снятие колоды и заказ", en: "Deck cut and contract" },
    keyboardAmounts: { ru: "Изменить число снимаемых карт или сумму заказа.", en: "Adjust the cut size or contract amount." },
    keyboardConfirmAmount: { ru: "Снять колоду или подтвердить заказ.", en: "Cut the deck or confirm the contract." },
    keyboardCardActions: { ru: "Розыгрыш и обмен картами", en: "Playing and exchanging cards" },
    keyboardHandSelect: { ru: "Перейти к первой доступной карте. В руке — выбрать карту в фокусе.", en: "Focus the first available card. In the hand, select the focused card." },
    keyboardHandFocus: { ru: "Перемещать фокус по картам, включая назначенные.", en: "Move focus between cards, including assigned ones." },
    keyboardHandEdges: { ru: "Перейти к крайней доступной карте. Если карта выбрана, перенести выбор.", en: "Jump to the first or last available card. If a card is selected, move the selection too." },
    keyboardClearSelection: { ru: "Снять выбор карты или закрыть действие отмены.", en: "Clear the card selection or close the undo action." },
    keyboardPlayOrTransfer: { ru: "Сыграть выбранную карту и объявить марьяж, если он доступен. При обмене — передать карту случайному из оставшихся получателей.", en: "Play the selected card and declare a marriage if available. During exchange, transfer the card to a random remaining recipient." },
    keyboardUndoTransfer: { ru: "На назначенной карте открыть кнопку отмены. Перейти к ней через Tab и нажать Enter.", en: "On an assigned card, show the undo button. Tab to it and press Enter." },
    keyboardPlayOnly: { ru: "Сыграть выбранную карту без объявления, если доступен марьяж.", en: "Play the selected card without declaring an available marriage." },
    keyboardAdditional: { ru: "Дополнительные сочетания", en: "Additional shortcuts" },
    keyboardBack: { ru: "Назад или выход в меню. Выход из партии требует подтверждения.", en: "Go back or return to the menu. Leaving a game requires confirmation." },
    keyboardOpenSettings: { ru: "Открыть настройки.", en: "Open settings." },
    keyboardOpenGuide: { ru: "Открыть справку с игрового стола.", en: "Open this guide from the table." },
    keyboardRandom: { ru: "Сбросить правила при настройке партии или выбрать случайных соперников.", en: "Reset the game setup rules or pick random opponents." },
    keyboardLetterNote: { ru: "Буквенные сочетания включаются в разделе «Доступность».", en: "Enable letter shortcuts in Accessibility." },
    keyboardModalNote: { ru: "Обязательное окно блокирует сочетания для стола. Esc не пропускает решение.", en: "Required dialogs block table shortcuts. Esc cannot skip a decision." },
    dangerActive: { ru: "DangerZone включён", en: "DangerZone active" },
    noTrump: { ru: "Козыря нет", en: "No trump" },
    trumpLabel: { ru: "Козырь", en: "Trump" },
    trumpOwner: { ru: "Владелец: {name}", en: "Owner: {name}" },
    aceMarriage: { ru: "Тузовый марьяж", en: "Ace marriage" },
    marriageLabel: { ru: "Марьяж:", en: "Marriage:" },
    playAndDeclareMarriage: { ru: "Сыграть и объявить марьяж", en: "Play and declare marriage" },
    playCard: { ru: "Сыграть карту", en: "Play card" },
    playCardOnly: { ru: "Только сыграть карту", en: "Play card only" },
    trickCompleted: { ru: "Взятка завершена", en: "Trick completed" },
    trickPoints: { ru: "+{points} очков", en: "+{points} points" },
    illegalPlay: { ru: "Недопустимый ход", en: "Illegal play" },
    dangerPenalty: { ru: "DangerZone: применён штраф, раздача отменена.", en: "DangerZone: penalty applied, round cancelled." },

    // Automatic actions. / Автоматические действия.

    botReviewHand: { ru: "{name} проверяет руку", en: "{name} is reviewing their hand" },
    botChallenge: { ru: "{name} проверяет ставку", en: "{name} is reviewing the bid" },
    botBid: { ru: "{name} думает над ставкой", en: "{name} is considering a bid" },
    botTakeTalon: { ru: "{name} выбирает прикуп", en: "{name} is selecting a talon" },
    botExchange: { ru: "{name} принимает решение по прикупу", en: "{name} is deciding what to do with the talon" },
    botContract: { ru: "{name} определяет заказ", en: "{name} is choosing a contract" },
    botResignation: { ru: "{name} принимает решение", en: "{name} is considering resignation" },
    botPlay: { ru: "{name} выбирает карту", en: "{name} is choosing a card" },
    activityCut: { ru: "Снимает колоду", en: "Cutting the deck" },
    activityReviewHand: { ru: "Проверяет руку", en: "Reviewing hand" },
    activityChallenge: { ru: "Проверяет ставку", en: "Checking the bid" },
    activityBid: { ru: "Думает над ставкой", en: "Considering a bid" },
    activityTakeTalon: { ru: "Выбирает прикуп", en: "Selecting a talon" },
    activityExchange: { ru: "Обменивает карты", en: "Exchanging cards" },
    activityContract: { ru: "Обдумывает заказ", en: "Considering a contract" },
    activityResignation: { ru: "Решает, расписать ли", en: "Considering resignation" },
    activityPlay: { ru: "Выбирает карту", en: "Choosing a card" },
    dealingCards: { ru: "Раздача карт", en: "Dealing cards" },
    collectingTrick: { ru: "Завершение взятки", en: "Collecting the trick" },
    recordingScore: { ru: "Запись результатов раздачи", en: "Recording round results" },

    // Scoring. / Запись очков.

    roundResults: { ru: "Результаты раздачи", en: "Round results" },
    roundNumber: { ru: "Раздача №{number}", en: "Round #{number}" },
    previousScore: { ru: "Предыдущий счёт", en: "Previous score" },
    baseDelta: { ru: "Начисление", en: "Base adjustment" },
    scoreReset: { ru: "Самосвал", en: "Score reset" },
    bolts: { ru: "Болты", en: "Bolts" },
    boltPenalty: { ru: "Штраф за болты", en: "Bolt penalty" },
    resetAfterBolt: { ru: "Самосвал после штрафа", en: "Score reset after penalty" },
    barrelDelta: { ru: "Корректировка бочки", en: "Barrel adjustment" },
    bananasRemaining: { ru: "Осталось бананов", en: "Bananas remaining" },
    staysOnBarrel: { ru: "Остаётся на бочке", en: "Remains on the barrel" },
    fellOffBarrel: { ru: "Слёт с бочки", en: "Fell off the barrel" },
    enteredBarrel: { ru: "Попадание на бочку", en: "Entered the barrel" },
    simultaneousEntry: { ru: "Одновременное попадание на бочку", en: "Simultaneous barrel entry" },
    barrelAttempts: { ru: "Осталось попыток: {count}", en: "Attempts remaining: {count}" },
    resigned: { ru: "Роспись", en: "Resigned" },
    contractDone: { ru: "Заказ выполнен", en: "Contract fulfilled" },
    contractFailed: { ru: "Заказ не выполнен", en: "Contract failed" },
    fulfilled: { ru: "Выполнен", en: "Fulfilled" },
    failed: { ru: "Не выполнен", en: "Failed" },
    nextRound: { ru: "Следующая раздача", en: "Next round" },

    // Game results. / Итоги партии.

    gameOver: { ru: "Партия завершена", en: "Game over" },
    gameWinner: { ru: "Победитель партии", en: "Game winner" },
    youWon: { ru: "Вы победили!", en: "You won!" },
    finalScore: { ru: "Итоговый счёт", en: "Final score" },
    completedRounds: { ru: "Завершённых раздач: {count}", en: "Completed rounds: {count}" },
    statistics: { ru: "Статистика", en: "Statistics" },
    roundsPlayed: { ru: "Разыгранные раздачи", en: "Rounds played" },
    roundPoints: { ru: "Очки за розыгрыш", en: "Points earned during play" },
    tricksWon: { ru: "Выигранные взятки", en: "Tricks won" },
    contracts: { ru: "Полученные заказы", en: "Contracts won" },
    contractsDone: { ru: "Выполненные заказы", en: "Contracts fulfilled" },
    contractsFailed: { ru: "Проваленные заказы", en: "Contracts failed" },
    contractsResigned: { ru: "Росписи", en: "Contracts resigned" },
    contractSuccessRate: { ru: "Выполнение заказов", en: "Contract success rate" },
    roundHistory: { ru: "История раздач", en: "Round history" },
    lastRoundResults: { ru: "Результаты последней раздачи", en: "Last round results" },

    // Errors. / Ошибки.

    gameError: { ru: "Ошибка игрового действия", en: "Game action error" }
} satisfies Record<string, LocalizedText>;

// ##############
// Translation API.
// API переводов.
// ##############

export type MessageKey = keyof typeof MESSAGES;

type TranslationValues = Readonly<Record<string, string | number>>;

export function translate(language: Language, key: MessageKey, values: TranslationValues = {}): string {
    return MESSAGES[key][language].replace(/\{(\w+)\}/g, (placeholder, name: string) => Object.hasOwn(values, name) ? String(values[name]) : placeholder);
}

const PHASE_KEYS: Record<GamePhase, MessageKey> = {
    [GAME_PHASES.WAITING]: "phaseWaiting",
    [GAME_PHASES.CUTTING]: "phaseCutting",
    [GAME_PHASES.DEALING]: "phaseDealing",
    [GAME_PHASES.BIDDING]: "phaseBidding",
    [GAME_PHASES.EXCHANGING]: "phaseExchanging",
    [GAME_PHASES.CONTRACT]: "phaseContract",
    [GAME_PHASES.PLAYING]: "phasePlaying",
    [GAME_PHASES.SCORING]: "phaseScoring",
    [GAME_PHASES.FINISHED]: "phaseFinished"
};

export function getContractStatus(language: Language, remaining: number): string {
    return remaining <= 0 ? translate(language, "contractTargetReached") : translate(language, "contractRemaining", { count: remaining });
}

export function getPhaseName(phase: GamePhase, language: Language): string {
    return translate(language, PHASE_KEYS[phase]);
}

// ##############
// Game rule translations.
// Переводы настроек правил.
// ##############

type RuleOption = {
    readonly label: LocalizedText;
    readonly description: LocalizedText;
    readonly requires?: keyof GameRules;
};

export const RULE_OPTIONS: Record<keyof GameRules, RuleOption> = {
    allowRedeal: {
        label: { ru: "Пересдачи", en: "Allow redeals" },
        description: { ru: "Разрешить пересдачу при предусмотренных правилами условиях.", en: "Allow redeals under the conditions specified by the rules." }
    },
    allowAceMarriage: {
        label: { ru: "Тузовый марьяж", en: "Ace marriage" },
        description: { ru: "Четыре туза дают 200 очков.", en: "Four aces are worth 200 points." }
    },
    mustTrump: {
        label: { ru: "Обязательный козырь", en: "Must trump" },
        description: { ru: "При отсутствии нужной масти необходимо положить козырь, если он есть.", en: "Play a trump if unable to follow suit and a trump is available." }
    },
    allowForeignTrumpLead: {
        label: { ru: "Заход с чужого козыря", en: "Allow foreign trump lead" },
        description: { ru: "Разрешить открывать взятку чужим козырем.", en: "Allow leading a trick with another player's trump suit." }
    },
    mustBeat: {
        label: { ru: "Обязательно перебивать", en: "Must beat" },
        description: { ru: "При возможности необходимо перебивать выигрывающую карту.", en: "Beat the winning card whenever required and possible." }
    },
    requireTrickBeforeMarriage: {
        label: { ru: "Взятка до марьяжа", en: "Trick before marriage" },
        description: { ru: "Перед объявлением марьяжа необходимо взять хотя бы одну взятку.", en: "Win at least one trick before declaring a marriage." }
    },
    enablePenalties: {
        label: { ru: "Штрафы", en: "Penalties" },
        description: { ru: "Включить систему игровых штрафов.", en: "Enable game penalties." }
    },
    allowBidBluff: {
        label: { ru: "Блеф в торгах", en: "Bidding bluff" },
        description: { ru: "Разрешить блеф и проверку ставок выше 120.", en: "Allow bluffing and challenges to bids above 120." },
        requires: "enablePenalties"
    },
    enableScoreReset: {
        label: { ru: "Самосвал", en: "Score reset" },
        description: { ru: "Обнулить счёт при достижении ровно 555 или -555 очков.", en: "Reset the score when it reaches exactly 555 or -555 points." }
    },
    enableBolts: {
        label: { ru: "Болты", en: "Bolts" },
        description: { ru: "Учитывать раздачи без единой взятки.", en: "Track rounds in which a player wins no tricks." }
    },
    enableBananas: {
        label: { ru: "Бананы", en: "Bananas" },
        description: { ru: "Ограничить количество разрешённых пересдач.", en: "Limit the number of permitted redeals." },
        requires: "allowRedeal"
    },
    alwaysRevealTalon: {
        label: { ru: "Открытый прикуп", en: "Always reveal talon" },
        description: { ru: "Всегда показывать выбранный прикуп всем игрокам.", en: "Always reveal the selected talon to all players." }
    },
    enableDangerZone: {
        label: { ru: "DangerZone", en: "DangerZone" },
        description: { ru: "Штрафовать за недопустимые игровые ходы.", en: "Apply penalties for illegal card plays." },
        requires: "enablePenalties"
    }
};
