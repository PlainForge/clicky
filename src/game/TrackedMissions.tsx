import { Link } from "react-router";
import { Check, Target, X } from "lucide-react";
import { currentMissions, missions, useMissions } from "../lib/missions";

/** Missions the player chose to track, shown above the play area with live progress. */
export default function TrackedMissions() {
    const state = useMissions();
    const list = currentMissions().filter(m => state.tracked.includes(m.id) && !state.claimed.includes(m.id));
    if (list.length === 0) return null;

    return (
        <div className="tracked-missions" aria-label="Tracked missions">
            {list.map(m => {
                const progress = Math.min(m.goal, state.progress[m.id] ?? 0);
                const done = progress >= m.goal;
                const pct = Math.round((progress / m.goal) * 100);
                return (
                    <div key={m.id} className={`tracked-mission ${done ? "done" : ""}`} title={m.description}>
                        <span className="tracked-icon">{done ? <Check size={14} /> : <Target size={14} />}</span>
                        <div className="tracked-body">
                            <div className="tracked-row">
                                <span className="tracked-title">{m.title}</span>
                                {done
                                    ? <Link to="/missions" className="tracked-collect">Collect</Link>
                                    : <span className="tracked-count">{progress.toLocaleString()}/{m.goal.toLocaleString()}</span>}
                            </div>
                            <div className="tracked-bar"><span style={{ width: `${pct}%` }} /></div>
                        </div>
                        <button className="tracked-close" onClick={() => missions.toggleTrack(m.id)} aria-label={`Stop tracking ${m.title}`} title="Stop tracking">
                            <X size={13} />
                        </button>
                    </div>
                );
            })}
        </div>
    );
}
