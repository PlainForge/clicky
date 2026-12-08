import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { Volume2, VolumeX } from "lucide-react";
import { sound } from "../lib/sound";
import { scoreQueue } from "../lib/firebaseService";
import { useMain } from "../contexts/MainContext";
import { challengeEndMs, type UserCustom } from "../lib/types";
import { useScoreSync } from "../lib/useScoreSync";
import Countdown from "../components/Countdown";
import Points from "../components/Points";
import PowerupBar from "./PowerupBar";
import { nextStreakTier, streakMultiplier } from "../lib/streak";
import ArenaBackground from "./ArenaBackground";
import DotSkin from "../components/DotSkin";
import { cursorCss, DEFAULT_ITEM } from "../lib/cosmetics";
import { arenaSizeStyle, useGameSize } from "../lib/gameSize";
import { MAX_WHITE_DOTS, MULTI_SLOTS } from "../lib/shop";
import FollowingStrip from "./FollowingStrip";
import TrackedMissions from "./TrackedMissions";
import RivalTracker from "./RivalTracker";
import { missions } from "../lib/missions";
import { collide, newDot, place, render, step, type Arena, type DotState, type Point } from "./physics";

type TimedPowerup = "slow" | "big" | "shield" | "double" | "freeze" | "triple";

const DOT_COLOR = "#f5f5f5";
const RED_COLOR = "#ff4d4d";
/**
 * Red dot penalty doubles for each red dot clicked in a row: 1, 2, 4, 8, 16, 32, 64 (max).
 * Hitting the white dot resets it to 1.
 */
const RED_PENALTY_START = 1;
const RED_PENALTY_MAX = 64;
const redPenalty = (run: number) => Math.min(RED_PENALTY_MAX, RED_PENALTY_START * 2 ** (run - 1));
/** Chance per second that a new red dot appears (while fewer than RED_MAX are showing) */
const RED_SPAWN_CHANCE = 0.25;
/** Most red dots on screen at once */
const RED_MAX = 5;
/** Each red dot disappears on its own after a random time in this range (ms) */
const RED_LIFE_MIN = 4_000;
const RED_LIFE_MAX = 30_000;
/** Red dots fade out over this long before disappearing (ms) */
const RED_FADE = 600;
/** Missing this many times in a row costs 1 point ... */
const MISS_PENALTY_EVERY = 5;
/** ... up to this many points per run of misses (5 points = 25 misses) */
const MISS_PENALTY_MAX = 5;
const MISS_PENALTY_TEXTS = ["Too many misses!", "Focus!", "Aim for the dot!", "Slow down!", "Missed again…"];

/** Chance per second that a red dot disguises itself as the white dot (it keeps its red glow) */
const RED_DISGUISE_CHANCE = 0.06;
/** How long a disguise lasts (ms) */
const RED_DISGUISE_MIN = 800;
const RED_DISGUISE_MAX = 2500;
/** Golden dot: rare, fast, worth 100-1000 points (smaller = more). */
const GOLD_CHANCE = 1 / 150;     // per second, so roughly every 2-3 minutes of play
const GOLD_GAP_MS = 65_000;      // never sooner than this after the last one was caught (rules: 60s)
const GOLD_LIFE = 30_000;        // flies away after 30s if nobody taps it
const GOLD_SPEED = 2.6;
const GOLD_FADE = 1000;
const GOLD_TEXTS = ["GOLDEN!", "JACKPOT!", "Shiny!", "Gold rush!", "Midas touch!"];
/** 1,000 at its smallest down to 100 at its biggest, in 10 steps by area */
function goldPoints(size: number, min: number, max: number): number {
    if (max <= min) return 500;
    const r = Math.min(1, Math.max(0, (size * size - min * min) / (max * max - min * min)));
    return 1000 - Math.min(9, Math.floor(r * 10)) * 100;
}
/** Power-up effects */
const SLOW_SPEED = 0.5;
const BIG_SCALE = 1.6;

/** Fun texts, picked by how many points the hit was worth */
const HIT_TEXTS: Record<number, string[]> = {
    1: ["Nice!", "Got it!", "Easy peasy", "Boop!", "Gotcha"],
    2: ["Sweet!", "Smooth!", "Nailed it", "Clean!", "Bonk!"],
    3: ["Great!", "Slick!", "Sharp!", "Ooh, nice", "Snappy!"],
    4: ["Awesome!", "Sniper!", "So quick!", "Eagle eye!", "Wow!"],
    5: ["PERFECT!", "LEGENDARY!", "Pixel perfect!", "Unreal!", "INSANE!", "Bullseye!"],
};
const RED_TEXTS = ["Ouch!", "Not that one!", "Yikes!", "Red means NO", "Oops…", "Spicy!", "Bad dot!", "Ow ow ow"];
const MISS_TEXTS = ["Whoops!", "Missed!", "So close!", "Nope", "Whiff!", "Air ball", "Almost!", "Swing and a miss"];
const STREAK_TEXTS: Record<number, string> = {
    5: "5 in a row!",
    10: "10 STREAK! Points ×2!",
    20: "20 streak! Unstoppable!",
    30: "30 streak! Are you a robot?",
    50: "50 STREAK! Points ×3!",
    100: "100 STREAK! Points ×4!",
    250: "250 streak! GODLIKE!",
    500: "500 STREAK! Points ×5!",
    1000: "1,000 streak! Legendary!",
    10000: "10,000 streak! Are you even human?",
};
const pickOne = (list: string[]) => list[Math.floor(Math.random() * list.length)];

/**
 * Smallest dot = 5 points, biggest = 1 point, in 5 equal steps.
 * The steps follow the dot's area (how big it looks), not its width, so a dot that
 * looks small really is worth a lot. `size` is the size on screen at the moment of the tap
 * (without the Big dot power-up).
 */
function pointsForSize(size: number, min: number, max: number): number {
    if (max <= min) return 3;
    const r = (size * size - min * min) / (max * max - min * min);
    const clamped = Math.min(1, Math.max(0, r));
    return 5 - Math.min(4, Math.floor(clamped * 5));
}

interface Floater { id: number; x: number; y: number; text: string; sub?: string; color: string; kind: "hit" | "red" | "miss" | "gold" }
interface Ripple { id: number; x: number; y: number }

interface RedState extends DotState {
    active: boolean;
    /** performance.now() time when this red dot disappears */
    expiresAt: number;
    /** While now < disguisedUntil it looks like the white dot (red glow stays) */
    disguisedUntil: number;
    nextDisguiseCheck: number;
}

interface GoldState extends DotState {
    active: boolean;
    expiresAt: number;
}

export default function GameBoard() {
    const { userData, challenges } = useMain();
    const { error: syncError } = useScoreSync();
    const arenaRef = useRef<HTMLDivElement>(null);
    /** White dots: [0] is always there, the rest come from the Extra dot power-up */
    const dotRefs = useRef<(HTMLDivElement | null)[]>([]);
    const redRefs = useRef<(HTMLDivElement | null)[]>([]);
    const arena = useRef<Arena>({ w: 400, h: 400, min: 16, max: 100 });
    const dots = useRef<DotState[]>(Array.from({ length: MAX_WHITE_DOTS }, newDot));
    const dotOn = useRef<boolean[]>(Array.from({ length: MAX_WHITE_DOTS }, (_, i) => i === 0));
    /** Fixed pool of red dots; inactive ones are hidden */
    const reds = useRef<RedState[]>(Array.from({ length: RED_MAX }, () => ({ ...newDot(), active: false, expiresAt: 0, disguisedUntil: 0, nextDisguiseCheck: 0 })));
    const nextRedCheck = useRef(0);
    const goldRef = useRef<HTMLDivElement | null>(null);
    const gold = useRef<GoldState>({ ...newDot(), active: false, expiresAt: 0 });
    const nextGoldCheck = useRef(0);
    /** Last golden dot caught here or saved on the account (ms) */
    const lastGold = useRef(0);
    const savedLastGold = userData?.lastGoldAt ?? 0;
    useEffect(() => { lastGold.current = Math.max(lastGold.current, savedLastGold); }, [savedLastGold]);
    const lastHit = useRef(0);
    /** Where the player's finger/cursor last was (so dots don't spawn under it) */
    const pointer = useRef<Point | null>(null);
    // Continue the streak: the live one if we're mid-session, else the one saved on the account
    const initialStreak = scoreQueue.currentStreak() ?? userData?.curStreak ?? 0;
    const streak = useRef(initialStreak);
    /** Misses in a row (reset by hitting the white dot) */
    const missRun = useRef(0);
    /** Red dots clicked in a row (reset by hitting the white dot) */
    const redRun = useRef(0);
    const [floaters, setFloaters] = useState<Floater[]>([]);
    const [ripples, setRipples] = useState<Ripple[]>([]);
    const [session, setSession] = useState({ hits: 0, clicks: 0 });
    /** Streak shown on screen (mirrors streak.current) */
    const [streakShown, setStreakShown] = useState(initialStreak);
    const idRef = useRef(0);

    // When each power-up runs out (ms, local clock), read by the animation loop
    const fx = useRef<Record<TimedPowerup, number>>({ slow: 0, big: 0, shield: 0, double: 0, freeze: 0, triple: 0 });
    /** End time of each Extra dot slot */
    const multiEnds = useRef<number[]>([]);
    const powerups = userData?.powerups;
    useEffect(() => {
        const next: Record<TimedPowerup, number> = { slow: 0, big: 0, shield: 0, double: 0, freeze: 0, triple: 0 };
        const end = (k: string) => {
            const p = powerups?.[k];
            return p?.start ? p.start.toMillis() + p.seconds * 1000 : 0;
        };
        for (const id of Object.keys(next) as TimedPowerup[]) next[id] = end(id);
        fx.current = next;
        multiEnds.current = MULTI_SLOTS.map(end);
    }, [powerups]);
    const isOn = (id: TimedPowerup) => fx.current[id] > Date.now();
    const muted = !useSyncExternalStore(sound.subscribe, sound.getSettings).enabled;
    /** Play area size from Settings */
    const areaSize = useGameSize();

    const hideGold = useCallback(() => {
        gold.current.active = false;
        if (goldRef.current) goldRef.current.style.display = "none";
    }, []);

    const hideRed = useCallback((i: number) => {
        reds.current[i].active = false;
        reds.current[i].disguisedUntil = 0;
        const el = redRefs.current[i];
        if (el) { el.style.display = "none"; el.classList.remove("disguised"); }
    }, []);

    // Resize handling
    useEffect(() => {
        const el = arenaRef.current;
        if (!el) return;
        const measure = () => {
            const a = arena.current;
            const r = el.getBoundingClientRect();
            a.w = r.width;
            a.h = r.height;
            const minDim = Math.min(r.width, r.height);
            // Same difficulty on every screen: sizes are a share of the play area,
            // with a floor so the smallest dot is still tappable on phones.
            a.min = Math.max(14, minDim * 0.04);
            a.max = Math.min(150, Math.max(a.min * 3.5, minDim * 0.16));
        };
        measure();
        place(dots.current[0], arena.current);
        const ro = new ResizeObserver(measure);
        ro.observe(el);
        return () => ro.disconnect();
    }, []);

    // Animation loop
    useEffect(() => {
        let raf = 0;
        let last = performance.now();
        const tick = (now: number) => {
            const dt = Math.min(0.05, (now - last) / 1000);
            last = now;
            const a = arena.current;

            const t = Date.now();
            const slow = fx.current.slow > t;
            const frozen = fx.current.freeze > t;
            const big = fx.current.big > t;
            const shield = fx.current.shield > t;
            const whites = dots.current;
            const on = dotOn.current;

            // Extra dot power-up: one more white dot per running slot
            const wanted = 1 + multiEnds.current.filter(e => e > t).length;
            for (let i = 1; i < whites.length; i++) {
                const should = i < wanted;
                if (should === on[i]) continue;
                on[i] = should;
                const el = dotRefs.current[i];
                if (should) {
                    place(whites[i], a, [pointer.current, ...whites.filter((_, j) => on[j] && j !== i), ...reds.current.filter(r => r.active)]);
                    if (el) el.style.display = "block";
                } else if (el) {
                    el.style.display = "none";
                }
            }
            const activeWhites = whites.filter((_, i) => on[i]);
            for (const w of activeWhites) step(w, a, dt, now, frozen ? 0 : slow ? SLOW_SPEED : 1, big ? BIG_SCALE : 1);

            const pool = reds.current;
            // Shield clears every red dot
            if (shield) pool.forEach((r, i) => { if (r.active) hideRed(i); });

            // Maybe spawn one more (up to RED_MAX), away from the white dot, other reds and the player
            if (!shield && now >= nextRedCheck.current) {
                nextRedCheck.current = now + 1000;
                const free = pool.findIndex(r => !r.active);
                if (free !== -1 && Math.random() < RED_SPAWN_CHANCE) {
                    const r = pool[free];
                    place(r, a, [...activeWhites, pointer.current, ...pool.filter(o => o.active)]);
                    r.active = true;
                    r.expiresAt = now + RED_LIFE_MIN + Math.random() * (RED_LIFE_MAX - RED_LIFE_MIN);
                    r.disguisedUntil = 0;
                    r.nextDisguiseCheck = now + 1500; // never disguised the moment it appears
                    const el = redRefs.current[free];
                    if (el) { el.style.display = "block"; el.style.opacity = "1"; }
                }
            }

            pool.forEach((r, i) => {
                if (!r.active) return;
                if (now >= r.expiresAt) { hideRed(i); return; }
                // Sometimes it pretends to be the white dot for a moment
                const el = redRefs.current[i];
                if (r.disguisedUntil && now >= r.disguisedUntil) {
                    r.disguisedUntil = 0;
                    el?.classList.remove("disguised");
                } else if (!r.disguisedUntil && now >= r.nextDisguiseCheck) {
                    r.nextDisguiseCheck = now + 1000;
                    if (Math.random() < RED_DISGUISE_CHANCE) {
                        r.disguisedUntil = now + RED_DISGUISE_MIN + Math.random() * (RED_DISGUISE_MAX - RED_DISGUISE_MIN);
                        el?.classList.add("disguised");
                    }
                }
                step(r, a, dt, now);
            });
            // bounce: whites vs each other, whites vs reds, and reds vs each other
            for (let i = 0; i < activeWhites.length; i++) {
                for (let j = i + 1; j < activeWhites.length; j++) collide(activeWhites[i], activeWhites[j]);
            }
            for (let i = 0; i < pool.length; i++) {
                if (!pool[i].active) continue;
                for (const w of activeWhites) collide(w, pool[i]);
                for (let j = i + 1; j < pool.length; j++) if (pool[j].active) collide(pool[i], pool[j]);
            }
            pool.forEach((r, i) => {
                if (!r.active) return;
                const el = redRefs.current[i];
                render(el, r);
                // fade out just before disappearing
                const left = r.expiresAt - now;
                if (el && left < RED_FADE) el.style.opacity = String(Math.max(0, left / RED_FADE));
            });
            whites.forEach((w, i) => { if (on[i]) render(dotRefs.current[i], w); });

            // Golden dot: rare, fast, leaves after 30s
            const g = gold.current;
            if (!g.active && now >= nextGoldCheck.current) {
                nextGoldCheck.current = now + 1000;
                if (Date.now() - lastGold.current > GOLD_GAP_MS && Math.random() < GOLD_CHANCE) {
                    place(g, a, [...activeWhites, pointer.current]);
                    g.vx *= 1.5; g.vy *= 1.5;
                    g.active = true;
                    g.expiresAt = now + GOLD_LIFE;
                    if (goldRef.current) { goldRef.current.style.display = "block"; goldRef.current.style.opacity = "1"; }
                    sound.goldAppear();
                }
            }
            if (g.active) {
                if (now >= g.expiresAt) hideGold();
                else {
                    step(g, a, dt, now, GOLD_SPEED);
                    render(goldRef.current, g);
                    const left = g.expiresAt - now;
                    if (goldRef.current && left < GOLD_FADE) goldRef.current.style.opacity = String(Math.max(0, left / GOLD_FADE));
                }
            }
            raf = requestAnimationFrame(tick);
        };
        raf = requestAnimationFrame(tick);
        return () => cancelAnimationFrame(raf);
    }, [hideRed, hideGold]);

    const float = (fl: Omit<Floater, "id">) => {
        const id = ++idRef.current;
        // keep text inside the arena so it isn't cut off at the edges
        const a = arena.current;
        const x = Math.min(Math.max(fl.x, 70), Math.max(70, a.w - 70));
        const y = Math.min(Math.max(fl.y, 40), Math.max(40, a.h - 20));
        setFloaters(f => [...f.slice(-10), { ...fl, id, x, y }]);
        setTimeout(() => setFloaters(f => f.filter(v => v.id !== id)), 1000);
    };

    const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
        if (!e.isPrimary) return;
        const el = arenaRef.current;
        if (!el) return;
        const rect = el.getBoundingClientRect();
        const px = e.clientX - rect.left;
        const py = e.clientY - rect.top;
        pointer.current = { x: px, y: py };
        // fingers are less precise than a mouse, so touches get a slightly bigger hit area
        const tolerance = e.pointerType === "touch" ? Math.max(6, arena.current.min * 0.35) : 2;
        const touches = (st: DotState) => Math.hypot(px - st.x, py - st.y) <= st.size / 2 + tolerance;
        const now = performance.now();
        // the white dot under the pointer (closest one if they overlap)
        let st: DotState | null = null;
        for (let i = 0; i < dots.current.length; i++) {
            const w = dots.current[i];
            if (!dotOn.current[i] || !touches(w)) continue;
            if (!st || Math.hypot(px - w.x, py - w.y) < Math.hypot(px - st.x, py - st.y)) st = w;
        }
        // topmost red dot under the pointer, if any
        const redIndex = reds.current.findIndex(r => r.active && touches(r));
        const g = gold.current;

        if (g.active && touches(g)) {
            // the golden dot is on top of everything
            if (now - lastHit.current <= 90) return;
            lastHit.current = now;
            const pts = goldPoints(g.base, arena.current.min, arena.current.max);
            scoreQueue.addGold(pts);
            lastGold.current = Date.now();
            setSession(x => ({ hits: x.hits + 1, clicks: x.clicks + 1 }));
            streak.current += 1;
            missRun.current = 0;
            redRun.current = 0;
            setStreakShown(streak.current);
            missions.golden(streak.current, pts);
            sound.gold();
            float({ x: g.x, y: g.y, text: `+${pts}`, sub: pickOne(GOLD_TEXTS), color: "#ffd23f", kind: "gold" });
            if (navigator.vibrate && e.pointerType === "touch") navigator.vibrate([15, 30, 15, 30, 40]);
            hideGold();
        } else if (st) {
            const hitDot: DotState = st;
            if (now - lastHit.current <= 90) return;
            lastHit.current = now;
            // points come from the normal size, so Big dot doesn't lower them
            const basePts = pointsForSize(hitDot.base, arena.current.min, arena.current.max);
            // 3× and 2× don't stack: the best one running counts
            const pMult = isOn("triple") ? 3 : isOn("double") ? 2 : 1;
            const doubled = pMult > 1;
            // streak bonus: the hit that reaches 10 in a row already counts double, etc.
            const newStreak = streak.current + 1;
            const sMult = streakMultiplier(newStreak);
            const pts = basePts * pMult * sMult;
            scoreQueue.addHit(pts);
            setSession(x => ({ hits: x.hits + 1, clicks: x.clicks + 1 }));
            streak.current = newStreak;
            missRun.current = 0;
            redRun.current = 0;
            setStreakShown(streak.current);
            missions.hit(basePts, streak.current, pts);
            if (STREAK_TEXTS[streak.current]) sound.streak();
            else sound.hit(basePts, doubled);
            const bonus = [doubled ? `${pMult}×` : "", sMult > 1 ? `streak ×${sMult}` : ""].filter(Boolean).join(" · ");
            const sub = STREAK_TEXTS[streak.current] ?? (bonus ? `${pickOne(HIT_TEXTS[basePts])} ${bonus}` : pickOne(HIT_TEXTS[basePts]));
            float({ x: hitDot.x, y: hitDot.y, text: `+${pts}`, sub, color: DOT_COLOR, kind: "hit" });
            if (navigator.vibrate && e.pointerType === "touch") navigator.vibrate(10);
            place(hitDot, arena.current, [
                { x: px, y: py },
                ...dots.current.filter((w, i) => dotOn.current[i] && w !== hitDot),
                ...reds.current.filter(r => r.active),
            ]);
        } else if (redIndex !== -1) {
            const rd = reds.current[redIndex];
            if (now - lastHit.current <= 90) return;
            lastHit.current = now;
            // doubles for every red dot in a row (1, 2, 4 … 64); points can go negative
            redRun.current++;
            missions.red();
            const penalty = redPenalty(redRun.current);
            scoreQueue.addRed(penalty);
            setSession(x => ({ ...x, clicks: x.clicks + 1 }));
            streak.current = 0;
            setStreakShown(0);
            sound.red();
            const sub = redRun.current >= 2
                ? `${redRun.current} reds in a row!${penalty >= RED_PENALTY_MAX ? " (max)" : ""}`
                : pickOne(RED_TEXTS);
            float({ x: rd.x, y: rd.y, text: `−${penalty}`, sub, color: RED_COLOR, kind: "red" });
            if (navigator.vibrate && e.pointerType === "touch") navigator.vibrate([30, 40, 30]);
            hideRed(redIndex);
        } else {
            const id = ++idRef.current;
            scoreQueue.addMiss();
            setSession(x => ({ ...x, clicks: x.clicks + 1 }));
            setRipples(r => [...r.slice(-8), { id, x: px, y: py }]);
            const lostStreak = streak.current >= 5;
            streak.current = 0;
            setStreakShown(0);
            // every 5 misses in a row costs 1 point, up to 5 points (25 misses)
            missRun.current++;
            const penalized = missRun.current % MISS_PENALTY_EVERY === 0
                && missRun.current <= MISS_PENALTY_EVERY * MISS_PENALTY_MAX;
            const penalty = penalized ? 1 : 0;   // points can go negative
            if (penalty > 0) scoreQueue.addMissPenalty(penalty);

            if (penalized) sound.red();
            else if (lostStreak) sound.streakLost();
            else sound.miss();
            if (penalized) {
                float({ x: px, y: py, text: `−${penalty}`, sub: pickOne(MISS_PENALTY_TEXTS), color: RED_COLOR, kind: "red" });
            } else if (lostStreak || Math.random() < 0.6) {
                // don't show text on every single miss, it gets noisy
                float({ x: px, y: py, text: lostStreak ? "Streak lost!" : pickOne(MISS_TEXTS), color: "var(--muted)", kind: "miss" });
            }
            setTimeout(() => setRipples(r => r.filter(v => v.id !== id)), 500);
        }
    };

    // The dot elements only change when the equipped skins do. Memoized so a hit (which
    // re-renders the board for the score/floaters) doesn't touch the dots or re-run their refs.
    const dotId = userData?.equipped.dot ?? DEFAULT_ITEM.dot;
    const redId = userData?.equipped.red ?? DEFAULT_ITEM.red;
    const customKey = JSON.stringify(userData?.custom ?? null);
    const dotLayer = useMemo(() => {
        const custom = JSON.parse(customKey) as UserCustom | null;
        return (
            <>
                {Array.from({ length: RED_MAX }, (_, i) => (
                    <div key={i} ref={el => { redRefs.current[i] = el; }} className="dot red" style={{ display: "none" }}>
                        {custom && <DotSkin slot="red" id={redId} custom={custom} />}
                        {/* shown briefly when this red dot disguises itself as the white dot */}
                        {custom && <DotSkin slot="dot" id={dotId} custom={custom} className="disguise-skin" />}
                    </div>
                ))}
                <div ref={goldRef} className="dot gold" style={{ display: "none" }} aria-label="Golden dot">
                    <span className="gold-shine" />
                </div>
                {Array.from({ length: MAX_WHITE_DOTS }, (_, i) => (
                    <div key={i} ref={el => { dotRefs.current[i] = el; }} className="dot" style={i === 0 ? undefined : { display: "none" }}>
                        {custom && <DotSkin slot="dot" id={dotId} custom={custom} />}
                    </div>
                ))}
            </>
        );
    }, [dotId, redId, customKey]);

    const active = challenges.filter(c => c.status === "active");
    const accuracy = session.clicks ? Math.round((session.hits / session.clicks) * 100) : 0;

    return (
        <div className="game main-game">
            <div className="game-overlays">
            {syncError && <p className="sync-error">Couldn't save your points: {syncError} Retrying…</p>}
            {active.length > 0 && userData && (
                <div className="hud-challenges">
                    {active.map(c => {
                        const opp = c.from === userData.uid ? c.toName : c.fromName;
                        const oppId = c.from === userData.uid ? c.to : c.from;
                        const end = challengeEndMs(c);
                        return (
                            <span key={c.id} className="chip">
                                vs {opp}: <b><Points value={c.scores[userData.uid] ?? 0} /></b>–<b><Points value={c.scores[oppId] ?? 0} /></b>
                                {end && <> · <Countdown to={end} /></>}
                            </span>
                        );
                    })}
                </div>
            )}
            {userData && userData.following.length > 0 && <FollowingStrip uids={userData.following} />}
            <TrackedMissions />
            <RivalTracker />
            </div>
            <div className="arena-frame">
            <div
                ref={arenaRef}
                className="arena"
                style={{ ...arenaSizeStyle(areaSize), cursor: cursorCss(userData?.equipped.cursor ?? DEFAULT_ITEM.cursor, userData?.custom.cursorUrl) }}
                onPointerDown={onPointerDown}
                onPointerMove={e => {
                    const r = arenaRef.current?.getBoundingClientRect();
                    if (r) pointer.current = { x: e.clientX - r.left, y: e.clientY - r.top };
                }}
                onPointerLeave={() => { pointer.current = null; }}
                onContextMenu={e => e.preventDefault()}
            >
                <ArenaBackground id={userData?.equipped.bg ?? DEFAULT_ITEM.bg} uploadUrl={userData?.custom.bgUrl} trackRef={arenaRef} />
                {dotLayer}
                <PowerupBar user={userData} />
                <button
                    className="mute-btn"
                    onPointerDown={e => e.stopPropagation()}
                    onClick={() => sound.setEnabled(muted)}
                    aria-label={muted ? "Turn sound on" : "Mute sound"}
                    title={muted ? "Turn sound on" : "Mute sound"}
                >
                    {muted ? <VolumeX size={18} /> : <Volume2 size={18} />}
                </button>
                {streakShown >= 2 && (
                    <div
                        key={streakShown}
                        className={`streak-counter ${streakShown >= 50 ? "s50" : streakShown >= 20 ? "s20" : streakShown >= 10 ? "s10" : ""}`}
                        aria-live="polite"
                    >
                        {streakShown}×
                        {streakMultiplier(streakShown) > 1 && (
                            <span className="streak-mult">{streakMultiplier(streakShown)}× points</span>
                        )}
                    </div>
                )}
                {streakShown >= 2 && nextStreakTier(streakShown) && streakShown >= nextStreakTier(streakShown)!.at * 0.9 && (
                    <div className="streak-next">{(nextStreakTier(streakShown)!.at - streakShown).toLocaleString()} more for {nextStreakTier(streakShown)!.mult}× points</div>
                )}
                <div className="arena-stats">
                    {session.clicks > 0 && <span>{accuracy}% accuracy</span>}
                </div>
                {floaters.map(f => (
                    <span key={f.id} className={`floater ${f.kind}`} style={{ left: f.x, top: f.y, color: f.color }}>
                        {f.text}
                        {f.sub && <small>{f.sub}</small>}
                    </span>
                ))}
                {ripples.map(r => (
                    <span key={r.id} className="ripple" style={{ left: r.x, top: r.y }} />
                ))}
                {session.clicks === 0 && (
                    <div className="arena-hint">Tap the white dot. Smaller = more points (up to 5). Avoid the red dots and don’t miss too much! Golden dots are rare: catch one for up to 1,000 points.</div>
                )}
            </div>
            </div>
        </div>
    );
}
