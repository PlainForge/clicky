/**
 * In-app notifications: short toasts at the top of the screen, plus a history
 * (the bell in the header). Each event has a stable id; ids that were already
 * shown are remembered in localStorage so nothing pops up twice, and things that
 * happened while you were away show up the next time you open the app.
 */
import { useSyncExternalStore } from "react";
import { sound } from "./sound";

export type NoteKind = "friend" | "duel" | "win" | "ping" | "online" | "reward" | "mission";

export interface Note {
    id: string;
    kind: NoteKind;
    text: string;
    sub?: string;
    link?: string;
    /** When it happened (ms) */
    at: number;
    read: boolean;
}

const MAX_HISTORY = 40;
const MAX_SEEN = 500;
const MAX_TOASTS = 3;
const TOAST_MS = 6000;
/** On a brand-new device, events from the first moments are treated as old news */
const FIRST_RUN_QUIET_MS = 5000;
/** Never pop up events older than this */
const MAX_AGE_MS = 7 * 24 * 3600_000;

interface State { toasts: Note[]; history: Note[]; unread: number }

let uid: string | null = null;
let seen = new Set<string>();
let quietUntil = 0;
let state: State = { toasts: [], history: [], unread: 0 };
const listeners = new Set<() => void>();
const timers = new Map<string, number>();

const seenKey = (u: string) => `clicky-seen-${u}`;
const historyKey = (u: string) => `clicky-notes-${u}`;

function set(next: Partial<State>) {
    const merged = { ...state, ...next };
    merged.unread = merged.history.filter(n => !n.read).length;
    state = merged;
    listeners.forEach(l => l());
}

function persist() {
    if (!uid) return;
    try {
        localStorage.setItem(seenKey(uid), JSON.stringify([...seen].slice(-MAX_SEEN)));
        localStorage.setItem(historyKey(uid), JSON.stringify(state.history));
    } catch {
        // storage full or blocked: notifications still work for this session
    }
}

function dismiss(id: string) {
    const t = timers.get(id);
    if (t) window.clearTimeout(t);
    timers.delete(id);
    set({ toasts: state.toasts.filter(n => n.id !== id) });
}

export const notifications = {
    /** Load this player's history. Call once when they sign in. */
    start(userId: string) {
        if (uid === userId) return;
        uid = userId;
        let firstRun = false;
        try {
            const raw = localStorage.getItem(seenKey(userId));
            firstRun = raw === null;
            seen = new Set(raw ? (JSON.parse(raw) as string[]) : []);
            const h = localStorage.getItem(historyKey(userId));
            set({ toasts: [], history: h ? (JSON.parse(h) as Note[]) : [] });
        } catch {
            seen = new Set();
            set({ toasts: [], history: [] });
        }
        quietUntil = firstRun ? Date.now() + FIRST_RUN_QUIET_MS : 0;
    },

    stop() {
        uid = null;
        seen = new Set();
        timers.forEach(t => window.clearTimeout(t));
        timers.clear();
        set({ toasts: [], history: [] });
    },

    /** Show a notification unless it was shown before. */
    push(n: Omit<Note, "read">, playSound = true) {
        if (!uid || seen.has(n.id)) return;
        seen.add(n.id);
        if (Date.now() < quietUntil || Date.now() - n.at > MAX_AGE_MS) { persist(); return; }
        const note: Note = { ...n, read: false };
        const history = [note, ...state.history].slice(0, MAX_HISTORY);
        const toasts = [...state.toasts, note].slice(-MAX_TOASTS);
        set({ history, toasts });
        persist();
        timers.set(note.id, window.setTimeout(() => dismiss(note.id), TOAST_MS));
        if (playSound) {
            if (n.kind === "ping") sound.ping();
            else sound.notify();
        }
    },

    dismiss,

    /** Close every toast (e.g. when the bell list is opened). */
    dismissAll() {
        timers.forEach(t => window.clearTimeout(t));
        timers.clear();
        set({ toasts: [] });
    },

    /**
     * You opened a page: notifications that link there count as seen
     * (e.g. "Mission complete" once you're on /missions).
     */
    markReadForPath(pathname: string, dismissToasts = true) {
        const matches = (n: Note) => !!n.link && n.link.split("?")[0] === pathname;
        const unreadHere = state.history.some(n => !n.read && matches(n));
        const toastsHere = dismissToasts ? state.toasts.filter(matches) : [];
        if (!unreadHere && !toastsHere.length) return;
        toastsHere.forEach(n => {
            const t = timers.get(n.id);
            if (t) window.clearTimeout(t);
            timers.delete(n.id);
        });
        set({
            history: unreadHere ? state.history.map(n => (!n.read && matches(n) ? { ...n, read: true } : n)) : state.history,
            toasts: dismissToasts ? state.toasts.filter(n => !matches(n)) : state.toasts,
        });
        persist();
    },

    markAllRead() {
        if (!state.unread) return;
        set({ history: state.history.map(n => ({ ...n, read: true })) });
        persist();
    },

    clear() {
        set({ history: [] });
        persist();
    },

    subscribe(l: () => void) { listeners.add(l); return () => { listeners.delete(l); }; },
    getState: () => state,
};

export function useNotifications(): State {
    return useSyncExternalStore(notifications.subscribe, notifications.getState);
}
