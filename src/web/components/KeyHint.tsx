import type { ReactElement } from "react";
import { usePreferences } from "../preferences/context.ts";

export function KeyHint({ keyName, stacked = false }: { readonly keyName: string; readonly stacked?: boolean }): ReactElement | null {
    const { preferences: { accessibility } } = usePreferences();
    if (!accessibility.showKeyHints || (!accessibility.enableLetterShortcuts && /^[A-Z]$/.test(keyName)))
        return null;

    if (stacked)
        return (<kbd className="key-hint action-key-hint" aria-hidden="true">{keyName}</kbd>);

    return (<> <kbd className="key-hint" aria-hidden="true">({keyName})</kbd></>);
}
