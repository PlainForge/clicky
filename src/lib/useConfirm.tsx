import { useCallback, useRef, useState } from "react";
import ConfirmDialog, { type ConfirmOptions } from "../components/ConfirmDialog";

interface Pending extends ConfirmOptions {
    resolve: (ok: boolean) => void;
}

/**
 * In-app replacement for window.confirm().
 *   const [confirmDialog, ask] = useConfirm();
 *   if (await ask({ title, message })) { ... }
 *   return <>{confirmDialog}...</>
 */
export function useConfirm(): [React.ReactNode, (o: ConfirmOptions) => Promise<boolean>] {
    const [pending, setPending] = useState<Pending | null>(null);
    const pendingRef = useRef<Pending | null>(null);

    const ask = useCallback((o: ConfirmOptions) => new Promise<boolean>(resolve => {
        pendingRef.current = { ...o, resolve };
        setPending(pendingRef.current);
    }), []);

    const close = useCallback((ok: boolean) => {
        pendingRef.current?.resolve(ok);
        pendingRef.current = null;
        setPending(null);
    }, []);

    const dialog = pending ? <ConfirmDialog {...pending} onClose={close} /> : null;
    return [dialog, ask];
}

