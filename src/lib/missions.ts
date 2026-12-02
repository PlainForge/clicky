import { useSyncExternalStore } from "react";

/**
 * Daily and weekly missions.
 *
 * Every day there are 3 daily missions and every week 3 weekly
 * ones, one per slot: easy, medium, hard. Each slot pays a fixed reward. The task
 * for a slot is picked from that slot's pool using the period number as a seed, so
 * everyone gets the same missions.
 *
 * Mission ids look like "d20423-1" (day 20423, slot 1) or "w2918-2".
 * Rewards are mirrored in missionReward() in firestore.rules.
 */

export type MissionKind = "hits" | "clean" | "streak" | "points" | "small" | "golden" | "arcade";

export interface MissionTask { kind: MissionKind; goal: number }

export interface Mission extends MissionTask {
    id: string;
    period: "daily" | "weekly";
    slot: number;
    reward: number;
    title: string;
    description: string;
}

export const DAILY_REWARDS = [100, 250, 500];
export const WEEKLY_REWARDS = [1000, 2500, 5000];

const DAILY_POOLS: MissionTask[][] = [
    [{ kind: "hits", goal: 100 }, { kind: "clean", goal: 25 }, { kind: "points", goal: 300 }, { kind: "streak", goal: 15 }],
    [{ kind: "hits", goal: 300 }, { kind: "clean", goal: 60 }, { kind: "small", goal: 30 }, { kind: "streak", goal: 30 }, { kind: "points", goal: 1000 }],
    [{ kind: "clean", goal: 120 }, { kind: "streak", goal: 60 }, { kind: "small", goal: 80 }, { kind: "golden", goal: 1 }, { kind: "arcade", goal: 1 }],
];
const WEEKLY_POOLS: MissionTask[][] = [
    [{ kind: "hits", goal: 1500 }, { kind: "points", goal: 5000 }, { kind: "arcade", goal: 2 }, { kind: "clean", goal: 150 }],
    [{ kind: "streak", goal: 100 }, { kind: "small", goal: 300 }, { kind: "golden", goal: 3 }, { kind: "arcade", goal: 5 }],
    [{ kind: "clean", goal: 300 }, { kind: "streak", goal: 200 }, { kind: "points", goal: 25000 }, { kind: "golden", goal: 6 }, { kind: "arcade", goal: 10 }],
];

const n = (x: number) => x.toLocaleString();
export function describe(t: MissionTask): { title: string; description: string } {
    switch (t.kind) {
        case "hits": return { title: `Hit ${n(t.goal)} white dots`, description: "Any white dot counts." };
        case "clean": return { title: `${n(t.goal)} white dots, no reds`, description: `Hit ${n(t.goal)} white dots in a row without touching a red dot. Misses are fine, a red dot starts you over.` };
        case "streak": return { title: `Reach a ${n(t.goal)} streak`, description: `Hit ${n(t.goal)} white dots in a row without missing or touching a red dot.` };
        case "points": return { title: `Earn ${n(t.goal)} points`, description: "Points from playing (rewards and duel winnings don't count)." };
        case "small": return { title: `Hit ${n(t.goal)} tiny dots`, description: `Hit ${n(t.goal)} white dots while they're at their smallest (worth 5 points).` };
        case "golden": return { title: t.goal === 1 ? "Catch a golden dot" : `Catch ${n(t.goal)} golden dots`, description: "Golden dots are rare and fast. Keep playing and watch for the shine." };
        case "arcade": return { title: t.goal === 1 ? "Win an arcade challenge" : `Win ${n(t.goal)} arcade challenges`, description: "Any arcade challenge, any bet." };
    }
}

/*
 * Days and weeks follow New York time (Eastern: EST in winter, EDT in summer):
 * daily missions reset at 12 AM Eastern, weekly ones at 12 AM Eastern on Monday.
 * firestore.rules can't do time zones, so currentMission() there accepts the day by
 * both UTC-5 and UTC-4.
 */
const DAY_MS = 86_400_000;
const TZ = "America/New_York";
const nyFormat = new Intl.DateTimeFormat("en-US", {
    timeZone: TZ, hourCycle: "h23",
    year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric", second: "numeric",
});

/** New York wall-clock time at `ms`, written as if it were UTC (so Date.UTC math works on it). */
function nyWall(ms: number): number {
    const p: Record<string, number> = {};
    for (const part of nyFormat.formatToParts(new Date(ms))) if (part.type !== "literal") p[part.type] = Number(part.value);
    return Date.UTC(p.year, p.month - 1, p.day, p.hour % 24, p.minute, p.second);
}

/** The moment (UTC ms) that New York's calendar day number `n` starts: 12 AM Eastern. */
function nyMidnight(n: number): number {
    const wall = n * DAY_MS;
    // the offset depends on the instant itself (daylight saving), so refine once
    let t = wall - (nyWall(wall) - wall);
    t = wall - (nyWall(t) - Math.floor(t / 1000) * 1000);
    return t;
}

/** Cache of the current day, so this stays cheap (it runs on every hit). */
let dayCache: { from: number; to: number; n: number } | null = null;

/** New York calendar days since 1970-01-01 */
export function dayNumber(ms = Date.now()): number {
    if (dayCache && ms >= dayCache.from && ms < dayCache.to) return dayCache.n;
    const n = Math.floor(nyWall(ms) / DAY_MS);
    dayCache = { from: nyMidnight(n), to: nyMidnight(n + 1), n };
    return n;
}
/** Weeks (Monday to Sunday, New York time) since the Monday before 1970-01-01 (a Thursday). */
export const weekNumber = (ms = Date.now()) => Math.floor((dayNumber(ms) + 3) / 7);
export const dayKey = (ms = Date.now()) => `d${dayNumber(ms)}`;
export const weekKey = (ms = Date.now()) => `w${weekNumber(ms)}`;
/** When the current day ends: the next 12 AM Eastern */
export const dayEnds = (ms = Date.now()) => nyMidnight(dayNumber(ms) + 1);
/** When the current week ends: the next Monday, 12 AM Eastern */
export const weekEnds = (ms = Date.now()) => nyMidnight((weekNumber(ms) + 1) * 7 - 3);

function pick<T>(pool: T[], seed: number): T {
    let h = seed >>> 0;
    h = Math.imul(h ^ (h >>> 16), 0x45d9f3b);
    h = Math.imul(h ^ (h >>> 16), 0x45d9f3b);
    h ^= h >>> 16;
    return pool[(h >>> 0) % pool.length];
}

let cached: { d: number; w: number; list: Mission[] } | null = null;

/** Today's and this week's missions (cached: this runs on every hit). */
export function currentMissions(ms = Date.now()): Mission[] {
    const d = dayNumber(ms);
    const w = weekNumber(ms);
    if (cached && cached.d === d && cached.w === w) return cached.list;
    const out: Mission[] = [];
    DAILY_POOLS.forEach((pool, slot) => {
        const t = pick(pool, d * 7 + slot);
        out.push({ ...t, ...describe(t), id: `d${d}-${slot}`, period: "daily", slot, reward: DAILY_REWARDS[slot] });
    });
    WEEKLY_POOLS.forEach((pool, slot) => {
        const t = pick(pool, w * 13 + slot + 1000);
        out.push({ ...t, ...describe(t), id: `w${w}-${slot}`, period: "weekly", slot, reward: WEEKLY_REWARDS[slot] });
    });
    cached = { d, w, list: out };
    return out;
}

/* ------------------------------------------------------------------ */
/* Progress store                                                      */
/* ------------------------------------------------------------------ */

export interface MissionState {
    /** Progress per mission id (only current periods are kept) */
    progress: Record<string, number>;
    /** Mission ids already claimed */
    claimed: string[];
    /** Loaded from the server at least once */
    ready: boolean;
    /** Missions pinned to the game page (saved on this device) */
    tracked: string[];
}

/** Most missions that can be tracked on the game page at once */
export const MAX_TRACKED = 3;

type Saver = (s: { progress: Record<string, number>; claimed: string[] }) => Promise<void>;

let state: MissionState = { progress: {}, claimed: [], ready: false, tracked: [] };
let trackKey: string | null = null;

function loadTracked(key: string): string[] {
    try {
        const raw = JSON.parse(localStorage.getItem(key) ?? "[]");
        return Array.isArray(raw) ? raw.filter((x): x is string => typeof x === "string") : [];
    } catch {
        return [];
    }
}
function saveTracked(ids: string[]) {
    if (!trackKey) return;
    try { localStorage.setItem(trackKey, JSON.stringify(ids)); } catch { /* storage blocked */ }
}
/** Only missions of the current day/week can stay tracked */
const currentOnly = (ids: string[]) => {
    const live = new Set(currentMissions().map(m => m.id));
    return ids.filter(id => live.has(id));
};
const listeners = new Set<() => void>();
/** Live counters that span several events */
let cleanRun = 0;
let saver: Saver | null = null;
let saveTimer: number | null = null;
let dirty = false;
/** Missions already announced as complete (so the toast only shows once) */
const announced = new Set<string>();
let onComplete: ((m: Mission) => void) | null = null;

function emit() { listeners.forEach(l => l()); }

function prune(progress: Record<string, number>, claimed: string[]) {
    const ids = new Set(currentMissions().map(m => m.id));
    const p: Record<string, number> = {};
    for (const [k, v] of Object.entries(progress)) if (ids.has(k)) p[k] = v;
    return { progress: p, claimed: claimed.filter(c => ids.has(c)) };
}

function scheduleSave() {
    dirty = true;
    if (saveTimer !== null || !saver) return;
    saveTimer = window.setTimeout(() => {
        saveTimer = null;
        void flushSave();
    }, 4000);
}

async function flushSave() {
    if (!dirty || !saver) return;
    dirty = false;
    try {
        await saver({ progress: state.progress, claimed: state.claimed });
    } catch (err) {
        console.warn("Mission progress save failed", err);
        dirty = true;
    }
}

function update(fn: (m: Mission, cur: number) => number | null) {
    let changed = false;
    const progress = { ...state.progress };
    for (const m of currentMissions()) {
        if (state.claimed.includes(m.id)) continue;
        const cur = progress[m.id] ?? 0;
        const next = fn(m, cur);
        if (next === null || next === cur) continue;
        const capped = Math.min(m.goal, next);
        if (capped === cur) continue;
        progress[m.id] = capped;
        changed = true;
        if (capped >= m.goal && !announced.has(m.id)) {
            announced.add(m.id);
            onComplete?.(m);
        }
    }
    if (!changed) return;
    state = { ...state, progress };
    emit();
    scheduleSave();
}

export const missions = {
    /** Start tracking for a signed-in player. `save` writes progress to the server. */
    start(uid: string, save: Saver, complete: (m: Mission) => void) {
        saver = save;
        onComplete = complete;
        trackKey = `clicky-tracked-missions-${uid}`;
        state = { ...state, tracked: currentOnly(loadTracked(trackKey)) };
        emit();
    },
    stop() {
        void flushSave();
        saver = null;
        onComplete = null;
        if (saveTimer !== null) window.clearTimeout(saveTimer);
        saveTimer = null;
        state = { progress: {}, claimed: [], ready: false, tracked: [] };
        trackKey = null;
        cleanRun = 0;
        announced.clear();
        emit();
    },
    /** Server copy arrived. Keep whichever progress is higher (this tab may be ahead). */
    load(server: { progress: Record<string, number>; claimed: string[] }) {
        const s = prune(server.progress, server.claimed);
        const progress = { ...s.progress };
        for (const [k, v] of Object.entries(prune(state.progress, []).progress)) progress[k] = Math.max(progress[k] ?? 0, v);
        const claimed = Array.from(new Set([...s.claimed, ...state.claimed]));
        // don't re-announce missions that were already complete before this session
        for (const m of currentMissions()) if ((progress[m.id] ?? 0) >= m.goal) announced.add(m.id);
        state = { progress, claimed, ready: true, tracked: currentOnly(state.tracked) };
        emit();
    },
    /** Show / hide a mission on the game page. Returns false when the limit is reached. */
    toggleTrack(id: string): boolean {
        const cur = currentOnly(state.tracked);
        let next: string[];
        if (cur.includes(id)) next = cur.filter(x => x !== id);
        else if (cur.length >= MAX_TRACKED) return false;
        else next = [...cur, id];
        state = { ...state, tracked: next };
        saveTracked(next);
        emit();
        return true;
    },
    markClaimed(id: string) {
        if (state.claimed.includes(id)) return;
        state = { ...state, claimed: [...state.claimed, id] };
        emit();
        scheduleSave();
        void flushSave();
    },

    // ---- events from the game ----
    /** A white dot was hit. `basePts` 1–5 (5 = smallest), `streak` the streak after this hit, `points` earned. */
    hit(basePts: number, streak: number, points: number) {
        cleanRun++;
        update((m, cur) => {
            switch (m.kind) {
                case "hits": return cur + 1;
                case "small": return basePts >= 5 ? cur + 1 : null;
                case "clean": return Math.max(cur, cleanRun);
                case "streak": return Math.max(cur, streak);
                case "points": return cur + points;
                default: return null;
            }
        });
    },
    golden(streak: number, points: number) {
        cleanRun++;
        update((m, cur) => {
            switch (m.kind) {
                case "golden": return cur + 1;
                case "clean": return Math.max(cur, cleanRun);
                case "streak": return Math.max(cur, streak);
                case "points": return cur + points;
                default: return null;
            }
        });
    },
    red() { cleanRun = 0; },
    arcadeWin() { update((m, cur) => (m.kind === "arcade" ? cur + 1 : null)); },

    getState: () => state,
    subscribe(l: () => void) { listeners.add(l); return () => { listeners.delete(l); }; },
};

export function useMissions() {
    return useSyncExternalStore(missions.subscribe, missions.getState);
}

/** Missions complete but not claimed yet */
export function claimableCount(s: MissionState): number {
    return currentMissions().filter(m => (s.progress[m.id] ?? 0) >= m.goal && !s.claimed.includes(m.id)).length;
}
