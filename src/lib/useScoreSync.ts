import { useSyncExternalStore } from "react";
import { scoreQueue } from "./firebaseService";
import { useMain } from "../contexts/MainContext";

/** Pending score state, updated instantly on every click. */
export function useScoreSync() {
    return useSyncExternalStore(scoreQueue.subscribe, scoreQueue.getState);
}

/** The user's points balance including clicks not yet saved. */
export function useLivePoints(): number {
    const { userData } = useMain();
    const { pending } = useScoreSync();
    return (userData?.points ?? 0) + pending;
}
