import { useLayoutEffect, useRef, useState } from "react";
import type { KeyboardEvent, MouseEvent, PointerEvent, ReactElement, ReactNode, SyntheticEvent } from "react";

import { Icon } from "../PlayingCard.tsx";
import { useTranslation } from "../locale-context.ts";
import { KeyHint } from "./KeyHint.tsx";

type ModalDialogProps = {
    readonly id: string;
    readonly title: string;
    readonly open: boolean;
    readonly className?: string;
    readonly onDismiss?: () => void;
    readonly closeLabel?: string;
    readonly closeShortcut?: "Q";
    readonly allowTablePreview?: boolean;
    readonly onKeyDown?: (event: KeyboardEvent<HTMLDialogElement>) => void;
    readonly children: ReactNode;
};

export function ModalDialog({ id, title, open, className = "", onDismiss, closeLabel, closeShortcut, allowTablePreview = false, onKeyDown, children }: ModalDialogProps): ReactElement {
    const { t } = useTranslation();
    const dialogRef = useRef<HTMLDialogElement>(null);
    const backdropPress = useRef(false);
    const keyboardInput = useRef(false);
    const previewToggle = useRef<HTMLButtonElement>(null);
    const [mousePreview, setMousePreview] = useState(false);
    const [tableView, setTableView] = useState(false);
    const required = onDismiss === undefined;
    const canPreview = required && allowTablePreview;
    const previewing = canPreview && (mousePreview || tableView);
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

    function previewOnLeave(event: PointerEvent<HTMLDivElement>): void {
        // Keep keyboard focus and the browser's native input popups readable.
        // Сохраняем читаемость при работе с клавиатурой и нативными списками.
        if (canPreview && !tableView && event.pointerType === "mouse" && !keyboardInput.current && !event.currentTarget.querySelector(":focus-visible, select:focus, input:focus, textarea:focus, [contenteditable]:focus, [role=combobox]:focus"))
        {
            if (event.currentTarget.contains(document.activeElement))
                previewToggle.current?.focus({ preventScroll: true });

            setMousePreview(true);
        }
    }

    function handlePreviewKey(event: KeyboardEvent<HTMLDialogElement>): void {
        if (event.altKey || event.ctrlKey || event.metaKey || (event.shiftKey && event.key !== "Tab") || event.nativeEvent.isComposing)
            return;

        keyboardInput.current = true;
        if (mousePreview && !tableView)
        {
            setMousePreview(false);
            if (event.key !== "Tab")
                event.preventDefault();
        }
    }

    return (
        <dialog ref={dialogRef} id={id} className="modal-overlay" aria-labelledby={titleId} data-auxiliary={!required || undefined} data-preview={previewing} onCancel={handleCancel} onPointerDown={event => { backdropPress.current = event.target === event.currentTarget && event.button === 0; }} onPointerCancel={() => { backdropPress.current = false; }} onClick={handleBackdropClick} onKeyDownCapture={canPreview ? handlePreviewKey : undefined} onKeyDown={onKeyDown}>
            <div className={`modal-frame ${className}`}>
                <div className="modal-surface scroll-panel" onPointerEnter={event => { if (event.pointerType === "mouse" && canPreview) setMousePreview(false); }} onPointerMove={event => { if (event.pointerType === "mouse") keyboardInput.current = false; }} onPointerLeave={previewOnLeave}>
                    <header className="modal-header">
                        <h2 id={titleId}>{title}</h2>
                        {!required && (<button type="button" className="modal-close" aria-label={closeLabel} aria-keyshortcuts={closeShortcut} onClick={onDismiss}><Icon name="x"/>{closeShortcut && <KeyHint keyName={closeShortcut}/>}</button>)}
                    </header>
                    <div inert={previewing}>{children}</div>
                </div>
                {canPreview && (<button ref={previewToggle} type="button" className="table-view-toggle" role="switch" aria-checked={tableView} onClick={event => { event.currentTarget.focus(); setMousePreview(false); setTableView(!tableView); }}><span className="table-view-track" aria-hidden="true"/>{t("viewTable")}</button>)}
            </div>
        </dialog>
    );
}
