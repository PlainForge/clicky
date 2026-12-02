import { useEffect, useRef } from "react";
import { AlertTriangle } from "lucide-react";
import Portal from "./Portal";

export interface ConfirmOptions {
    title: string;
    message: React.ReactNode;
    confirmLabel?: string;
    /** Red confirm button for destructive actions (default true) */
    danger?: boolean;
}

export default function ConfirmDialog({ title, message, confirmLabel = "Confirm", danger = true, onClose }:
    ConfirmOptions & { onClose: (ok: boolean) => void }) {
    const cancelRef = useRef<HTMLButtonElement>(null);
    const boxRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        // focus the safe choice first
        cancelRef.current?.focus();
        const onKey = (e: KeyboardEvent) => {
            if (e.key === "Escape") onClose(false);
            // keep keyboard focus inside the dialog
            if (e.key === "Tab" && boxRef.current) {
                const items = boxRef.current.querySelectorAll<HTMLElement>("button");
                const first = items[0];
                const last = items[items.length - 1];
                if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
                else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
            }
        };
        document.addEventListener("keydown", onKey);
        const prevOverflow = document.body.style.overflow;
        document.body.style.overflow = "hidden";
        return () => {
            document.removeEventListener("keydown", onKey);
            document.body.style.overflow = prevOverflow;
        };
    }, [onClose]);

    return (
        <Portal>
        <div className="modal-backdrop confirm-backdrop" onClick={() => onClose(false)}>
            <div
                ref={boxRef}
                className="modal card confirm-dialog"
                role="alertdialog"
                aria-modal="true"
                aria-labelledby="confirm-title"
                onClick={e => e.stopPropagation()}
            >
                <div className={`confirm-icon ${danger ? "danger" : ""}`}><AlertTriangle size={26} /></div>
                <h2 id="confirm-title">{title}</h2>
                <div className="confirm-message">{message}</div>
                <div className="confirm-buttons">
                    <button ref={cancelRef} className="btn ghost" onClick={() => onClose(false)}>Cancel</button>
                    <button className={`btn ${danger ? "danger-solid" : "primary"}`} onClick={() => onClose(true)}>{confirmLabel}</button>
                </div>
            </div>
        </div>
        </Portal>
    );
}
