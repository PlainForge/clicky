import { useState } from "react";
import { Link } from "react-router";
import { CalendarDays, CalendarRange, CircleCheck, Coins, Pin, Target } from "lucide-react";
import { useMain } from "../contexts/MainContext";
import { friendlyError, missionService } from "../lib/firebaseService";
import { currentMissions, dayEnds, MAX_TRACKED, missions, useMissions, weekEnds, type Mission } from "../lib/missions";
import { sound } from "../lib/sound";
import Countdown from "../components/Countdown";

const DIFFICULTY = ["Easy", "Medium", "Hard"];

interface CardProps {
    m: Mission;
    progress: number;
    claimed: boolean;
    busy: boolean;
    tracked: boolean;
    onClaim: () => void;
    onTrack: () => void;
}

function MissionCard({ m, progress, claimed, onClaim, busy, tracked, onTrack }: CardProps) {
    const done = progress >= m.goal;
    const pct = Math.min(100, Math.round((progress / m.goal) * 100));
    return (
        <div className={`mission card ${done ? "done" : ""} ${claimed ? "claimed" : ""} ${tracked ? "tracked" : ""}`}>
            <div className="mission-top">
                <span className={`mission-diff d${m.slot}`}>{DIFFICULTY[m.slot]}</span>
                <span className="mission-reward"><Coins size={14} /> {m.reward.toLocaleString()}</span>
            </div>
            <b className="mission-title">{m.title}</b>
            <p className="muted small mission-desc">{m.description}</p>
            <div className="mission-bar" aria-label={`${progress} of ${m.goal}`}>
                <span style={{ width: `${pct}%` }} />
            </div>
            <div className="mission-bottom">
                <span className="small muted">{Math.min(progress, m.goal).toLocaleString()} / {m.goal.toLocaleString()}</span>
                {claimed ? (
                    <span className="mission-claimed"><CircleCheck size={15} /> Collected</span>
                ) : done ? (
                    <button className="btn primary small" onClick={onClaim} disabled={busy}>{busy ? "Collecting…" : "Collect"}</button>
                ) : (
                    <div className="mission-actions">
                        <button
                            className={`btn small track-btn ${tracked ? "on" : ""}`}
                            onClick={onTrack}
                            aria-pressed={tracked}
                            title={tracked ? "Stop showing this mission on the game page" : "Show this mission's progress on the game page"}
                        >
                            {tracked ? <><Pin size={14} fill="currentColor" /> Tracking</> : <><Pin size={14} /> Track</>}
                        </button>
                        <Link to={m.kind === "arcade" ? "/arcade" : "/play"} className="btn small">Go</Link>
                    </div>
                )}
            </div>
        </div>
    );
}

export default function Missions() {
    const { userData } = useMain();
    const state = useMissions();
    const [busy, setBusy] = useState<string | null>(null);
    const [error, setError] = useState("");
    if (!userData) return null;

    const list = currentMissions();
    const daily = list.filter(m => m.period === "daily");
    const weekly = list.filter(m => m.period === "weekly");

    const claim = async (m: Mission) => {
        setBusy(m.id);
        setError("");
        try {
            const paid = await missionService.claim(userData.uid, m);
            missions.markClaimed(m.id);
            if (paid) sound.win();
        } catch (err) {
            setError(friendlyError(err));
        } finally {
            setBusy(null);
        }
    };

    const section = (title: string, icon: React.ReactNode, items: Mission[], ends: number) => (
        <section className="mission-section">
            <div className="mission-section-head">
                <h2>{icon} {title}</h2>
                <span className="muted small">New in <Countdown to={ends} /></span>
            </div>
            <div className="mission-grid">
                {items.map(m => (
                    <MissionCard
                        key={m.id}
                        m={m}
                        progress={state.progress[m.id] ?? 0}
                        claimed={state.claimed.includes(m.id)}
                        tracked={state.tracked.includes(m.id)}
                        onTrack={() => {
                            setError("");
                            if (!missions.toggleTrack(m.id)) setError(`You can track up to ${MAX_TRACKED} missions. Untrack one first.`);
                        }}
                        busy={busy === m.id}
                        onClaim={() => void claim(m)}
                    />
                ))}
            </div>
        </section>
    );

    return (
        <div className="page missions-page">
            <h1 className="page-title"><Target size={26} /> Missions</h1>
            <p className="muted">Finish missions while you play to earn points. Collect each reward before the mission resets. Tap Track to keep up to {MAX_TRACKED} missions on screen while you play.</p>
            {error && <p className="error">{error}</p>}
            {section("Daily", <CalendarDays size={18} />, daily, dayEnds())}
            {section("Weekly", <CalendarRange size={18} />, weekly, weekEnds())}
        </div>
    );
}
