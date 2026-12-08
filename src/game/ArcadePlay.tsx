import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { RotateCcw, Timer, Trophy, X } from "lucide-react";
import { useMain } from "../contexts/MainContext";
import { arcadeRunExpired, arcadeService, friendlyError } from "../lib/firebaseService";
import { ARCADE_COLORS, ARCADE_COUNTDOWN, ARCADE_WRONG_PENALTY, arcadeGame, targetColor, type ArcadeColor } from "../lib/arcade";
import type { ArcadeRun } from "../lib/types";
import { sound } from "../lib/sound";
import { missions } from "../lib/missions";
import { cursorCss, DEFAULT_ITEM } from "../lib/cosmetics";
import { arenaSizeStyle, useGameSize } from "../lib/gameSize";
import ArenaBackground from "./ArenaBackground";
import { collide, newDot, place, render, step, type Arena, type DotState } from "./physics";

type Phase = "loading" | "missing" | "countdown" | "playing" | "saving" | "won" | "lost";

interface ArcadeDot extends DotState { color: ArcadeColor }

interface Pop { id: number; x: number; y: number; text: string; good: boolean }

export default function ArcadePlay() {
    const { runId = "" } = useParams();
    const { userData } = useMain();
    const navigate = useNavigate();
    const [run, setRun] = useState<ArcadeRun | null | undefined>(undefined);
    const [phase, setPhase] = useState<Phase>("loading");
    const [count, setCount] = useState(ARCADE_COUNTDOWN);
    const [hits, setHits] = useState(0);
    const [timeLeft, setTimeLeft] = useState(0);
    const [pops, setPops] = useState<Pop[]>([]);
    const [error, setError] = useState("");
    /** Play area size from Settings */
    const areaSize = useGameSize();

    const arenaRef = useRef<HTMLDivElement>(null);
    const dotEls = useRef<(HTMLDivElement | null)[]>([]);
    const dots = useRef<ArcadeDot[]>([]);
    const arena = useRef<Arena>({ w: 400, h: 400, min: 20, max: 60 });
    const deadline = useRef(0);
    const hitsRef = useRef(0);
    const phaseRef = useRef<Phase>("loading");
    const popId = useRef(0);
    const runRef = useRef<ArcadeRun | null>(null);
    /** Set once the result has been sent, so leaving the page doesn't send it again */
    const settled = useRef(false);

    const game = run ? arcadeGame(run.game) : null;
    // the colour is fixed when the run starts (so midnight can't change it mid-game)
    const [target, setTarget] = useState<ArcadeColor | null>(null);

    const setPhaseBoth = (p: Phase) => { phaseRef.current = p; setPhase(p); };

    // Load the run once
    useEffect(() => {
        if (!runId) return;
        return arcadeService.subscribeRun(runId, r => {
            setRun(prev => prev === undefined || prev === null ? r : (r ? { ...prev, status: r.status, hits: r.hits } : prev));
        });
    }, [runId]);

    // Decide what to show for the loaded run
    useEffect(() => {
        if (run === undefined || phaseRef.current !== "loading") return;
        if (run === null || !userData || run.uid !== userData.uid || !arcadeGame(run.game)) { setPhaseBoth("missing"); return; }
        runRef.current = run;
        setTarget(targetColor(run.game, run.startAt ? run.startAt.toDate() : new Date()));
        if (run.status !== "playing") {
            settled.current = true;
            hitsRef.current = run.hits;
            setHits(run.hits);
            setPhaseBoth(run.status === "won" ? "won" : "lost");
        } else if (arcadeRunExpired(run)) {
            settled.current = true;
            setPhaseBoth("lost");
            arcadeService.finish(run.uid, run, false, 0).catch(() => {});
        } else {
            setPhaseBoth("countdown");
        }
    }, [run, userData]);

    const finish = useCallback(async (won: boolean) => {
        const r = runRef.current;
        if (!r || settled.current) return;
        settled.current = true;
        setPhaseBoth("saving");
        for (let attempt = 0; attempt < 4; attempt++) {
            try {
                await arcadeService.finish(r.uid, r, won, hitsRef.current);
                if (won) { sound.win(); missions.arcadeWin(); } else sound.lose();
                setPhaseBoth(won ? "won" : "lost");
                return;
            } catch (err) {
                // a very fast win can reach the server a moment too early: wait and retry
                if (attempt === 3) {
                    setError(friendlyError(err));
                    setPhaseBoth("lost");
                    return;
                }
                await new Promise(res => setTimeout(res, 1500));
            }
        }
    }, []);

    // Leaving mid-game counts as a loss
    useEffect(() => () => {
        if (!settled.current && runRef.current && (phaseRef.current === "countdown" || phaseRef.current === "playing")) {
            settled.current = true;
            const r = runRef.current;
            arcadeService.finish(r.uid, r, false, hitsRef.current).catch(() => {});
        }
    }, []);

    // 3-2-1
    useEffect(() => {
        if (phase !== "countdown") return;
        setCount(ARCADE_COUNTDOWN);
        let n = ARCADE_COUNTDOWN;
        sound.hit(1);
        const t = window.setInterval(() => {
            n--;
            if (n > 0) { setCount(n); sound.hit(1); return; }
            window.clearInterval(t);
            sound.hit(5);
            setPhaseBoth("playing");
        }, 1000);
        return () => window.clearInterval(t);
    }, [phase]);

    // Set up dots when play starts
    useEffect(() => {
        if (phase !== "playing" || !game || !target || !arenaRef.current) return;
        const el = arenaRef.current;
        const r = el.getBoundingClientRect();
        const minDim = Math.min(r.width, r.height);
        arena.current = { w: r.width, h: r.height, min: Math.max(22, minDim * 0.055), max: Math.max(34, minDim * 0.1) };
        const decoys = ARCADE_COLORS.filter(c => c.id !== target.id);
        const list: ArcadeDot[] = [];
        for (let i = 0; i < game.dots; i++) {
            const d: ArcadeDot = { ...newDot(), color: i < game.targets ? target : decoys[i % decoys.length] };
            place(d, arena.current, list);
            list.push(d);
        }
        dots.current = list;
        list.forEach((d, i) => {
            const de = dotEls.current[i];
            if (de) { de.style.background = d.color.hex; de.style.display = "block"; }
        });
        deadline.current = performance.now() + game.seconds * 1000;
        setTimeLeft(game.seconds * 1000);

        let raf = 0;
        let last = performance.now();
        let nextSwap = last + 1400;
        let lastShown = 0;
        const tick = (now: number) => {
            const dt = Math.min(0.05, (now - last) / 1000);
            last = now;
            const a = arena.current;
            const ds = dots.current;
            // colours swap: a target trades colours with a random decoy
            if (game.swaps && now >= nextSwap) {
                nextSwap = now + 900 + Math.random() * 1200;
                const ti = ds.findIndex(d => d.color.id === target.id);
                const oi = Math.floor(Math.random() * ds.length);
                if (ti !== -1 && ds[oi].color.id !== target.id) {
                    [ds[ti].color, ds[oi].color] = [ds[oi].color, ds[ti].color];
                    const e1 = dotEls.current[ti], e2 = dotEls.current[oi];
                    if (e1) e1.style.background = ds[ti].color.hex;
                    if (e2) e2.style.background = ds[oi].color.hex;
                }
            }
            for (const d of ds) step(d, a, dt, now, game.speed);
            for (let i = 0; i < ds.length; i++) for (let j = i + 1; j < ds.length; j++) collide(ds[i], ds[j]);
            ds.forEach((d, i) => render(dotEls.current[i], d));
            const left = deadline.current - now;
            if (now - lastShown >= 100) { lastShown = now; setTimeLeft(Math.max(0, left)); }
            if (left <= 0 && phaseRef.current === "playing") {
                void finish(false);
                return;
            }
            if (phaseRef.current !== "playing") return;
            raf = requestAnimationFrame(tick);
        };
        raf = requestAnimationFrame(tick);
        return () => cancelAnimationFrame(raf);
    }, [phase, game, target, finish]);

    const pop = (x: number, y: number, text: string, good: boolean) => {
        const id = ++popId.current;
        setPops(p => [...p.slice(-8), { id, x, y, text, good }]);
        setTimeout(() => setPops(p => p.filter(v => v.id !== id)), 700);
    };

    const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
        if (!e.isPrimary || phaseRef.current !== "playing" || !game || !target) return;
        const rect = arenaRef.current!.getBoundingClientRect();
        const px = e.clientX - rect.left;
        const py = e.clientY - rect.top;
        const tol = e.pointerType === "touch" ? 6 : 2;
        let best = -1;
        let bestDist = Infinity;
        dots.current.forEach((d, i) => {
            const dist = Math.hypot(px - d.x, py - d.y);
            if (dist <= d.size / 2 + tol && dist < bestDist) { best = i; bestDist = dist; }
        });
        if (best === -1) return; // empty space: no penalty
        const d = dots.current[best];
        if (d.color.id === target.id) {
            hitsRef.current++;
            setHits(hitsRef.current);
            sound.hit(Math.min(5, 1 + Math.floor((hitsRef.current / game.target) * 5)));
            pop(d.x, d.y, `${hitsRef.current}/${game.target}`, true);
            place(d, arena.current, [{ x: px, y: py }]);
            if (hitsRef.current >= game.target) void finish(true);
        } else {
            deadline.current -= ARCADE_WRONG_PENALTY * 1000;
            sound.red();
            pop(d.x, d.y, `−${ARCADE_WRONG_PENALTY}s`, false);
            const el = arenaRef.current;
            if (el) { el.classList.remove("shake"); void el.offsetWidth; el.classList.add("shake"); }
            if (navigator.vibrate && e.pointerType === "touch") navigator.vibrate([30, 40, 30]);
        }
    };

    if (phase === "missing") {
        return (
            <div className="page">
                <p className="empty">That arcade run doesn't exist.</p>
                <Link to="/arcade" className="btn">Back to the arcade</Link>
            </div>
        );
    }

    const secs = Math.ceil(timeLeft / 1000);
    const pct = game ? Math.max(0, Math.min(100, (timeLeft / (game.seconds * 1000)) * 100)) : 100;
    const done = phase === "won" || phase === "lost";

    return (
        <div className="game arcade-play">
            <div className="arcade-hud">
                <button className="icon-btn" onClick={() => navigate("/arcade")} aria-label="Leave" title={done ? "Back to the arcade" : "Give up (you lose your bet)"}><X size={18} /></button>
                {target && game && (
                    <span className="arcade-hud-target">
                        Tap <span className="arcade-hud-swatch" style={{ background: target.hex }} /> <b style={{ color: target.hex }}>{target.name}</b>
                    </span>
                )}
                <span className="arcade-hud-count"><b>{hits}</b>/{game?.target ?? "–"}</span>
                <span className={`arcade-hud-time ${secs <= 5 && phase === "playing" ? "low" : ""}`}><Timer size={15} /> {phase === "playing" ? secs : game?.seconds ?? 0}s</span>
                <div className="arcade-timebar"><span style={{ width: `${phase === "playing" ? pct : 100}%` }} /></div>
            </div>
            <div className="arena-frame">
            <div
                ref={arenaRef}
                className="arena arcade-arena"
                // your equipped cursor from the shop, same as the main game
                style={{ ...arenaSizeStyle(areaSize), cursor: cursorCss(userData?.equipped.cursor ?? DEFAULT_ITEM.cursor, userData?.custom.cursorUrl) }}
                onPointerDown={onPointerDown} onContextMenu={e => e.preventDefault()}>
                {/* your equipped background from the shop (dot skins aren't used: the colours are the game) */}
                <ArenaBackground id={userData?.equipped.bg ?? DEFAULT_ITEM.bg} uploadUrl={userData?.custom.bgUrl} trackRef={arenaRef} />
                {game && Array.from({ length: game.dots }, (_, i) => (
                    <div key={i} ref={el => { dotEls.current[i] = el; }} className="dot arcade-dot" style={{ display: "none" }} />
                ))}
                {pops.map(p => (
                    <span key={p.id} className={`arcade-pop ${p.good ? "good" : "bad"}`} style={{ left: p.x, top: p.y }}>{p.text}</span>
                ))}
                {phase === "loading" && <div className="arcade-overlay"><p className="muted">Loading…</p></div>}
                {phase === "countdown" && target && game && (
                    <div className="arcade-overlay">
                        <p className="arcade-brief">Tap <b style={{ color: target.hex }}>{game.target} {target.name}</b> dots in {game.seconds}s</p>
                        <span key={count} className="arcade-count">{count}</span>
                        <p className="muted small">Wrong colour = −{ARCADE_WRONG_PENALTY}s</p>
                    </div>
                )}
                {phase === "saving" && <div className="arcade-overlay"><p className="muted">Saving result…</p></div>}
                {done && run && game && (
                    <div className="arcade-overlay">
                        <div className={`arcade-result card ${phase}`}>
                            {phase === "won" ? <Trophy size={40} /> : <X size={40} />}
                            <h2>{phase === "won" ? "You won!" : "Time's up!"}</h2>
                            <p className="arcade-result-pts">
                                {phase === "won" ? `+${(run.bet * game.mult).toLocaleString()} points` : `−${run.bet.toLocaleString()} points`}
                            </p>
                            <p className="muted small">{hits}/{game.target} {target?.name ?? ""} dots</p>
                            {error && <p className="error small">{error}</p>}
                            <div className="arcade-result-actions">
                                <Link to="/arcade" className="btn primary"><RotateCcw size={16} /> Play again</Link>
                                <Link to="/" className="btn">Back to the game</Link>
                            </div>
                        </div>
                    </div>
                )}
            </div>
            </div>
        </div>
    );
}
