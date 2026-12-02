/**
 * Game sounds, synthesized with the Web Audio API (no audio files needed).
 * Browsers only allow audio after a user gesture, so the context is created on the first click.
 * Each kind of sound can be turned off on the Settings page; choices are saved in localStorage.
 */

export type SoundKind = "hit" | "red" | "miss" | "streak" | "nav" | "shop" | "notify" | "rank";

export interface SoundSettings {
    /** Master switch */
    enabled: boolean;
    /** 0–1 */
    volume: number;
    kinds: Record<SoundKind, boolean>;
}

export const SOUND_KINDS: { kind: SoundKind; label: string; description: string }[] = [
    { kind: "hit", label: "Dot hits", description: "A pop when you hit the white dot. Higher pitch for more points." },
    { kind: "red", label: "Red dot", description: "A buzz when you click a red dot." },
    { kind: "miss", label: "Misses", description: "A soft tick when you miss." },
    { kind: "streak", label: "Streaks", description: "A chime on streak milestones, and when you lose a streak." },
    { kind: "nav", label: "Page switching", description: "A whoosh when you switch tabs." },
    { kind: "shop", label: "Purchases", description: "A ding when you buy something in the shop." },
    { kind: "notify", label: "Notifications", description: "A chime for friend requests, duels and pings." },
    { kind: "rank", label: "Passing players", description: "A fanfare when you pass someone on the leaderboard." },
];

const KEY = "clicky-sound-settings";
const DEFAULTS: SoundSettings = {
    enabled: true,
    volume: 0.7,
    kinds: { hit: true, red: true, miss: true, streak: true, nav: true, shop: true, notify: true, rank: true },
};

function load(): SoundSettings {
    try {
        const raw = localStorage.getItem(KEY);
        // older versions only stored a mute flag
        if (!raw) return { ...DEFAULTS, enabled: localStorage.getItem("clicky-muted") !== "1" };
        const s = JSON.parse(raw) as Partial<SoundSettings>;
        return {
            enabled: s.enabled ?? DEFAULTS.enabled,
            volume: typeof s.volume === "number" ? Math.min(1, Math.max(0, s.volume)) : DEFAULTS.volume,
            kinds: { ...DEFAULTS.kinds, ...(s.kinds ?? {}) },
        };
    } catch {
        return DEFAULTS;
    }
}

let settings: SoundSettings = typeof localStorage !== "undefined" ? load() : DEFAULTS;
const listeners = new Set<() => void>();
let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let noise: AudioBuffer | null = null;

function save(next: SoundSettings) {
    settings = next;
    localStorage.setItem(KEY, JSON.stringify(next));
    if (master) master.gain.value = next.volume * 0.5;
    listeners.forEach(l => l());
}

function audio(kind: SoundKind): { ctx: AudioContext; out: GainNode } | null {
    if (!settings.enabled || !settings.kinds[kind] || settings.volume <= 0) return null;
    if (!ctx) {
        const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!Ctor) return null;
        ctx = new Ctor();
        master = ctx.createGain();
        master.gain.value = settings.volume * 0.5;
        master.connect(ctx.destination);
    }
    if (ctx.state === "suspended") void ctx.resume();
    return { ctx, out: master! };
}

/** One short tone with a quick attack and exponential fade. */
function tone(kind: SoundKind, freq: number, opts: { type?: OscillatorType; dur?: number; vol?: number; delay?: number; slideTo?: number } = {}) {
    const a = audio(kind);
    if (!a) return;
    const { type = "sine", dur = 0.12, vol = 0.5, delay = 0, slideTo } = opts;
    const t0 = a.ctx.currentTime + delay;
    const osc = a.ctx.createOscillator();
    const gain = a.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.exponentialRampToValueAtTime(vol, t0 + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(gain).connect(a.out);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
}

/** Filtered white noise with a sweeping band — sounds like air rushing past. */
function whoosh(kind: SoundKind) {
    const a = audio(kind);
    if (!a) return;
    const { ctx: c, out } = a;
    if (!noise) {
        noise = c.createBuffer(1, Math.floor(c.sampleRate * 0.4), c.sampleRate);
        const data = noise.getChannelData(0);
        for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    }
    const t0 = c.currentTime;
    const dur = 0.28;
    const src = c.createBufferSource();
    src.buffer = noise;
    const filter = c.createBiquadFilter();
    filter.type = "bandpass";
    filter.Q.value = 1.2;
    filter.frequency.setValueAtTime(350, t0);
    filter.frequency.exponentialRampToValueAtTime(2200, t0 + dur * 0.45);
    filter.frequency.exponentialRampToValueAtTime(500, t0 + dur);
    const gain = c.createGain();
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.exponentialRampToValueAtTime(0.55, t0 + dur * 0.35);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(filter).connect(gain).connect(out);
    src.start(t0);
    src.stop(t0 + dur + 0.02);
}

// Bigger reward = higher, brighter pop
const HIT_NOTES = [0, 523, 587, 659, 784, 988];

export const sound = {
    /** White dot hit. `value` is 1–5 (before 2x). */
    hit(value: number, doubled = false) {
        const f = HIT_NOTES[Math.min(5, Math.max(1, value))];
        tone("hit", f, { type: "triangle", dur: 0.09, vol: 0.45, slideTo: f * 1.5 });
        if (value >= 5) tone("hit", f * 2, { type: "sine", dur: 0.12, vol: 0.2, delay: 0.04 });
        if (doubled) tone("hit", f * 2.5, { type: "sine", dur: 0.1, vol: 0.18, delay: 0.06 });
    },
    red() {
        tone("red", 180, { type: "sawtooth", dur: 0.22, vol: 0.28, slideTo: 70 });
        tone("red", 120, { type: "square", dur: 0.18, vol: 0.12, delay: 0.03, slideTo: 60 });
    },
    miss() {
        tone("miss", 260, { type: "sine", dur: 0.05, vol: 0.12, slideTo: 200 });
    },
    streak() {
        [784, 988, 1319].forEach((f, i) => tone("streak", f, { type: "triangle", dur: 0.14, vol: 0.3, delay: i * 0.07 }));
    },
    streakLost() {
        [523, 392].forEach((f, i) => tone("streak", f, { type: "triangle", dur: 0.14, vol: 0.22, delay: i * 0.09 }));
    },
    /** Switching pages */
    nav() { whoosh("nav"); },
    /** Bought something */
    purchase() {
        [1047, 1568].forEach((f, i) => tone("shop", f, { type: "sine", dur: 0.18, vol: 0.3, delay: i * 0.08 }));
    },
    /** New notification: a soft two-note chime */
    notify() {
        tone("notify", 880, { type: "sine", dur: 0.16, vol: 0.32 });
        tone("notify", 1320, { type: "sine", dur: 0.22, vol: 0.26, delay: 0.1 });
    },
    /** A friend pinged you: quick bouncy blips */
    ping() {
        [1175, 1568, 1175].forEach((f, i) => tone("notify", f, { type: "triangle", dur: 0.07, vol: 0.3, delay: i * 0.075 }));
    },
    /** Caught a golden dot: a sparkly arpeggio */
    gold() {
        [1047, 1319, 1568, 2093, 2637].forEach((f, i) => tone("hit", f, { type: "triangle", dur: 0.16, vol: 0.3, delay: i * 0.05 }));
        tone("hit", 523, { type: "sine", dur: 0.4, vol: 0.2 });
    },
    /** A golden dot appeared */
    goldAppear() {
        [1568, 2093].forEach((f, i) => tone("streak", f, { type: "sine", dur: 0.12, vol: 0.18, delay: i * 0.08 }));
    },
    /** Passed someone on the leaderboard: a quick rising fanfare */
    overtake() {
        [659, 784, 988, 1319].forEach((f, i) => tone("rank", f, { type: "square", dur: 0.11, vol: 0.14, delay: i * 0.075 }));
        tone("rank", 1319, { type: "triangle", dur: 0.45, vol: 0.28, delay: 0.3, slideTo: 1568 });
        tone("rank", 659, { type: "sine", dur: 0.5, vol: 0.18, delay: 0.3 });
    },
    /** Mission completed / arcade won */
    win() {
        [523, 659, 784, 1047].forEach((f, i) => tone("streak", f, { type: "triangle", dur: 0.18, vol: 0.3, delay: i * 0.09 }));
    },
    /** Arcade lost */
    lose() {
        [392, 330, 262].forEach((f, i) => tone("streak", f, { type: "triangle", dur: 0.2, vol: 0.24, delay: i * 0.12 }));
    },
    /** Play a sample of a kind (used by the Settings page). */
    preview(kind: SoundKind) {
        const map: Record<SoundKind, () => void> = {
            hit: () => sound.hit(5), red: sound.red, miss: sound.miss,
            streak: sound.streak, nav: sound.nav, shop: sound.purchase, notify: sound.notify, rank: sound.overtake,
        };
        map[kind]();
    },

    getSettings: () => settings,
    setEnabled(enabled: boolean) { save({ ...settings, enabled }); },
    setVolume(volume: number) { save({ ...settings, volume: Math.min(1, Math.max(0, volume)) }); },
    setKind(kind: SoundKind, on: boolean) { save({ ...settings, kinds: { ...settings.kinds, [kind]: on } }); },
    reset() { save(DEFAULTS); },
    subscribe(l: () => void) { listeners.add(l); return () => { listeners.delete(l); }; },
};
