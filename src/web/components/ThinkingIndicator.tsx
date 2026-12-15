import type { ReactElement } from "react";

export function ThinkingIndicator({ label }: { readonly label?: string }): ReactElement {
    return (<span className="thinking-indicator" role={label === undefined ? undefined : "img"} aria-label={label} aria-hidden={label === undefined || undefined}><i/><i/><i/></span>);
}
