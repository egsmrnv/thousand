import { useState, useRef, useEffect, useLayoutEffect, useCallback, useSyncExternalStore } from "react";
import type { ReactElement } from "react";

import type { BotId } from "../bots/index.ts";
import type { GamePhase } from "thousand-game";
import { GAME_PHASES } from "thousand-game";

import type { AccountInfo } from "../multiplayer/profile.ts";
import { soloRandom } from "../multiplayer/solo.ts";
import type { SoloReplay } from "../multiplayer/solo.ts";
import { ACCOUNT_ENABLED, account, completeExternalAccountChange, hasAccountChangeChannel, subscribeAccountChanges, syncResults } from "./game/account.ts";
import { RoomSetup } from "./screens/RoomSetup.tsx";
import { ScreenFrame } from "./screens/ScreenFrame.tsx";
import { DuelScreen } from "./screens/DuelScreen.tsx";
import { initialDuel, LOCAL_DUELS } from "./game/duel.ts";
import type { DuelLaunch } from "./game/duel.ts";
import { MainMenu } from "./screens/MainMenu.tsx";
import { ConfigurationScreen } from "./screens/ConfigurationScreen.tsx";
import { OpponentSelection } from "./screens/OpponentSelection.tsx";
import { GameScreen } from "./screens/GameScreen.tsx";
import { GameHistoryScreen } from "./screens/HistoryScreens.tsx";
import { InformationScreen } from "./screens/InformationScreen.tsx";

import type { GameConfiguration, GameSetup, GameController, TableObservation } from "./game/types.ts";
import { createGameController } from "./game/controller.ts";
import { createArchiveEntry, readGameArchive, storeGameArchive } from "./game/archive.ts";

import { useAppAudio } from "./audio/useGameAudio.ts";
import { PreferencesContext } from "./preferences/context.ts";
import { readPreferences, storePreferences } from "./preferences/storage.ts";
import { backgroundOwnerKey } from "./preferences/personal-background-store.ts";
import { usePersonalBackground } from "./preferences/usePersonalBackground.ts";
import type { UserPreferences } from "./preferences/types.ts";
import { translate } from "./i18n.ts";
import { getMotionPolicy, readSystemMotion, subscribeToSystemMotion } from "./motion.ts";

// ##############
// Application navigation.
// Навигация приложения.
// ##############

type AppScreen = | { readonly kind: "account" } | { readonly kind: "duel"; readonly launch: DuelLaunch } | { readonly kind: "menu" } | { readonly kind: "configuration" } | { readonly kind: "opponents" } | { readonly kind: "game" } | { readonly kind: "history" } | { readonly kind: "rules" } | { readonly kind: "about" };

type GameSession = {
    readonly personal?: { readonly owner: string; readonly replay: SoloReplay };
    readonly training: boolean;
    readonly seenLessons: Set<GamePhase>;
    readonly configuration: GameConfiguration;
    readonly controller: GameController;
};

function createSession(configuration: GameConfiguration, owner?: string, training = false): GameSession {
    if (ACCOUNT_ENABLED && owner) {
        const [deck, bots] = crypto.getRandomValues(new Uint32Array(2));
        const game = createGameController(configuration, soloRandom(deck, bots));
        const replay: SoloReplay = { id: game.sessionId, configuration, deck, bots, commands: [] };
        const controller: GameController = { ...game, record: command => replay.commands.push(command) };
        return { training, configuration, controller, seenLessons: new Set(), personal: { owner, replay } };
    }
    return { configuration, training, seenLessons: new Set(), controller: createGameController(configuration) };
}

function handleShortcut(event: KeyboardEvent): void {
    if (event.defaultPrevented || event.isComposing || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey)
        return;

    const main = document.querySelector("main");
    const target = event.target instanceof HTMLElement ? event.target : null;
    if (event.repeat)
    {
        if (event.key === "Enter" && target?.closest("button"))
            event.preventDefault();

        return;
    }

    if (main === null || target?.closest("input:not([type=radio], [type=checkbox]), select:not(.cut-controls select), textarea, [contenteditable]"))
        return;

    let shortcut: string;
    switch (event.code) {
        case "KeyQ": shortcut = "Q"; break;
        case "KeyR": shortcut = "R"; break;
        case "KeyS": shortcut = "S"; break;
        case "KeyH": shortcut = "H"; break;
        default:
            if (event.key !== "Enter" || target?.closest("button, a[href], summary")) return;
            shortcut = "Enter";
    }

    const scope = main.querySelector("dialog[open][data-auxiliary]") ?? main.querySelector("dialog[open]") ?? main;
    const button = scope.querySelector<HTMLButtonElement>(`button[aria-keyshortcuts="${shortcut}"]:not(:disabled, [inert] *, dialog:not([open]) *)`);
    if (button === null)
        return;

    event.preventDefault();
    button.click();
}

// ##############
// Browser application.
// Браузерное приложение.
// ##############

export function App(): ReactElement {
    const [screen, setScreen] = useState<AppScreen>(() => {
        if (ACCOUNT_ENABLED && (location.hash === "#profile" || location.hash === "#auth-error"))
            return { kind: "account" };
        const launch = initialDuel();
        return launch ? { kind: "duel", launch } : { kind: "menu" };
    });
    const [identity, setIdentity] = useState<AccountInfo>();
    const [warning, setWarning] = useState<"accountOffline" | "accountPending">();
    const [backgroundOwner, setBackgroundOwner] = useState<string>();
    const refreshAccount = useRef<(hide: boolean) => void>(() => {});
    const previousScreen = useRef(screen.kind);
    useEffect(() => {
        if (!ACCOUNT_ENABLED) return;
        let active = true;
        let revision = 0;
        let timer: ReturnType<typeof setTimeout> | undefined;
        const changes = new Set<string>();

        async function refresh(hide: boolean): Promise<void> {
            const request = ++revision;
            if (hide) setBackgroundOwner(undefined);
            if (changes.size) return;
            try {
                const info = await account({ kind: "info" });
                if (!active || request !== revision) return;
                setIdentity(info);
                setBackgroundOwner(!info.signedIn ? backgroundOwnerKey(null) : info.owner ? backgroundOwnerKey(info.owner) : "offline");

                const saved = await syncResults(info.owner);
                if (active && request === revision) setWarning(saved ? undefined : "accountPending");
            } catch {
                if (active && request === revision) {
                    setBackgroundOwner("offline");
                    setWarning("accountOffline");
                }
            }
        }

        // Auth requests can race an older profile response in this tab and in other tabs.
        // Запрос смены аккаунта может опередить старый ответ профиля в этой и других вкладках.
        const unsubscribe = subscribeAccountChanges(({ id, changing }) => {
            if (changing) changes.add(id);
            else changes.delete(id);
            clearTimeout(timer);
            if (changes.size) {
                revision++;
                setBackgroundOwner(undefined);
                // A tab may close during a request. Recover after the account request timeout.
                // Вкладка может закрыться во время запроса. Восстанавливаемся после его тайм-аута.
                timer = setTimeout(() => { changes.clear(); void refresh(true); }, 20000);
            } else void refresh(true);
        });
        // A native file picker can restore window focus without hiding the page.
        // Нативный выбор файла возвращает фокус, не обязательно скрывая страницу.
        const focus = () => { void refresh(!hasAccountChangeChannel()); };
        const visible = () => {
            if (document.visibilityState === "visible") void refresh(true);
            else {
                revision++;
                setBackgroundOwner(undefined);
            }
        };

        refreshAccount.current = hide => { void refresh(hide); };
        completeExternalAccountChange();
        void refresh(true);
        window.addEventListener("focus", focus);
        document.addEventListener("visibilitychange", visible);
        return () => {
            active = false;
            clearTimeout(timer);
            unsubscribe();
            refreshAccount.current = () => {};
            window.removeEventListener("focus", focus);
            document.removeEventListener("visibilitychange", visible);
        };
    }, []);

    useEffect(() => {
        if (previousScreen.current !== "menu" && screen.kind === "menu")
            refreshAccount.current(false);
        previousScreen.current = screen.kind;
    }, [screen.kind]);

    function profileChanged(info: AccountInfo): void {
        setIdentity(info);
        const owner = !info.signedIn ? backgroundOwnerKey(null) : info.owner ? backgroundOwnerKey(info.owner) : "offline";
        if (owner !== backgroundOwner)
            refreshAccount.current(true);
    }

    const personal = usePersonalBackground(ACCOUNT_ENABLED ? backgroundOwner : backgroundOwnerKey(null), backgroundOwner !== "offline");

    const [preferences, setPreferences] = useState(readPreferences);
    const [startTraining, setStartTraining] = useState(false);
    const [setup, setSetup] = useState<GameSetup>(() => createSetup(preferences));
    const [session, setSession] = useState<GameSession | null>(null);
    const [archive, setArchive] = useState(readGameArchive);
    const [archiveSaved, setArchiveSaved] = useState(true);
    const savedArchive = useRef(archive);
    const [finishedLog, setFinishedLog] = useState<{ id: string; notices: TableObservation["notices"] } | null>(null);
    const { general: { language }, accessibility: { reducedMotion, textSize } } = preferences;
    const systemReduced = useSyncExternalStore(subscribeToSystemMotion, readSystemMotion);
    const motion = getMotionPolicy(reducedMotion, systemReduced);
    const gameAudio = useAppAudio(preferences.audio, screen.kind === "game" || screen.kind === "duel");

    // ##############
    // Document localization.
    // Локализация документа.
    // ##############

    useEffect(() => {
        const title = translate(language, "pageTitle");
        const description = translate(language, "pageDescription");
        const imageAlt = translate(language, "pageImageAlt");
        const [locale, alternateLocale] = language === "ru" ? ["ru_RU", "en_US"] : ["en_US", "ru_RU"];
        const metadata = {
            "meta[name='description']": description,
            "meta[property='og:title']": title,
            "meta[property='og:description']": description,
            "meta[property='og:image:alt']": imageAlt,
            "meta[property='og:locale']": locale,
            "meta[property='og:locale:alternate']": alternateLocale,
            "meta[name='twitter:title']": title,
            "meta[name='twitter:description']": description,
            "meta[name='twitter:image:alt']": imageAlt
        };

        document.documentElement.lang = language;
        if (screen.kind !== "duel")
            document.title = title;
        for (const [selector, content] of Object.entries(metadata))
            document.head.querySelector(selector)?.setAttribute("content", content);
    }, [language, screen.kind]);

    useLayoutEffect(() => {
        if (motion.gameAnimations)
            document.documentElement.removeAttribute("data-reduced-motion");
        else
            document.documentElement.dataset.reducedMotion = motion.interfaceMotion ? "game" : "all";
    }, [motion.gameAnimations, motion.interfaceMotion]);

    useEffect(() => {
        document.documentElement.dataset.textSize = String(textSize);
    }, [textSize]);

    useEffect(() => {
        const selector = screen.kind === "menu" ? ".start-menu-button" : "main h1";
        document.querySelector<HTMLElement>(selector)?.focus();
    }, [screen.kind]);

    useEffect(() => {
        document.addEventListener("keydown", handleShortcut);
        return () => document.removeEventListener("keydown", handleShortcut);
    }, []);

    // ##############
    // User preferences.
    // Пользовательские настройки.
    // ##############

    useEffect(() => {
        storePreferences(preferences);
    }, [preferences]);

    useEffect(() => {
        if (savedArchive.current === archive)
            return;

        savedArchive.current = archive;
        setArchiveSaved(storeGameArchive(archive));
    }, [archive]);

    const archiveFinishedGame = useCallback((observation: TableObservation): void => {
        if (session === null || observation.phase !== GAME_PHASES.FINISHED)
            return;

        if (ACCOUNT_ENABLED && session.personal) {
            void syncResults(session.personal.owner, session.personal.replay).then(saved => {
                if (!saved) setWarning("accountPending");
            });
            return;
        }

        const entry = createArchiveEntry(session.controller.sessionId, observation, session.controller.getBotId);
        setFinishedLog({ id: entry.id, notices: observation.notices });
        setArchive(current => current.some(game => game.id === entry.id) ? current : [entry, ...current]);
    }, [session]);

    // ##############
    // Application navigation.
    // Навигация приложения.
    // ##############

    function openMenu(): void {
        if (screen.kind === "account")
            history.replaceState(null, "", location.pathname);
        if (session?.controller.getObservation().phase === GAME_PHASES.FINISHED)
            setSession(null);

        setScreen({ kind: "menu" });
    }

    function continueGame(): void {
        if (session !== null && session.personal?.owner === identity?.owner && session.controller.getObservation().phase !== GAME_PHASES.FINISHED)
            setScreen({ kind: "game" });
    }

    function openConfiguration(): void {
        setScreen({ kind: "configuration" });
    }

    function openNewGame(training = false): void {
        setStartTraining(training);
        setSetup(createSetup(preferences));
        openConfiguration();
    }

    function openOpponents(): void {
        setScreen({ kind: "opponents" });
    }

    function openGame(opponents: readonly BotId[]): void {
        // (!) Replace the current session only after confirmation and successful initialization.
        // (!) Заменяем текущую сессию только после подтверждения и успешной инициализации.
        if (session !== null && session.controller.getObservation().phase !== GAME_PHASES.FINISHED && !window.confirm(translate(language, "confirmReplaceGame")))
            return;

        setSession(createSession({ playerCount: setup.playerCount, rules: { ...setup.rules }, opponents: [...opponents] }, identity?.owner, startTraining && !preferences.gameplay.training));
        setFinishedLog(null);
        setScreen({ kind: "game" });
    }

    /**
     * Creates a new game session with the same configuration.
     * Создаёт новую игровую сессию с прежней конфигурацией.
     */
    function replayGame(): void {
        if (session === null)
            return;

        setSession(createSession(session.configuration, identity?.owner));
        setFinishedLog(null);
    }

    // ##############
    // Screen rendering.
    // Отображение экранов.
    // ##############

    function renderScreen(): ReactElement {
        switch (screen.kind) {
            case "menu": {
                const observation = session?.personal?.owner === identity?.owner ? session?.controller.getObservation() : undefined;
                const humanPlayer = observation?.players.find(player => player.playerId === observation.playerId);
                const activeGame = observation !== undefined && humanPlayer !== undefined && observation.phase !== GAME_PHASES.FINISHED ? { playerCount: observation.players.length, roundNumber: Math.max(1, observation.roundNumber), score: humanPlayer.totalPoints } : null;
                return (<MainMenu account={identity} warning={warning && translate(language, warning)} onAccount={ACCOUNT_ENABLED ? () => setScreen({ kind: "account" }) : undefined} activeGame={activeGame} onDuel={LOCAL_DUELS ? () => setScreen({ kind: "duel", launch: initialDuel() ?? { kind: "setup" } }) : undefined} onContinue={continueGame} onNewGame={() => openNewGame()} onTraining={() => openNewGame(true)} onHistory={() => setScreen({ kind: "history" })} onRules={() => setScreen({ kind: "rules" })} onAbout={() => setScreen({ kind: "about" })}/>);
            }

            case "account":
                if (!ACCOUNT_ENABLED)
                    throw new Error("Local server unavailable.");
                return (<ScreenFrame title={translate(language, identity?.signedIn ? "accountTitle" : "accountLogin")} onBack={openMenu}><RoomSetup previous={null} onIdentity={profileChanged} onTransfer={ticket => setScreen({ kind: "duel", launch: { kind: "transfer", ticket } })}/></ScreenFrame>);

            case "duel":
                if (!LOCAL_DUELS)
                    throw new Error("Local server unavailable.");
                return (<DuelScreen launch={screen.launch} gameAudio={gameAudio} onIdentity={profileChanged} onBack={openMenu}/>);

            case "configuration":
                return (<ConfigurationScreen setup={setup} onChange={setSetup} onContinue={openOpponents} onBack={openMenu}/>);

            case "opponents":
                return (<OpponentSelection setup={setup} onContinue={openGame} onBack={openConfiguration}/>);

            case "game":
                if (session === null)
                    throw new Error("Game session not found.");

                return (<GameScreen gameAudio={gameAudio} seenLessons={session.seenLessons} key={session.controller.sessionId} controller={session.controller} onExit={openMenu} onReplay={replayGame} onFinished={archiveFinishedGame}/>);

            case "history":
                return (<GameHistoryScreen owner={identity?.owner} archive={archive} saved={archiveSaved} finishedLog={finishedLog} onBack={openMenu}/>);

            case "rules":
            case "about":
                return (<InformationScreen kind={screen.kind} onBack={openMenu}/>);
        }
    }

    // A guided launch applies to this session only, including when resumed from the menu.
    // Разовый запуск обучения действует только в этой партии, включая возврат из меню.
    const temporaryTraining = screen.kind === "game" && session?.training === true;
    const visiblePreferences = temporaryTraining ? { ...preferences, gameplay: { ...preferences.gameplay, training: true } } : preferences;

    function changePreferences(next: UserPreferences): void {
        if (!temporaryTraining) {
            setPreferences(next);
            return;
        }

        if (!next.gameplay.training)
            setSession({ ...session, training: false });
        setPreferences({ ...next, gameplay: { ...next.gameplay, training: preferences.gameplay.training } });
    }

    return (
        <PreferencesContext.Provider value={{ ...personal, preferences: visiblePreferences, motion, audioPreview: gameAudio.preview, onChange: changePreferences }}>
            {renderScreen()}
        </PreferencesContext.Provider>
    );
}

function createSetup({ gameplay }: UserPreferences): GameSetup {
    return { playerCount: gameplay.defaultPlayerCount, rules: { ...gameplay.preferredRules } };
}
