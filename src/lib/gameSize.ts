import { useSyncExternalStore } from "react";

/**
 * Size of the play area (main game and arcade) as a share of the space it has.
 * Saved on this device. Width and height can each shrink down to a minimum that
 * depends on the screen: small screens have less room to give up, so their minimum is higher.
 */
export interface GameSize { width: number; height: number }

export const GAME_SIZE_MAX = 100;
/** Smallest minimum (large screens); see gameSizeMin() */
export const GAME_SIZE_MIN = 50;
const KEY = "clicky-game-size";
const DEFAULT: GameSize = { width: 100, height: 100 };

/** Minimum % for the current screen: phones 80, tablets 65, desktops 50. */
export function gameSizeMin(width = typeof window !== "undefined" ? window.innerWidth : 1280): number {
    if (width <= 560) return 80;
    if (width <= 1024) return 65;
    return GAME_SIZE_MIN;
}

const clampTo = (n: unknown, min: number) => {
    const v = typeof n === "number" && Number.isFinite(n) ? Math.round(n) : GAME_SIZE_MAX;
    return Math.min(GAME_SIZE_MAX, Math.max(min, v));
};

function load(): GameSize {
    try {
        const raw = JSON.parse(localStorage.getItem(KEY) ?? "null") as Partial<GameSize> | null;
        return raw ? { width: clampTo(raw.width, GAME_SIZE_MIN), height: clampTo(raw.height, GAME_SIZE_MIN) } : DEFAULT;
    } catch {
        return DEFAULT;
    }
}

/** What the player chose (kept as chosen, so a bigger screen can use it in full) */
let saved: GameSize = typeof localStorage !== "undefined" ? load() : DEFAULT;
let min = gameSizeMin();
/** What's used on this screen: the saved size, raised to this screen's minimum */
let effective: GameSize = { width: clampTo(saved.width, min), height: clampTo(saved.height, min) };
const listeners = new Set<() => void>();

function recompute() {
    const next = { width: clampTo(saved.width, min), height: clampTo(saved.height, min) };
    if (next.width === effective.width && next.height === effective.height) return false;
    effective = next;
    return true;
}

if (typeof window !== "undefined") {
    window.addEventListener("resize", () => {
        const m = gameSizeMin();
        if (m === min) return;
        min = m;
        recompute();
        listeners.forEach(l => l());
    });
}

export const gameSize = {
    get: () => effective,
    /** This screen's minimum */
    min: () => min,
    set(next: Partial<GameSize>) {
        // only the side being changed is updated; the other keeps what you chose
        saved = {
            width: next.width === undefined ? saved.width : clampTo(next.width, min),
            height: next.height === undefined ? saved.height : clampTo(next.height, min),
        };
        try { localStorage.setItem(KEY, JSON.stringify(saved)); } catch { /* storage blocked */ }
        recompute();
        listeners.forEach(l => l());
    },
    reset() { gameSize.set(DEFAULT); },
    subscribe(l: () => void) { listeners.add(l); return () => { listeners.delete(l); }; },
};

export function useGameSize(): GameSize {
    return useSyncExternalStore(gameSize.subscribe, gameSize.get);
}

/** This screen's minimum (updates when the window is resized across a breakpoint) */
export function useGameSizeMin(): number {
    return useSyncExternalStore(gameSize.subscribe, gameSize.min);
}

/** Style for the play area inside its frame */
export function arenaSizeStyle(s: GameSize): React.CSSProperties {
    return s.width >= 100 && s.height >= 100 ? {} : { width: `${s.width}%`, height: `${s.height}%` };
}
