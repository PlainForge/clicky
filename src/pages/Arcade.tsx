import { useEffect, useState } from "react";
import { useNavigate } from "react-router";
import { Coins, Joystick, Play, Timer, Zap } from "lucide-react";
import { useMain } from "../contexts/MainContext";
import { arcadeService, friendlyError } from "../lib/firebaseService";
import { ARCADE_GAMES, ARCADE_MAX_BET, ARCADE_MIN_BET, ARCADE_WRONG_PENALTY, arcadeGame, targetColor, type ArcadeGame } from "../lib/arcade";
import type { ArcadeRun } from "../lib/types";
import { useLivePoints } from "../lib/useScoreSync";

const BET_PRESETS = [10, 50, 100, 500, 1000, 5000];
const SLIDER_STEPS = 1000;

/** Round to a tidy amount: 5s under 100, 10s under 1,000, then 50s. */
function tidy(n: number): number {
    const step = n < 100 ? 5 : n < 1000 ? 10 : 50;
    return Math.round(n / step) * step;
}

/** The slider is logarithmic, so small bets are as easy to pick as big ones. */
function sliderToBet(pos: number, max: number): number {
    if (max <= ARCADE_MIN_BET) return ARCADE_MIN_BET;
    if (pos >= SLIDER_STEPS) return max;
    const v = ARCADE_MIN_BET * Math.pow(max / ARCADE_MIN_BET, pos / SLIDER_STEPS);
    return Math.min(max, Math.max(ARCADE_MIN_BET, tidy(v)));
}
function betToSlider(bet: number, max: number): number {
    if (max <= ARCADE_MIN_BET || !Number.isFinite(bet)) return 0;
    const b = Math.min(max, Math.max(ARCADE_MIN_BET, bet));
    return Math.round((Math.log(b / ARCADE_MIN_BET) / Math.log(max / ARCADE_MIN_BET)) * SLIDER_STEPS);
}

function GameCard({ g, selected, onSelect }: { g: ArcadeGame; selected: boolean; onSelect: () => void }) {
    const color = targetColor(g.id);
    return (
        <button className={`arcade-card ${selected ? "selected" : ""} diff-${g.difficulty.toLowerCase()}`} onClick={onSelect}>
            <div className="arcade-card-top">
                <span className="arcade-diff">{g.difficulty}</span>
                <span className="arcade-mult">{g.mult}×</span>
            </div>
            <div className="arcade-swatches" aria-hidden>
                {Array.from({ length: 7 }, (_, i) => (
                    <span key={i} className={i === 3 ? "target" : ""} style={{ background: i === 3 ? color.hex : `hsl(${(i * 53 + g.id.length * 40) % 360} 70% 60%)` }} />
                ))}
            </div>
            <b className="arcade-name">{g.name}</b>
            <span className="arcade-goal">
                Tap <b style={{ color: color.hex }}>{g.target} {color.name}</b> dots
            </span>
            <span className="muted small arcade-meta"><Timer size={13} /> {g.seconds}s · {g.dots} dots{g.swaps ? " · colours swap" : ""}</span>
        </button>
    );
}

export default function Arcade() {
    const { userData } = useMain();
    const livePoints = useLivePoints();
    const navigate = useNavigate();
    const [gameId, setGameId] = useState(ARCADE_GAMES[0].id);
    const [betText, setBetText] = useState("50");
    const bet = betText === "" ? NaN : Number(betText);
    const setBetValue = (n: number) => setBetText(String(Math.max(0, Math.floor(n))));
    /** Typing: digits only (commas/spaces are ignored) */
    const setBetFromText = (raw: string) => setBetText(raw.replace(/[^0-9]/g, "").replace(/^0+(?=\d)/, "").slice(0, 7));
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");
    const [history, setHistory] = useState<ArcadeRun[] | null>(null);
    const uid = userData?.uid;

    useEffect(() => {
        if (!uid) return;
        arcadeService.history(uid).then(setHistory).catch(() => setHistory([]));
    }, [uid]);

    if (!userData) return null;
    const game = arcadeGame(gameId)!;
    const color = targetColor(game.id);
    const maxBet = Math.min(ARCADE_MAX_BET, Math.max(0, Math.floor(livePoints)));
    const betOk = Number.isInteger(bet) && bet >= ARCADE_MIN_BET && bet <= maxBet;
    const sliderPos = betToSlider(bet, maxBet);

    const start = async () => {
        if (!betOk) return;
        setBusy(true);
        setError("");
        try {
            const id = await arcadeService.start(userData.uid, game.id, bet, userData.lastArcade);
            navigate(`/arcade/play/${id}`);
        } catch (err) {
            setError(friendlyError(err));
            setBusy(false);
        }
    };

    const wins = history?.filter(r => r.status === "won").length ?? 0;
    const played = history?.filter(r => r.status !== "playing").length ?? 0;

    return (
        <div className="page arcade-page">
            <h1 className="page-title"><Joystick size={26} /> Arcade</h1>
            <p className="muted">Pick a challenge, bet points and beat the clock. Tap only the target colour: every wrong tap costs {ARCADE_WRONG_PENALTY} seconds. Win and your bet is multiplied. Target colours change every day.</p>

            <div className="arcade-grid">
                {ARCADE_GAMES.map(g => <GameCard key={g.id} g={g} selected={g.id === gameId} onSelect={() => setGameId(g.id)} />)}
            </div>

            <div className="card arcade-bet">
                <div className="arcade-bet-head">
                    <div>
                        <b>{game.name}</b>
                        <p className="muted small">{game.blurb} Tap {game.target} <span style={{ color: color.hex }}>{color.name}</span> dots in {game.seconds}s.</p>
                    </div>
                    <span className="arcade-payout"><Zap size={14} /> Win {(betOk ? bet * game.mult : 0).toLocaleString()}</span>
                </div>
                <div className="arcade-bet-label">
                    <label className="small muted" htmlFor="arcade-bet">Your bet</label>
                    <span className="small muted">You have {Math.floor(livePoints).toLocaleString()} pts</span>
                </div>
                <div className={`bet-box ${betText !== "" && !betOk ? "invalid" : ""}`}>
                    <Coins size={22} className="bet-box-icon" />
                    <input
                        id="arcade-bet"
                        type="text"
                        inputMode="numeric"
                        autoComplete="off"
                        enterKeyHint="done"
                        placeholder="0"
                        value={betText}
                        onChange={e => setBetFromText(e.target.value)}
                        onBlur={() => { if (betText !== "") setBetValue(Math.min(Math.max(bet, ARCADE_MIN_BET), Math.max(ARCADE_MIN_BET, maxBet))); }}
                        onKeyDown={e => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }}
                    />
                    <span className="bet-box-unit">pts</span>
                    <button type="button" className="bet-max" onClick={() => setBetValue(maxBet)} disabled={maxBet < ARCADE_MIN_BET}>Max</button>
                </div>
                <input
                    type="range"
                    className="bet-slider"
                    aria-label="Bet amount"
                    min={0}
                    max={SLIDER_STEPS}
                    step={1}
                    disabled={maxBet <= ARCADE_MIN_BET}
                    value={sliderPos}
                    style={{ "--fill": `${(sliderPos / SLIDER_STEPS) * 100}%` } as React.CSSProperties}
                    onChange={e => setBetValue(sliderToBet(Number(e.target.value), maxBet))}
                />
                <div className="bet-scale small muted">
                    <span>{ARCADE_MIN_BET}</span>
                    <span>{Math.max(ARCADE_MIN_BET, maxBet).toLocaleString()}</span>
                </div>
                <div className="chip-row arcade-presets">
                    {BET_PRESETS.filter(p => p <= ARCADE_MAX_BET).map(p => (
                        <button key={p} className={`chip-tab ${bet === p ? "active" : ""}`} disabled={p > maxBet} onClick={() => setBetValue(p)}>{p.toLocaleString()}</button>
                    ))}
                </div>
                {!betOk && (
                    <p className="small error">
                        {maxBet < ARCADE_MIN_BET ? `You need at least ${ARCADE_MIN_BET} points to play.` : `Bet between ${ARCADE_MIN_BET} and ${maxBet.toLocaleString()} points.`}
                    </p>
                )}
                {error && <p className="error small">{error}</p>}
                <button className="btn primary arcade-go" onClick={() => void start()} disabled={!betOk || busy}>
                    <Play size={18} /> {busy ? "Starting…" : `Accept & bet ${betOk ? bet.toLocaleString() : ""}`}
                </button>
            </div>

            <section className="card">
                <h2>Recent runs</h2>
                {history === null ? <p className="muted small">Loading…</p> : history.length === 0 ? (
                    <p className="muted small">No runs yet. Your results show up here.</p>
                ) : (
                    <>
                        <p className="muted small">{wins} won of {played} played</p>
                        <ul className="arcade-history">
                            {history.map(r => {
                                const g = arcadeGame(r.game);
                                const net = r.status === "won" ? r.bet * ((g?.mult ?? 1) - 1) : r.status === "lost" ? -r.bet : 0;
                                return (
                                    <li key={r.id} className={`arcade-run ${r.status}`}>
                                        <span>{g?.name ?? r.game}</span>
                                        <span className="muted small">{r.hits}/{g?.target ?? "?"} · bet {r.bet.toLocaleString()}</span>
                                        <b className="arcade-net">{r.status === "playing" ? "In play" : `${net > 0 ? "+" : ""}${net.toLocaleString()}`}</b>
                                    </li>
                                );
                            })}
                        </ul>
                    </>
                )}
            </section>
        </div>
    );
}
