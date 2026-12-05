import React, { useId, useLayoutEffect, useRef } from 'react';
import './ActionDialog.css';

/** Native modal, mounted only while an action or feedback is open. */
export default function ActionDialog({
    title, children, onClose, onConfirm, confirmLabel = 'Confirm',
    busyLabel = 'Processing...', busy = false, danger = false,
    error = '', closeLabel = 'Close'
}) {
    const ref = useRef(null);
    const closeRef = useRef(null);
    const headingRef = useRef(null);
    const titleId = useId();
    const errorId = useId();
    const isConfirmation = Boolean(onConfirm);

    useLayoutEffect(() => {
        const dialog = ref.current;
        const trigger = document.activeElement;
        const scrollRoot = document.documentElement;
        const oldOverflow = scrollRoot.style.overflow;
        const oldGutter = scrollRoot.style.scrollbarGutter;
        if (window.innerWidth > scrollRoot.clientWidth) {
            scrollRoot.style.scrollbarGutter = 'stable';
        }
        scrollRoot.style.overflow = 'hidden';
        dialog.showModal();
        closeRef.current?.focus({ preventScroll: true });
        return () => {
            if (dialog.open) dialog.close();
            scrollRoot.style.overflow = oldOverflow;
            scrollRoot.style.scrollbarGutter = oldGutter;
            if (trigger instanceof HTMLElement && trigger.isConnected && !trigger.matches(':disabled')) {
                trigger.focus({ preventScroll: true });
            } else if (document.activeElement === document.body) {
                // The action may have removed its originating row.
                const fallback = dialog.closest('.lfm-app')?.querySelector('h1')
                    || document.querySelector('.lfm-app h1');
                if (fallback instanceof HTMLElement) {
                    const previous = fallback.getAttribute('tabindex');
                    fallback.setAttribute('tabindex', '-1');
                    fallback.focus({ preventScroll: true });
                    if (previous === null) fallback.removeAttribute('tabindex');
                    else fallback.setAttribute('tabindex', previous);
                }
            }
        };
    }, []);

    // When a confirmation becomes a completion message, focus its Close button.
    useLayoutEffect(() => {
        if (busy) headingRef.current?.focus({ preventScroll: true });
        else closeRef.current?.focus({ preventScroll: true });
    }, [isConfirmation, busy]);

    return (
        <dialog ref={ref} className="lfm-action-dialog"
            aria-labelledby={titleId} aria-describedby={error ? errorId : undefined}
            onCancel={event => {
                event.preventDefault();
                if (!busy) onClose();
            }}>
            <header className="lfm-dialog-header">
                <h2 id={titleId} ref={headingRef} tabIndex={-1}>{title}</h2>
            </header>
            <div className="lfm-dialog-body" aria-busy={busy}>
                {children}
                {error && <div id={errorId} className="alert alert-danger lfm-dialog-error" role="alert">{error}</div>}
                {busy && <p className="lfm-dialog-progress" role="status">
                    <span className="spinner-border spinner-border-sm" aria-hidden="true" /> {busyLabel}
                </p>}
            </div>
            <footer className="lfm-dialog-footer">
                <button ref={closeRef} type="button" className={isConfirmation ? 'btn btn-outline-secondary' : 'btn btn-primary'}
                    disabled={busy} onClick={onClose}>
                    {isConfirmation ? 'Cancel' : closeLabel}
                </button>
                {isConfirmation && <button type="button"
                    className={`btn ${danger ? 'btn-danger' : 'btn-primary'}`}
                    disabled={busy} onClick={onConfirm}>
                    {busy ? busyLabel : confirmLabel}
                </button>}
            </footer>
        </dialog>
    );
}
