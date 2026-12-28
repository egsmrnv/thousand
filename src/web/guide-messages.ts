import { BANANAS_COUNT, BARREL_ATTEMPTS, BARREL_PENALTY_POINTS, BARREL_SCORE, BID_STEP, BOLT_PENALTY_LIMIT, CUT_PENALTY_LIMIT, MAX_BLUFF_BID, MIN_BID, MIN_TALON_POINTS, PENALTY_POINTS, SCORE_RESET_VALUE, WIN_SCORE } from "thousand-game";

// ##############
// Illustrated game guide.
// Иллюстрированное руководство по игре.
// ##############

// [[strong|text]] and [[gold|text]] style the label. [[chapter|text]] links to that chapter.
// [[strong|текст]] и [[gold|текст]] оформляют подпись. [[глава|текст]] ведёт к указанной главе.
export const GUIDE_MESSAGES = {
    guideContents: { ru: "Оглавление", en: "Contents" },
    guideTop: { ru: "К оглавлению", en: "Back to contents" },
    guideChapterNavigation: { ru: "Навигация по главам", en: "Chapter navigation" },
    guidePreviousChapter: { ru: "Предыдущая глава", en: "Previous chapter" },
    guideNextChapter: { ru: "Следующая глава", en: "Next chapter" },
    guideFour: { ru: "4 игрока", en: "4 players" },
    guideThree: { ru: "3 игрока", en: "3 players" },
    guideTwo: { ru: "2 игрока", en: "2 players" },
    guideMode: { ru: "Основной режим Thousand — игра вчетвером. Выбор здесь меняет только руководство.", en: "Four players is the standard way to play Thousand. Your choice here only changes this guide." },
    guideSeatsFour: { ru: "Сдающий отмечен золотой точечной рамкой. Он раздаёт карты троим и пропускает торги и розыгрыш.", en: "The dotted gold frame marks the dealer, who deals to the other three players and sits out bidding and play." },
    guideSeatsThree: { ru: "Играют все трое. Сдающий в золотой точечной рамке получает карты и участвует в торгах наравне с остальными.", en: "All three play. The dealer in the dotted gold frame gets a hand and bids like everyone else." },
    guideSeatsTwo: { ru: "Вы играете друг против друга и сдаёте по очереди. Сдающий в золотой точечной рамке тоже получает карты и торгуется.", en: "You play head to head and take turns dealing. The dealer in the dotted gold frame also gets a hand and bids." },
    guideSettings: { ru: "Шестерёнка отмечает правила, которые можно изменить перед партией. Здесь указаны стандартные настройки.", en: "A gear marks a rule you can change before a game. The guide shows the defaults." },
    guideOn: { ru: "По умолчанию включено", en: "On by default" },
    guideOff: { ru: "По умолчанию выключено", en: "Off by default" },
    guideGoal: { ru: "Цель игры", en: "How to win" },
    guideGoalText: {
        ru: `Наберите [[strong|${BARREL_SCORE} очков]], чтобы попасть на [[barrel|бочку]] — последний этап перед победой. На бочке нужно выиграть торги и выполнить заказ. Это ваше обещание набрать за одну раздачу определённое число очков.`,
        en: `Reach [[strong|${BARREL_SCORE} points]] to get onto the [[barrel|barrel]], the final stage of the game. Once there, win the bidding and fulfil your contract. A contract is the number of points you promise to earn in a single round.`
    },
    guideDeck: { ru: "Колода и очки", en: "The deck and card values" },
    guideRanks: { ru: "В колоде 24 карты четырёх мастей общей стоимостью 120 очков. От старшей к младшей идут туз, десятка, король, дама, валет и девятка. Десятка сильнее короля.", en: "The 24 cards in four suits are worth 120 points in total. From high to low the ranks are ace, ten, king, queen, jack and nine. The ten outranks the king." },
    guideRankCaption: { ru: "Очки за каждую карту", en: "Points per card" },
    guideCut: { ru: "Сдающий и снятие колоды", en: "The dealer and the cut" },
    guideCutText: {
        ru: "Игра случайно выбирает первого сдающего. После каждой сыгранной раздачи сдаёт следующий по часовой стрелке. Сосед, следующий за сдающим по часовой стрелке, снимает от 1 до 23 карт и переносит их под колоду. Нижнюю карту видят все.",
        en: "The game picks the first dealer at random. After each completed round the deal passes clockwise. The next player clockwise cuts 1 to 23 cards from the top to the bottom. Everyone sees the bottom card."
    },
    guideCutAgain: { ru: "Что делать, если выпал валет или девятка?", en: "What if the cut shows a jack or a nine?" },
    guideCutPenalty: {
        ru: `Колоду перемешивают и снимают заново. Валетов и девятки считают отдельно, даже если они выпадают не подряд. При ${CUT_PENALTY_LIMIT} валетах штрафуют сдающего, при ${CUT_PENALTY_LIMIT} девятках — снимающего. Сдача переходит дальше даже при отключённых штрафах.`,
        en: `Shuffle and cut again. Count jacks and nines separately, even when they are not consecutive. At ${CUT_PENALTY_LIMIT} jacks the dealer takes a penalty. At ${CUT_PENALTY_LIMIT} nines the cutter does. The deal passes on even with penalties off.`
    },
    guideDeal: { ru: "Раздача", en: "The deal" },
    guideDealText: { ru: "Карты раздают по кругу. Прикуп — это карты, которые откладывают для победителя торгов.", en: "Cards are dealt clockwise. A talon is a group of cards set aside for the winner of the bidding." },
    guideKnown: { ru: "Показанная при снятии карта лежит в прикупе. Открытая дама может дополнить пару с королём в руке после получения прикупа. На торгах эта пара ещё не повышает предел ставки.", en: "The card shown at the cut is in the talon. An exposed queen may pair with your king once you take the talon. That pair does not raise your bidding limit yet." },
    guideUnknown: { ru: "Последние четыре карты перемешивают отдельно. Показанная карта находится в одном из двух прикупов, но в каком именно, никто не знает.", en: "Only the last four cards are shuffled again. One talon contains the card everyone saw, but nobody knows which one." },
    guideHands: { ru: "На руках у игроков", en: "Cards in play" },
    guideRedeal: { ru: "Когда просить пересдачу", en: "When to ask for a redeal" },
    guideWeak: { ru: "До торгов можно попросить пересдачу, если у вас четыре девятки, четыре валета или меньше {min} очков на картах. Считайте только значения карт, без бонусов и округления.", en: "Before bidding, you may ask for a redeal with all four nines, all four jacks or fewer than {min} card points. Count card values alone, without bonuses or rounding." },
    guideWeakTalon: {
        ru: `После торгов победитель может попросить пересдачу до обмена, если в полученном прикупе меньше ${MIN_TALON_POINTS} очков. Ровно ${MIN_TALON_POINTS} уже достаточно для игры. Сдающий остаётся прежним.`,
        en: `The winning bidder may also ask before passing any cards if the talon they took is worth fewer than ${MIN_TALON_POINTS} points. Exactly ${MIN_TALON_POINTS} does not qualify. The same dealer deals again.`
    },
    guideBananas: {
        ru: `При включённом правиле каждый получает [[strong|${BANANAS_COUNT} банана]] 🍌 на всю партию. Каждая пересдача стоит один банан, будь то по руке или по прикупу.`,
        en: `With bananas on, each player starts with [[strong|${BANANAS_COUNT} bananas]] 🍌 for the whole game. A redeal costs one banana whether you request it for your hand or the talon.`
    },
    guideBid: {
        ru: `На торгах вы называете, сколько очков готовы набрать за раздачу. Снимающий открывает торги обязательной ставкой ${MIN_BID}. Дальше по часовой стрелке можно поднять ставку ровно на ${BID_STEP} или спасовать. После паса вернуться в эти торги нельзя. Последний оставшийся игрок забирает прикуп.`,
        en: `A bid says how many points you expect to earn this round. The player who cut opens the bidding at ${MIN_BID}. In clockwise order, raise by exactly ${BID_STEP} or pass. Once you pass, you are out of the bidding for this round. The last bidder left wins the talon.`
    },
    guideLimit: { ru: "Базовый предел ставки — 120. Его повышают марьяжи в руке. Обычный марьяж — король и дама одной масти. Например, червовая пара добавляет {bonus} к пределу и позволяет дойти до {limit}.", en: "The usual bid limit is 120 plus the value of the marriages in your hand. A regular marriage is the king and queen of one suit. The pair in hearts adds {bonus}, so you can bid up to {limit}." },
    guideBluff: {
        ru: `Блеф позволяет превысить предел руки и поднять ставку до ${MAX_BLUFF_BID} очков. Для этого нужны штрафы. До следующего повышения или паса любой играющий соперник, даже спасовавший, может оспорить последнее повышение выше 120. Подтверждённый блеф означает штраф, отмену раздачи и смену сдающего. Неоспоренная ставка сохраняется.`,
        en: `With penalties and bluffing enabled, you may bid above your hand’s limit up to ${MAX_BLUFF_BID}. Before the next raise or pass, any opponent in the round can challenge the latest raise above 120, even after passing. A proven bluff costs a penalty, cancels the round and passes the deal on. An unchallenged bid stands.`
    },
    guideExchange: { ru: "[[gold|Прикуп]] и обмен", en: "Taking the [[gold|talon]] and passing cards" },
    guidePassTwo: { ru: "Выберите один из двух [[gold|прикупов]] вслепую. Возьмите обе карты и передайте сопернику любую одну карту с руки. Невыбранный прикуп пока закрыт.", en: "Choose one [[gold|talon]] face down. Take both cards, then pass any one card from your hand to your opponent. The other talon stays face down." },
    guidePassThree: { ru: "Заберите весь [[gold|прикуп]]. Выберите из руки две карты и отдайте по одной каждому играющему сопернику.", en: "Pick up the whole [[gold|talon]]. Choose two cards from your hand and pass one to each opponent in play." },
    guideFlow: { ru: "Сколько карт у победителя торгов на каждом этапе", en: "Cards in the winning bidder’s hand at each stage" },
    guidePairs: { ru: "Бонус за объявление короля и дамы одной масти", en: "Bonus for declaring the king and queen of each suit" },
    guideBefore: { ru: "В руке", en: "Dealt" },
    guideTaken: { ru: "С прикупом", en: "With talon" },
    guideAfter: { ru: "После обмена", en: "After passing" },
    guideTo: { ru: "Сопернику {number}", en: "To opponent {number}" },
    guideReveal: { ru: "Если ставку повышали, полученный прикуп видят все. Если сразу спасовали, его видит только победитель торгов. С открытым прикупом его показывают всем в обоих случаях.", en: "After a raise, everyone sees the talon once it is taken. If everyone else passed immediately, only the winner sees it. With this option on, everyone sees it either way." },
    guideOrder: { ru: "Окончательный заказ", en: "The final contract" },
    guideOrderText: {
        ru: `После обмена подтвердите выигранную ставку или повысьте её с шагом ${BID_STEP} в пределах оставшихся марьяжей. Снижать ставку нельзя, даже если вы отдали часть пары. При объявлении заказа блеф запрещён. На бочке минимум — ${WIN_SCORE - BARREL_SCORE}.`,
        en: `After passing, keep your winning bid or raise it in steps of ${BID_STEP} as far as your remaining marriages allow. You must honour the bid even if you split a pair. You cannot bluff again. On the barrel the minimum is ${WIN_SCORE - BARREL_SCORE}.`
    },
    guideResign: { ru: "Роспись", en: "Resigning a contract" },
    guideResignText: { ru: "До первого хода заказчик вне бочки может расписаться — отказаться от розыгрыша. Он теряет весь заказ. Каждый играющий соперник вне бочки получает половину с округлением до пяти. Ровно посередине округляют вниз.", en: "Before the first card is played, the contract holder may resign unless on the barrel. They lose the full contract. Each active opponent off the barrel gets half, rounded to the nearest five with ties rounded down." },
    guideResignTwo: { ru: "При заказе 125 вы теряете 125, соперник получает 60. Невыбранный прикуп остаётся закрытым.", en: "Resign a contract of 125 and you lose 125. Your opponent gains 60. The other talon stays face down." },
    guideResignMany: { ru: "При заказе 125 вы теряете 125, а оба соперника получают по 60.", en: "Resign a contract of 125 and you lose 125. Both opponents gain 60 each." },
    guideResignDealer: { ru: "Сдающий вне бочки получает очки прикупа вместо половины заказа.", en: "The dealer scores the talon instead of half the contract unless on the barrel." },
    guideTricks: { ru: "Розыгрыш взяток", en: "Playing tricks" },
    guideTrickText: {
        ru: "Взятка — это один круг, в котором каждый играющий кладёт по карте. Заказчик ходит первым и задаёт масть. Победитель забирает очки всех карт и начинает следующую взятку.",
        en: "A trick is one card from each active player. The contract holder leads first and sets the suit to follow. Whoever wins takes the points on all the cards and leads the next trick."
    },
    guideTrickCount: { ru: "В раздаче {tricks} взяток. В каждой по {cards} карты.", en: "There are {tricks} tricks in a round, with {cards} cards in each trick." },
    guideTrump: { ru: "Козырь — масть, которая бьёт любую карту другой масти. До первого обычного марьяжа козыря нет. Взятку берёт старший козырь, а если козырей на столе нет, старшая карта первой масти.", en: "Trump is a suit that beats every other suit. Each round starts without a trump suit. The highest trump wins the trick. If nobody plays a trump, the highest card of the suit led wins." },
    guideFollow: { ru: "Отвечайте в масть. Если её нет, по стандартным правилам сыграйте козырь, а если и его нет, любую карту. Из допустимых карт выберите ту, которая бьёт текущую лучшую, если это возможно.", en: "Follow suit if you can. Under the standard rules, play a trump if you cannot follow suit. With neither, play any card. Among your legal cards, you must beat the current winner if you can." },
    guideTrickTwo: { ru: "Король треф открывает взятку. Десятка треф старше и забирает {points} очков.", en: "The king of clubs leads. The ten of clubs beats it and takes {points} points." },
    guideTrickThree: { ru: "После короля треф сыграли десятку и девятку треф. Десятка берёт все {points} очков.", en: "The king of clubs leads, followed by the ten and nine of clubs. The ten takes all {points} points." },
    guideLastTalon: { ru: "После последней взятки открывается оставшийся прикуп. Победитель этой взятки получает ещё и очки его карт, без бонусов за пары.", en: "The remaining talon is revealed after the last trick. Whoever wins that trick also scores the card points in the talon, with no marriage bonus." },
    guideForeign: { ru: "По умолчанию нельзя начать взятку с козыря, который объявил соперник, пока есть другие масти. На ответный ход это ограничение не распространяется.", en: "By default you cannot lead a trump declared by an opponent while you hold other suits. This restriction applies only to the lead." },
    guideMarriages: { ru: "Марьяжи и козырь", en: "Marriages and trump" },
    guideMarriageText: {
        ru: "По умолчанию сначала нужно взять хотя бы одну взятку. Когда ходите первым, сыграйте короля или даму и объявите марьяж, пока обе карты ещё в руке. Вы сразу получаете бонус, и эта масть становится козырной уже в текущей взятке.",
        en: "Under the standard rules you must win a trick first. When you lead, declare the marriage as you play the king or queen while you still hold both. You earn the bonus immediately and the suit becomes trump for this very trick."
    },
    guideNewTrump: { ru: "Объявлять пару необязательно. Новый марьяж меняет козырь и его владельца. Уже полученные бонусы сохраняются.", en: "Declaring is optional. A new regular marriage changes the trump suit and its owner. You keep any bonuses already earned." },
    guideAces: { ru: "Тузовый марьяж — четыре туза в одной руке. Объявите его при заходе с туза. Вы получите {bonus} очков. Козырь и его владелец останутся прежними.", en: "An ace marriage means holding all four aces. Declare it when leading an ace to earn {bonus} points. The trump suit and its owner stay the same." },
    guideScoring: { ru: "Подсчёт очков", en: "Scoring" },
    guideScoreText: { ru: "Сложите очки выигранных карт и объявленных марьяжей. Вне бочки заказчик прибавляет к общему счёту ровно заказ, если набрал достаточно, и вычитает его целиком, если не хватило хотя бы очка. Заказ проверяют до округления.", en: "Add the points from cards you won and marriages you declared. Off the barrel, the contract holder gains exactly the contract amount for reaching the target or loses it all for falling even one point short. The exact score counts before rounding." },
    guideScoreExample: { ru: "Заказ 110 · набрано {points}", en: "Contract 110 · earned {points}" },
    guideOthers: { ru: "Играющие соперники вне бочки записывают свои очки с округлением до ближайших пяти. Например, 62 дают 60, а 63 дают 65.", en: "Active opponents off the barrel record their own points rounded to the nearest five. For example, 62 becomes 60 and 63 becomes 65." },
    guideDealerScore: { ru: "Сдающий вне бочки получает очки исходного прикупа, включая бонус за обычный марьяж. Это действует и при росписи. Например, король и дама червей с девяткой дают 107, в счёт идут 105. При отмене раздачи начисления нет.", en: "Off the barrel, the dealer scores the original talon, including any regular marriage, even if the contract is resigned. The king and queen of hearts plus a nine are worth 107, rounded to 105. A cancelled round earns the dealer nothing." },
    guideDealerPlays: { ru: "Сдающий играет и записывает очки на общих основаниях.", en: "The dealer plays and scores just like any other player." },
    guideExtras: { ru: "Дополнительные правила", en: "Extra rules" },
    guidePenalties: {
        ru: `За нарушение при снятии, доказанный блеф или неверный ход в DangerZone вы теряете ${PENALTY_POINTS} очков. На бочке вы теряете ${BARREL_PENALTY_POINTS} и сразу слетаете с неё.`,
        en: `A penalty at the cut, a proven bluff or an illegal play in DangerZone costs ${PENALTY_POINTS} points. On the barrel you lose ${BARREL_PENALTY_POINTS} and fall off immediately.`
    },
    guideBolts: {
        ru: `Если вы участвовали в розыгрыше и не взяли ни одной взятки, получите болт. Даже взятка на ноль очков спасает от болта. За ${BOLT_PENALTY_LIMIT} болта за партию спишут ${PENALTY_POINTS} очков и обнулят счётчик. На бочке счётчик заморожен. При росписи болтов нет.`,
        en: `Playing a round without winning a trick earns a bolt. Even a zero-point trick avoids one. Accumulate ${BOLT_PENALTY_LIMIT} bolts across rounds and you lose ${PENALTY_POINTS} points, then the counter resets. Bolts freeze on the barrel. A resignation gives no bolts.`
    },
    guideReset: {
        ru: `Если общий счёт стал ровно +${SCORE_RESET_VALUE} или −${SCORE_RESET_VALUE}, он обнуляется. При переходе с 550 на 570 ничего не происходит.`,
        en: `Landing exactly on +${SCORE_RESET_VALUE} or −${SCORE_RESET_VALUE} resets your total to zero. Going from 550 to 570 skips the reset.`
    },
    guideDanger: { ru: "Обычно недопустимые карты заблокированы. В DangerZone можно выбрать любую. Если подтвердить ход с нарушением, вы получите штраф, раздачу отменят и сменят сдающего. Для этого режима нужны штрафы.", en: "Normally illegal cards are blocked. DangerZone lets you select any card. Confirming an illegal play costs a penalty, cancels the round and passes the deal on. This mode requires penalties." },
    guideFinish: { ru: "Бочка и победа", en: "The barrel and victory" },
    guideStart: { ru: "Старт", en: "Start" },
    guideBarrel: { ru: "Бочка", en: "Barrel" },
    guideVictory: { ru: "Победа", en: "Victory" },
    guideEnter: {
        ru: `Как только вы достигаете или превышаете ${BARREL_SCORE}, счёт фиксируется на ${BARREL_SCORE}. Излишек сгорает. У вас есть ${BARREL_ATTEMPTS} попытки для победы. [[deal|Раздача]], в которой вы попали на бочку, в них не входит.`,
        en: `When you reach or pass ${BARREL_SCORE}, your score stops at ${BARREL_SCORE}. Extra points do not carry over. You get ${BARREL_ATTEMPTS} attempts. The [[deal|round]] that put you on the barrel does not count as one.`
    },
    guideWin: {
        ru: `Выиграйте [[bidding|торги]] и выполните весь [[contract|заказ]] за одну раздачу. Даже если вы выиграли торги на ${MIN_BID}, заказать нужно хотя бы ${WIN_SCORE - BARREL_SCORE}. При успехе у вас ${WIN_SCORE} очков и победа.`,
        en: `Win the [[bidding|bidding]] and fulfil the entire [[contract|contract]] in one round. Even if you win the bidding at ${MIN_BID}, you must declare at least ${WIN_SCORE - BARREL_SCORE}. Success gives you ${WIN_SCORE} points and wins the game.`
    },
    guideAttempts: {
        ru: `Каждая сыгранная вами раздача без победы расходует попытку, даже если вы проиграли торги. После последней неудачи счёт падает до ${BARREL_SCORE - BARREL_PENALTY_POINTS}. При пересдаче, отмене или [[resignation|росписи]] соперника попытка сохраняется.`,
        en: `Each round you play out without winning the game costs one attempt, even if you lost the bidding. After the last failed attempt you fall to ${BARREL_SCORE - BARREL_PENALTY_POINTS}. Redeals, cancellations and an opponent’s [[resignation|resignation]] do not use an attempt.`
    },
    guideFrozen: {
        ru: "Пока вы на бочке, очки за [[tricks|взятки]] и [[marriages|марьяжи]] помогают выполнить заказ. Карты из [[exchange|прикупа]] во взятках тоже учитываются. К общему счёту эти очки не прибавляются. При росписи соперника вы не получаете половину заказа.",
        en: "On the barrel, [[tricks|tricks]] and [[marriages|marriages]] count towards your contract, including points for [[exchange|talon]] cards won in tricks. These points do not increase your game total. You get no share of an opponent’s resigned contract."
    },
    guideDealerBarrel: { ru: "Сдающий на бочке пропускает раздачу без очков за прикуп и сохраняет попытку.", en: "A dealer on the barrel sits out without scoring the talon or using an attempt." },
    guideDisplace: { ru: "Если на бочку претендуют несколько игроков", en: "What if several players reach the barrel?" },
    guideTie: {
        ru: `Новый игрок на бочке вытесняет прежнего, и тот получает ${BARREL_SCORE - BARREL_PENALTY_POINTS}. Если одновременно пришли несколько новых игроков, они и прежний владелец получают ${BARREL_SCORE - BARREL_PENALTY_POINTS}. Бочка свободна. Если владелец в этой раздаче победил, победа важнее вытеснения.`,
        en: `A newcomer knocks the previous occupant down to ${BARREL_SCORE - BARREL_PENALTY_POINTS}. If several newcomers arrive together, they and the previous occupant all drop to ${BARREL_SCORE - BARREL_PENALTY_POINTS}, leaving the barrel empty. If the occupant wins the game that round, victory takes priority.`
    },
    guideTips: { ru: "Тактика и советы", en: "Strategy & Tips" },
    guideTipsIntro: { ru: "Эти советы помогают выбирать ход, но не гарантируют победу. Учитывайте свою руку, число игроков, уже сыгранные карты и настройки партии.", en: "These tips can help you choose a play, but they do not guarantee a win. Consider your hand, the number of players, the cards already played, and your game settings." },
    guideTipOnTable: { ru: "На столе", en: "On the table" },
    guideTipInHand: { ru: "В руке", en: "In your hand" },
    guideTipAce: { ru: "Начните с туза, чтобы объявить марьяж", en: "Lead an ace to set up a marriage" },
    guideTipTrickWon: { ru: "Взятка выиграна", en: "Trick won" },
    guideTipAceCaption: { ru: "Туз пик берёт первую взятку. С червовой парой в руке на следующем заходе можно объявить марьяж на {bonus} очков.", en: "The ace of spades wins the first trick. If you hold the hearts pair, you can declare it for {bonus} points on your next lead." },
    guideTipAceText: { ru: "Первую взятку начинает заказчик. До первого обычного марьяжа козыря нет, поэтому первый ход тузом гарантирует взятку. Победитель начинает следующую. Если червовая пара осталась в руке, зайдите с короля или дамы и объявите марьяж. При уже объявленном козыре туз другой масти можно перебить козырем.", en: "The contract holder leads the first trick. There is no trump until the first regular marriage, so an opening ace is guaranteed to win. The winner leads again. If you still hold both hearts, lead the king or queen and declare the marriage. Once trump is set, a trump can beat an ace of another suit." },
    guideTipAceRule: { ru: "Если это правило отключено, объявить марьяж при заходе можно и до первой выигранной взятки.", en: "With this rule off, you can declare a marriage on the lead before winning a trick." },
    guideTipLow: { ru: "Не тратьте старшую карту без необходимости", en: "Save your high cards when you can" },
    guideTipLowCaption: { ru: "Вы ходите последним. Козырей во взятке нет, дамы треф достаточно, чтобы побить валета.", en: "You play last. No trump has been played, so the queen of clubs is enough to beat the jack." },
    guideTipLowText: { ru: "Сохраните короля и туза для следующих взяток. Если после вас ещё ходят соперники, старшая карта может быть оправдана.", en: "Keep the king and ace for later tricks. A higher card may be worth playing if opponents still have to act after you." },
    guideTipTrump: { ru: "Берегите козыри", en: "Make your trumps count" },
    guideTipTrumpCaption: { ru: "Бубны — козыри. У вас нет треф, вы ходите последним, и бубновой девятки достаточно, чтобы взять взятку.", en: "Diamonds are trump. You have no clubs and play last, so the nine of diamonds is enough to take the trick." },
    guideTipTrumpText: { ru: "Если допустимый младший козырь гарантирует взятку, сохраните старший. Когда взять взятку невозможно, иногда стоит сыграть младшую допустимую карту. Сначала отвечайте в масть. При включённом «Обязательном козыре» и отсутствии нужной масти сыграйте козырь, если он есть. Если включено «Обязательно перебивать», бейте текущую лучшую карту, когда можете сделать это допустимым ходом.", en: "If a legal low trump is sure to win, save the higher one. When you cannot win, a low legal card can be a good choice. Follow suit first. With Must trump on, play a trump if you cannot follow suit and hold one. With Must beat on, beat the current winner whenever a legal card can do so." },
    guideTipTen: { ru: "Десятка сильнее короля", en: "A ten outranks a king" },
    guideTipTenCaption: { ru: "Десятка пик перебивает короля пик. В Тысяче десятка идёт сразу за тузом и выше короля, хотя в играх с полной колодой часто наоборот.", en: "The ten of spades beats the king of spades. In Thousand the ten ranks just below the ace, above the king. In many full-deck games the king ranks higher." },
    guideTipKeep: { ru: "Сохраняйте марьяжи при обмене", en: "Keep marriages together when passing" },
    guideTipKeepPair: { ru: "Оставить пару", en: "Keep the pair" },
    guideTipPassCards: { ru: "Передать", en: "Pass" },
    guideTipKeepOne: { ru: "Вдвоём можно оставить бубновую пару и отдать сопернику девятку треф.", en: "With two players, you can keep the diamonds pair and pass the nine of clubs to your opponent." },
    guideTipKeepTwo: { ru: "Втроём и вчетвером можно оставить бубновую пару и отдать девятку треф и валета пик, по одной карте каждому играющему сопернику.", en: "With three or four players, you can keep the diamonds pair and pass the nine of clubs and jack of spades, one card to each active opponent." },
    guideTipKeepText: { ru: "Передавать можно любые карты из руки, включая карты, которые у вас были до получения прикупа. Сохранять пару выгодно, если вы рассчитываете объявить марьяж. При необходимости её можно разбить.", en: "You can pass any cards in your hand, including cards you held before taking the talon. Keep the pair if you plan to declare it. You can split it if the situation calls for it." },
    guideTipBid: { ru: "Оцените, сможете ли выполнить заказ", en: "Judge whether you can make the contract" },
    guideTipBidCaption: { ru: "С одним червовым марьяжем обычный предел ставки — {base} + {bonus} = {limit} очков. Если закажете столько, эти очки ещё нужно набрать.", en: "With only a hearts marriage, the usual bid limit is {base} + {bonus} = {limit} points. If that is your contract, you still need to earn those points." },
    guideTipBidText: { ru: "Марьяж ещё нужно объявить, а для этого может понадобиться взятка. При обмене часть карт уйдёт соперникам. После победы в торгах снизить ставку нельзя. Если вне бочки вы не выполните заказ, его размер вычтут из общего счёта.", en: "You still need to declare the marriage, which may require winning a trick first. Some cards will go to opponents during the exchange. After winning the bidding you cannot lower your bid. If you miss a contract off the barrel, the full contract is deducted from your game score." },
    guideTipTrack: { ru: "Запоминайте вышедшие карты", en: "Remember which cards have been played" },
    guideTipTrackCaption: { ru: "Туз и десятка треф уже сыграны. Король треф теперь старший в этой масти.", en: "The ace and ten of clubs have been played. The king is now the highest remaining club." },
    guideTipTrackText: { ru: "По вышедшим картам проще понять, какие карты в руке стали сильнее. Вдвоём часть оставшихся карт может лежать в закрытом прикупе. Даже старшую карту масти может побить козырь.", en: "Remembering played cards helps you tell which cards in your hand have become stronger. With two players, some unplayed cards may be in the face-down talon. A trump can still beat the highest card of another suit." },
    guideTipLast: { ru: "Последняя взятка вдвоём", en: "The last trick with two players" },
    guideTipLastCaption: { ru: "Король треф выигрывает показанную последнюю взятку. Её победитель получает также карточные очки невыбранного прикупа.", en: "The king of clubs wins this final trick. Its winner also scores the card points in the unchosen talon." },
    guideTipLastText: { ru: "Иногда стоит приберечь сильную карту для последней взятки. Решайте по руке и по тому, какие карты уже вышли.", en: "Sometimes it pays to save a strong card for the last trick. Judge by your hand and the cards already played." }
} as const;
