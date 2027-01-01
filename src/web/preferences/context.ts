import { createContext, useContext } from "react";
import type { BackgroundPreview } from "../../multiplayer/protocol.ts";
import type { AudioPreview } from "../audio/useGameAudio.ts";
import type { UserPreferences } from "./types.ts";
import type { MotionPolicy } from "../motion.ts";

type PreferencesContextValue = {
    readonly personalBackground?: BackgroundPreview;
    readonly setPersonalBackground: (selection?: BackgroundPreview) => void;
    readonly preferences: UserPreferences;
    readonly audioPreview: AudioPreview;
    readonly motion: MotionPolicy;
    readonly onChange: (preferences: UserPreferences) => void;
};

export const PreferencesContext = createContext<PreferencesContextValue | null>(null);

export function usePreferences(): PreferencesContextValue {
    const context = useContext(PreferencesContext);
    if (context === null)
        throw new Error("Preferences context is missing.");

    return context;
}
