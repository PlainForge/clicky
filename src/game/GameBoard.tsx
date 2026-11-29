import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Volume2, VolumeX } from "lucide-react";
import { sound } from "../lib/sound";
import { scoreQueue } from "../lib/firebaseService";
import { useMain } from "../contexts/MainContext";
import { challengeEndMs } from "../lib/types";
import { useLivePoints, useScoreSync } from "../lib/useScoreSync";
import Countdown from "../components/Countdown";
import Points from "../components/Points";
import PowerupBar from "./PowerupBar";
import ArenaBackground from "./ArenaBackground";
import DotSkin from "../components/DotSkin";
import { cursorCss, DEFAULT_ITEM } from "../lib/cosmetics";
import type { PowerupId } from "../lib/shop";

const DOT_COLOR = "#f5f5f5";
const RED_COLOR = "#ff4d4d";
/** Points taken away when the red dot is clicked */
const RED_PENALTY = 5;
/** Chance per second that a new red dot appears (while fewer than RED_MAX are showing) */
const RED_SPAWN_CHANCE = 0.25;
/** Most red dots on screen at once */
const RED_MAX = 5;
/** Each red dot disappears on its own after a random time in this range (ms) */
const RED_LIFE_MIN = 4_000;
const RED_LIFE_MAX = 30_000;
/** Red dots fade out over this long before disappearing (ms) */
const RED_FADE = 600;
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
    10: "10 streak! On fire!",
    20: "20 streak! Unstoppable!",
    30: "30 streak! Are you a robot?",
    50: "50 STREAK! GODLIKE!",
};
const pickOne = (list: string[]) => list[Math.floor(Math.random() * list.length)];

/** Smallest dot = 5 points, biggest = 1 point. */
function pointsForSize(size: number, min: number, max: number): number {
    const r = (size - min) / (max - min);
    return Math.min(5, Math.max(1, 5 - Math.floor(r * 5)));
}

interface Floater { id: number; x: number; y: number; text: string; sub?: string; color: string; kind: "hit" | "red" | "miss" }
interface Ripple { id: number; x: number; y: number }

interface Arena { w: number; h: number; min: number; max: number }

interface DotState {
    x: number; y: number;
    vx: number; vy: number;
    size: number;
    phase: number;
    pulseSpeed: number;
    nextTurn: number;
    /** Size before the Big dot power-up (points are based on this) */
    base: number;
}

interface RedState extends DotState {
    active: boolean;
    /** performance.now() time when this red dot disappears */
    expiresAt: number;
}

const newDot = (): DotState => ({ x: 200, y: 200, vx: 1, vy: 1, size: 40, base: 40, phase: 0, pulseSpeed: 2, nextTurn: 0 });

interface Point { x: number; y: number }

/**
 * Put a dot somewhere random with a random heading.
 * For fairness it avoids the given points (the other dot, and where the player's
 * finger/cursor is) so a dot never appears right under you.
 */
function place(st: DotState, a: Arena, avoid: (Point | null)[] = []) {
    const pad = a.max / 2 + 4;
    const minGap = a.max * 1.5;
    for (let i = 0; i < 20; i++) {
        st.x = pad + Math.random() * Math.max(1, a.w - pad * 2);
        st.y = pad + Math.random() * Math.max(1, a.h - pad * 2);
        if (avoid.every(p => !p || Math.hypot(st.x - p.x, st.y - p.y) > minGap)) break;
    }
    const speed = Math.min(a.w, a.h) * (0.15 + Math.random() * 0.25);
    const angle = Math.random() * Math.PI * 2;
    st.vx = Math.cos(angle) * speed;
    st.vy = Math.sin(angle) * speed;
    st.phase = Math.random() * Math.PI * 2;
    st.pulseSpeed = 1.5 + Math.random() * 2.5;
}

/** Advance a dot by one frame: wander, pulse size, bounce off walls. */
function step(st: DotState, a: Arena, dt: number, now: number, speedMul = 1, scale = 1) {
    if (now > st.nextTurn) {
        const minDim = Math.min(a.w, a.h);
        const speed = Math.hypot(st.vx, st.vy) || 100;
        const angle = Math.atan2(st.vy, st.vx) + (Math.random() - 0.5) * Math.PI * 0.9;
        const newSpeed = Math.min(minDim * 0.5, Math.max(minDim * 0.12, speed * (0.8 + Math.random() * 0.5)));
        st.vx = Math.cos(angle) * newSpeed;
        st.vy = Math.sin(angle) * newSpeed;
        st.nextTurn = now + 600 + Math.random() * 1800;
    }
    st.phase += dt * st.pulseSpeed;
    st.base = a.min + (a.max - a.min) * (0.5 + 0.5 * Math.sin(st.phase));
    st.size = st.base * scale;
    st.x += st.vx * dt * speedMul;
    st.y += st.vy * dt * speedMul;
    const r = st.size / 2;
    if (st.x < r) { st.x = r; st.vx = Math.abs(st.vx); }
    if (st.x > a.w - r) { st.x = a.w - r; st.vx = -Math.abs(st.vx); }
    if (st.y < r) { st.y = r; st.vy = Math.abs(st.vy); }
    if (st.y > a.h - r) { st.y = a.h - r; st.vy = -Math.abs(st.vy); }
}

/** Bounce two dots off each other (equal mass, elastic) if they overlap. */
function collide(a: DotState, b: DotState) {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const dist = Math.hypot(dx, dy) || 0.001;
    const minDist = (a.size + b.size) / 2;
    if (dist >= minDist) return;
    const nx = dx / dist;
    const ny = dy / dist;
    // push them apart so they no longer overlap
    const push = (minDist - dist) / 2;
    a.x -= nx * push; a.y -= ny * push;
    b.x += nx * push; b.y += ny * push;
    // swap the velocity components along the collision normal (only if moving toward each other)
    const rel = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny;
    if (rel <= 0) return;
    a.vx -= rel * nx; a.vy -= rel * ny;
    b.vx += rel * nx; b.vy += rel * ny;
}

function render(el: HTMLDivElement | null, st: DotState) {
    if (!el) return;
    const r = st.size / 2;
    el.style.width = `${st.size}px`;
    el.style.height = `${st.size}px`;
    el.style.transform = `translate3d(${st.x - r}px, ${st.y - r}px, 0)`;
}

export default function GameBoard() {
    const { userData, challenges } = useMain();
    const livePoints = useLivePoints();
    const { error: syncError } = useScoreSync();
    const arenaRef = useRef<HTMLDivElement>(null);
    const dotRef = useRef<HTMLDivElement>(null);
    const redRefs = useRef<(HTMLDivElement | null)[]>([]);
    const arena = useRef<Arena>({ w: 400, h: 400, min: 16, max: 100 });
    const dot = useRef<DotState>(newDot());
    /** Fixed pool of red dots; inactive ones are hidden */
    const reds = useRef<RedState[]>(Array.from({ length: RED_MAX }, () => ({ ...newDot(), active: false, expiresAt: 0 })));
    const nextRedCheck = useRef(0);
    const lastHit = useRef(0);
    /** Where the player's finger/cursor last was (so dots don't spawn under it) */
    const pointer = useRef<Point | null>(null);
    const streak = useRef(0);
    const [floaters, setFloaters] = useState<Floater[]>([]);
    const [ripples, setRipples] = useState<Ripple[]>([]);
    const [session, setSession] = useState({ hits: 0, clicks: 0 });
    const idRef = useRef(0);

    // When each power-up runs out (ms, local clock), read by the animation loop
    const fx = useRef<Record<PowerupId, number>>({ slow: 0, big: 0, shield: 0, double: 0 });
    const powerups = userData?.powerups;
    useEffect(() => {
        const next: Record<PowerupId, number> = { slow: 0, big: 0, shield: 0, double: 0 };
        for (const id of Object.keys(next) as PowerupId[]) {
            const p = powerups?.[id];
            if (p?.start) next[id] = p.start.toMillis() + p.seconds * 1000;
        }
        fx.current = next;
    }, [powerups]);
    const isOn = (id: PowerupId) => fx.current[id] > Date.now();
    const muted = !useSyncExternalStore(sound.subscribe, sound.getSettings).enabled;

    const hideRed = useCallback((i: number) => {
        reds.current[i].active = false;
        const el = redRefs.current[i];
        if (el) el.style.display = "none";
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
        place(dot.current, arena.current);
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
            const big = fx.current.big > t;
            const shield = fx.current.shield > t;
            step(dot.current, a, dt, now, slow ? SLOW_SPEED : 1, big ? BIG_SCALE : 1);

            const pool = reds.current;
            // Shield clears every red dot
            if (shield) pool.forEach((r, i) => { if (r.active) hideRed(i); });

            // Maybe spawn one more (up to RED_MAX), away from the white dot, other reds and the player
            if (!shield && now >= nextRedCheck.current) {
                nextRedCheck.current = now + 1000;
                const free = pool.findIndex(r => !r.active);
                if (free !== -1 && Math.random() < RED_SPAWN_CHANCE) {
                    const r = pool[free];
                    place(r, a, [dot.current, pointer.current, ...pool.filter(o => o.active)]);
                    r.active = true;
                    r.expiresAt = now + RED_LIFE_MIN + Math.random() * (RED_LIFE_MAX - RED_LIFE_MIN);
                    const el = redRefs.current[free];
                    if (el) { el.style.display = "block"; el.style.opacity = "1"; }
                }
            }

            pool.forEach((r, i) => {
                if (!r.active) return;
                if (now >= r.expiresAt) { hideRed(i); return; }
                step(r, a, dt, now);
            });
            // bounce: white vs each red, and reds vs each other
            for (let i = 0; i < pool.length; i++) {
                if (!pool[i].active) continue;
                collide(dot.current, pool[i]);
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
            render(dotRef.current, dot.current);
            raf = requestAnimationFrame(tick);
        };
        raf = requestAnimationFrame(tick);
        return () => cancelAnimationFrame(raf);
    }, [hideRed]);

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
        const st = dot.current;
        // topmost red dot under the pointer, if any
        const redIndex = reds.current.findIndex(r => r.active && touches(r));

        if (touches(st)) {
            if (now - lastHit.current <= 90) return;
            lastHit.current = now;
            // points come from the normal size, so Big dot doesn't lower them
            const basePts = pointsForSize(st.base, arena.current.min, arena.current.max);
            const doubled = isOn("double");
            const pts = doubled ? basePts * 2 : basePts;
            scoreQueue.addHit(pts);
            setSession(x => ({ hits: x.hits + 1, clicks: x.clicks + 1 }));
            streak.current++;
            if (STREAK_TEXTS[streak.current]) sound.streak();
            else sound.hit(basePts, doubled);
            const sub = STREAK_TEXTS[streak.current] ?? (doubled ? `2× ${pickOne(HIT_TEXTS[basePts])}` : pickOne(HIT_TEXTS[basePts]));
            float({ x: st.x, y: st.y, text: `+${pts}`, sub, color: DOT_COLOR, kind: "hit" });
            if (navigator.vibrate && e.pointerType === "touch") navigator.vibrate(10);
            place(st, arena.current, [{ x: px, y: py }, ...reds.current.filter(r => r.active)]);
        } else if (redIndex !== -1) {
            const rd = reds.current[redIndex];
            if (now - lastHit.current <= 90) return;
            lastHit.current = now;
            // never take the balance below zero
            const penalty = Math.min(RED_PENALTY, Math.max(0, livePoints));
            scoreQueue.addRed(penalty);
            setSession(x => ({ ...x, clicks: x.clicks + 1 }));
            streak.current = 0;
            sound.red();
            float({ x: rd.x, y: rd.y, text: `−${penalty}`, sub: pickOne(RED_TEXTS), color: RED_COLOR, kind: "red" });
            if (navigator.vibrate && e.pointerType === "touch") navigator.vibrate([30, 40, 30]);
            hideRed(redIndex);
        } else {
            const id = ++idRef.current;
            scoreQueue.addMiss();
            setSession(x => ({ ...x, clicks: x.clicks + 1 }));
            setRipples(r => [...r.slice(-8), { id, x: px, y: py }]);
            const lostStreak = streak.current >= 5;
            streak.current = 0;
            if (lostStreak) sound.streakLost();
            else sound.miss();
            // don't show text on every single miss, it gets noisy
            if (lostStreak || Math.random() < 0.6) {
                float({ x: px, y: py, text: lostStreak ? "Streak lost!" : pickOne(MISS_TEXTS), color: "var(--muted)", kind: "miss" });
            }
            setTimeout(() => setRipples(r => r.filter(v => v.id !== id)), 500);
        }
    };

    const active = challenges.filter(c => c.status === "active");
    const accuracy = session.clicks ? Math.round((session.hits / session.clicks) * 100) : 0;

    return (
        <div className="game">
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
            <div
                ref={arenaRef}
                className="arena"
                style={{ cursor: cursorCss(userData?.equipped.cursor ?? DEFAULT_ITEM.cursor, userData?.custom.cursorUrl) }}
                onPointerDown={onPointerDown}
                onPointerMove={e => {
                    const r = arenaRef.current?.getBoundingClientRect();
                    if (r) pointer.current = { x: e.clientX - r.left, y: e.clientY - r.top };
                }}
                onPointerLeave={() => { pointer.current = null; }}
                onContextMenu={e => e.preventDefault()}
            >
                <ArenaBackground id={userData?.equipped.bg ?? DEFAULT_ITEM.bg} uploadUrl={userData?.custom.bgUrl} trackRef={arenaRef} />
                {Array.from({ length: RED_MAX }, (_, i) => (
                    <div key={i} ref={el => { redRefs.current[i] = el; }} className="dot red" style={{ display: "none" }}>
                        {userData && <DotSkin slot="red" id={userData.equipped.red} custom={userData.custom} />}
                    </div>
                ))}
                <div ref={dotRef} className="dot">
                    {userData && <DotSkin slot="dot" id={userData.equipped.dot} custom={userData.custom} />}
                </div>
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
                <div className="arena-stats">
                    <span>{accuracy}% accuracy</span>
                    <span><b><Points value={livePoints} /></b> pts</span>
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
                    <div className="arena-hint">Tap the white dot. Smaller = more points (up to 5). Avoid the red dots!</div>
                )}
            </div>
        </div>
    );
}
