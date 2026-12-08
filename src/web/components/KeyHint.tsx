import type { ReactElement } from "react";

export function KeyHint({ keyName, stacked = false }: { readonly keyName: string; readonly stacked?: boolean }): ReactElement {
    if (stacked)
        return (<kbd className="key-hint action-key-hint" aria-hidden="true">{keyName}</kbd>);

    return (<> <kbd className="key-hint" aria-hidden="true">({keyName})</kbd></>);
}
