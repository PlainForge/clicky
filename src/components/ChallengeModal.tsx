import { useState } from "react";
import { X } from "lucide-react";
import { useNavigate } from "react-router";
import { useMain } from "../contexts/MainContext";
import { challengeService, friendlyError } from "../lib/firebaseService";
import { usePresence } from "../lib/presence";
import type { UserDoc } from "../lib/types";
import Avatar from "./Avatar";
import Portal from "./Portal";

/** Challenges are 5 minutes max (checked again in firestore.rules) */
const DURATIONS = [1, 2, 3, 4, 5];

export default function ChallengeModal({ opponent, onClose }: { opponent: UserDoc; onClose: () => void }) {
    const { userData } = useMain();
    const navigate = useNavigate();
    const [bet, setBet] = useState(0);
    const [duration, setDuration] = useState(3);
    const isOnline = usePresence();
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
        <Portal>
        <div className="modal-backdrop" onClick={onClose}>
            <form className="modal card" onClick={e => e.stopPropagation()} onSubmit={submit}>
                <button type="button" className="icon-btn modal-close" onClick={onClose} aria-label="Close"><X size={18} /></button>
                <h2>Challenge</h2>
                <div className="vs-row">
                    <Avatar url={userData.avatarUrl} icon={userData.avatarIcon} name={userData.displayName} border={userData.border} size={52} />
                    <span className="vs">VS</span>
                    <Avatar url={opponent.avatarUrl} icon={opponent.avatarIcon} name={opponent.displayName} border={opponent.border} size={52} online={isOnline(opponent.uid)} />
                </div>
                <p className="muted center">
                    {opponent.displayName} must accept, and the timer only starts once you're <b>both online</b>.
                    Whoever earns more points before time runs out wins the pot.
                </p>
                <p className={`center small ${isOnline(opponent.uid) ? "online-text" : "muted"}`}>
                    {isOnline(opponent.uid) ? "● Online now" : "○ Offline. It'll start when they're back."}
                </p>

                <div className="field">
                    <span>Duration</span>
                    <div className="segmented duration-pick">
                        {DURATIONS.map(d => (
                            <button type="button" key={d} className={duration === d ? "active" : ""} onClick={() => setDuration(d)}>
                                {d} min
                            </button>
                        ))}
                    </div>
                </div>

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
                <div className="modal-buttons">
                    <button className="btn primary" disabled={busy}>
                        {busy ? "Sending…" : `Send challenge${bet ? ` for ${bet.toLocaleString()} pts` : ""}`}
                    </button>
                </div>
            </form>
        </div>
        </Portal>
    );
}
