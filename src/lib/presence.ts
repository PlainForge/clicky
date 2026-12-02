/**
 * Who's online.
 *
 * Each signed-in tab writes presence/{uid} = { online, lastSeen } every 30s while
 * it's visible, and { online: false } when it's hidden or closed. A player counts
 * as online if they're marked online and were seen in the last ONLINE_WINDOW.
 * (Firestore has no "on disconnect", so a crashed tab simply goes stale.)
 *
 * firestore.rules uses the same idea to only start a challenge when both players are online.
 */
import { useSyncExternalStore } from "react";
import { collection, doc, onSnapshot, query, serverTimestamp, setDoc, Timestamp, where } from "firebase/firestore";
import { db } from "./firebase";

const HEARTBEAT_MS = 30_000;
/** Must be shorter than the 90s the rules allow */
export const ONLINE_WINDOW = 75_000;
/** Re-run the "recently seen" query this often so it doesn't grow forever */
const RESUBSCRIBE_MS = 5 * 60_000;

interface Seen { online: boolean; lastSeen: number }

let seen = new Map<string, Seen>();
let me: string | null = null;
let version = 0;
const listeners = new Set<() => void>();
const emit = () => { version++; listeners.forEach(l => l()); };

let unsubQuery: (() => void) | null = null;
let resubTimer: number | null = null;
let heartbeatTimer: number | null = null;
let tickTimer: number | null = null;

function listen() {
    unsubQuery?.();
    const since = Timestamp.fromMillis(Date.now() - ONLINE_WINDOW - 30_000);
    unsubQuery = onSnapshot(
        query(collection(db, "presence"), where("lastSeen", ">", since)),
        snap => {
            const next = new Map(seen);
            snap.docChanges().forEach(ch => {
                const d = ch.doc.data({ serverTimestamps: "estimate" });
                if (ch.type === "removed") return;   // dropped out of the window; keep last known state
                const ts = d.lastSeen as Timestamp | null;
                next.set(ch.doc.id, { online: d.online === true, lastSeen: ts ? ts.toMillis() : Date.now() });
            });
            seen = next;
            emit();
        },
        err => console.warn("Presence listener error", err),
    );
}

async function beat(online: boolean) {
    if (!me) return;
    try {
        await setDoc(doc(db, "presence", me), { online, lastSeen: serverTimestamp() });
    } catch (err) {
        console.warn("Presence update failed", err);
    }
}

const onVisibility = () => { void beat(document.visibilityState === "visible"); };
const onPageHide = () => { void beat(false); };

export const presence = {
    /** Start reporting this user as online and watching everyone else. */
    start(uid: string) {
        if (me === uid) return;
        presence.stop();
        me = uid;
        void beat(document.visibilityState === "visible");
        heartbeatTimer = window.setInterval(() => {
            if (document.visibilityState === "visible") void beat(true);
        }, HEARTBEAT_MS);
        document.addEventListener("visibilitychange", onVisibility);
        window.addEventListener("pagehide", onPageHide);
        listen();
        resubTimer = window.setInterval(listen, RESUBSCRIBE_MS);
        // re-render every 15s so people who went quiet drop to offline
        tickTimer = window.setInterval(emit, 15_000);
    },

    /** Mark offline (e.g. before logging out) and stop. */
    async stop() {
        if (me) await beat(false);
        me = null;
        unsubQuery?.(); unsubQuery = null;
        for (const t of [heartbeatTimer, resubTimer, tickTimer]) if (t !== null) window.clearInterval(t);
        heartbeatTimer = resubTimer = tickTimer = null;
        document.removeEventListener("visibilitychange", onVisibility);
        window.removeEventListener("pagehide", onPageHide);
        seen = new Map();
        emit();
    },

    isOnline(uid: string | undefined | null): boolean {
        if (!uid) return false;
        if (uid === me) return document.visibilityState === "visible";
        const s = seen.get(uid);
        return !!s && s.online && s.lastSeen > Date.now() - ONLINE_WINDOW;
    },

    subscribe(l: () => void) { listeners.add(l); return () => { listeners.delete(l); }; },
    version: () => version,
};

/** Re-renders whenever anyone's online status may have changed; returns isOnline. */
export function usePresence(): (uid: string | undefined | null) => boolean {
    useSyncExternalStore(presence.subscribe, presence.version);
    return presence.isOnline;
}
