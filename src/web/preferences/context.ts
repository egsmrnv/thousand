import { createContext, useContext } from "react";
import type { UserPreferences } from "./types.ts";

type PreferencesContextValue = {
    readonly preferences: UserPreferences;
    readonly onChange: (preferences: UserPreferences) => void;
};

export const PreferencesContext = createContext<PreferencesContextValue | null>(null);

export function usePreferences(): PreferencesContextValue {
    const context = useContext(PreferencesContext);
    if (context === null)
        throw new Error("Preferences context is missing.");

    return context;
}
