import { useState } from "react";
import { X } from "lucide-react";
import { useNavigate } from "react-router";
import { useMain } from "../contexts/MainContext";
import { challengeService, friendlyError } from "../lib/firebaseService";
import type { UserDoc } from "../lib/types";
import Avatar from "./Avatar";

const DURATIONS = [
    { label: "1 minute", value: 1 },
    { label: "5 minutes", value: 5 },
    { label: "15 minutes", value: 15 },
    { label: "1 hour", value: 60 },
    { label: "6 hours", value: 360 },
    { label: "1 day", value: 1440 },
    { label: "3 days", value: 4320 },
    { label: "1 week", value: 10080 },
];

export default function ChallengeModal({ opponent, onClose }: { opponent: UserDoc; onClose: () => void }) {
    const { userData } = useMain();
    const navigate = useNavigate();
    const [bet, setBet] = useState(0);
    const [duration, setDuration] = useState(5);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");

    if (!userData) return null;
    const maxBet = Math.max(0, Math.min(userData.points, opponent.points) - 1);

    const submit = async (e: React.FormEvent) => {
        e.preventDefault();
        setError("");
        setBusy(true);
        try {
            await challengeService.create(userData, opponent, bet, duration);
            onClose();
            navigate("/challenges");
        } catch (err) {
            setError(friendlyError(err));
        } finally {
            setBusy(false);
        }
    };

    return (
        <div className="modal-backdrop" onClick={onClose}>
            <form className="modal card" onClick={e => e.stopPropagation()} onSubmit={submit}>
                <button type="button" className="icon-btn modal-close" onClick={onClose} aria-label="Close"><X size={18} /></button>
                <h2>Challenge</h2>
                <div className="vs-row">
                    <Avatar url={userData.avatarUrl} icon={userData.avatarIcon} name={userData.displayName} border={userData.border} size={52} />
                    <span className="vs">VS</span>
                    <Avatar url={opponent.avatarUrl} icon={opponent.avatarIcon} name={opponent.displayName} border={opponent.border} size={52} />
                </div>
                <p className="muted center">
                    {opponent.displayName} must accept before the timer starts. Whoever earns more points before time runs out wins the pot.
                </p>

                <label className="field">
                    <span>Duration</span>
                    <select value={duration} onChange={e => setDuration(Number(e.target.value))}>
                        {DURATIONS.map(d => <option key={d.value} value={d.value}>{d.label}</option>)}
                    </select>
                </label>

                <label className="field">
                    <span>Bet (max {maxBet.toLocaleString()})</span>
                    <input
                        type="number"
                        min={0}
                        max={maxBet}
                        step={1}
                        value={bet}
                        onChange={e => setBet(Math.max(0, Math.min(maxBet, Math.floor(Number(e.target.value) || 0))))}
                    />
                    {maxBet > 0 && (
                        <input type="range" min={0} max={maxBet} value={bet} onChange={e => setBet(Number(e.target.value))} />
                    )}
                    <small className="muted">
                        Bets must be less than both players' points (you: {userData.points.toLocaleString()},
                        them: {opponent.points.toLocaleString()}). Your bet is held until the challenge ends.
                    </small>
                </label>

                {error && <p className="error">{error}</p>}
                <button className="btn primary" disabled={busy}>
                    {busy ? "Sending…" : `Send challenge${bet ? ` for ${bet.toLocaleString()} pts` : ""}`}
                </button>
            </form>
        </div>
    );
}
