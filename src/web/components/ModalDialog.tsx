import { useLayoutEffect, useRef } from "react";
import type { KeyboardEvent, MouseEvent, ReactElement, ReactNode, SyntheticEvent } from "react";

import { Icon } from "../PlayingCard.tsx";
import { KeyHint } from "./KeyHint.tsx";

type ModalDialogProps = {
    readonly id: string;
    readonly title: string;
    readonly open: boolean;
    readonly className?: string;
    readonly onDismiss?: () => void;
    readonly closeLabel?: string;
    readonly closeShortcut?: "Q";
    readonly onKeyDown?: (event: KeyboardEvent<HTMLDialogElement>) => void;
    readonly children: ReactNode;
};

export function ModalDialog({ id, title, open, className = "", onDismiss, closeLabel, closeShortcut, onKeyDown, children }: ModalDialogProps): ReactElement {
    const dialogRef = useRef<HTMLDialogElement>(null);
    const backdropPress = useRef(false);
    const required = onDismiss === undefined;
    const titleId = `${id}-title`;

    useLayoutEffect(() => {
        const dialog = dialogRef.current;
        if (!open || dialog === null)
            return;

        dialog.showModal();
        dialog.querySelector<HTMLElement>("[data-modal-initial-focus]")?.focus();

        return () => { if (dialog.open) dialog.close(); };
    }, [open]);

    function handleCancel(event: SyntheticEvent<HTMLDialogElement>): void {
        event.preventDefault();
        event.stopPropagation();
        onDismiss?.();
    }

    function handleBackdropClick(event: MouseEvent<HTMLDialogElement>): void {
        if (backdropPress.current && event.target === event.currentTarget)
            onDismiss?.();
        backdropPress.current = false;
    }

    return (
        <dialog ref={dialogRef} id={id} className="modal-overlay" aria-labelledby={titleId} data-auxiliary={!required || undefined} onCancel={handleCancel} onPointerDown={event => { backdropPress.current = event.target === event.currentTarget && event.button === 0; }} onPointerCancel={() => { backdropPress.current = false; }} onClick={handleBackdropClick} onKeyDown={onKeyDown}>
            <div className={`modal-frame ${className}`}>
                <div className="modal-surface scroll-panel">
                    <header className="modal-header">
                        <h2 id={titleId}>{title}</h2>
                        {!required && (<button type="button" className="modal-close" aria-label={closeLabel} aria-keyshortcuts={closeShortcut} onClick={onDismiss}><Icon name="x"/>{closeShortcut && <KeyHint keyName={closeShortcut}/>}</button>)}
                    </header>
                    <div>{children}</div>
                </div>
            </div>
        </dialog>
    );
}
