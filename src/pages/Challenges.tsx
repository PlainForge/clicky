import { useState } from "react";
import { Link } from "react-router";
import { Check, Timer, X } from "lucide-react";
import { useMain } from "../contexts/MainContext";
import { challengePayout, challengeService, friendlyError } from "../lib/firebaseService";
import { challengeEndMs, type Challenge } from "../lib/types";
import Countdown from "../components/Countdown";
import Points from "../components/Points";
import { formatMinutes } from "../lib/format";

export default function Challenges() {
    const { userData, challenges } = useMain();
    if (!userData) return null;
    const me = userData.uid;

    const incoming = challenges.filter(c => c.status === "pending" && c.to === me);
    const outgoing = challenges.filter(c => c.status === "pending" && c.from === me);
    const active = challenges.filter(c => c.status === "active");
    const past = challenges.filter(c => c.status === "finished" || c.status === "declined" || c.status === "cancelled");

    return (
        <div className="page">
            <h1 className="page-title">Challenges</h1>
            <p className="muted">Challenge another player from the <Link to="/search">search page</Link> or their profile.</p>

            <Section title="Active" list={active} empty="No active challenges." me={me} />
            <Section title="Incoming" list={incoming} empty="No one has challenged you yet." me={me} />
            <Section title="Waiting for response" list={outgoing} empty="No sent challenges pending." me={me} />
            <Section title="History" list={past} empty="No finished challenges." me={me} />
        </div>
    );
}

function Section({ title, list, empty, me }: { title: string; list: Challenge[]; empty: string; me: string }) {
    return (
        <section className="challenge-section">
            <h2>{title} {list.length > 0 && <span className="muted">({list.length})</span>}</h2>
            {list.length === 0 ? <p className="muted small">{empty}</p> : (
                <div className="challenge-list">
                    {list.map(c => <ChallengeCard key={c.id} c={c} me={me} />)}
                </div>
            )}
        </section>
    );
}

function ChallengeCard({ c, me }: { c: Challenge; me: string }) {
    const { userData } = useMain();
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");
    const oppId = c.from === me ? c.to : c.from;
    const oppName = c.from === me ? c.toName : c.fromName;
    const myScore = c.scores[me] ?? 0;
    const oppScore = c.scores[oppId] ?? 0;
    const end = challengeEndMs(c);

    const act = async (fn: () => Promise<unknown>) => {
        setBusy(true);
        setError("");
        try { await fn(); } catch (err) { setError(friendlyError(err)); } finally { setBusy(false); }
    };

    let result: React.ReactNode = null;
    if (c.status === "finished") {
        const payout = challengePayout(c, me);
        if (c.winner === "tie") result = <span className="result tie">Tie · bet returned</span>;
        else if (c.winner === me) result = <span className="result win">You won{c.bet ? <> +<Points value={payout} /></> : ""}</span>;
        else result = <span className="result loss">You lost{c.bet ? <> −<Points value={c.bet} /></> : ""}</span>;
    } else if (c.status === "declined") {
        result = <span className="result muted">{c.from === me ? "Declined" : "You declined"}</span>;
    } else if (c.status === "cancelled") {
        result = <span className="result muted">Cancelled</span>;
    }

    return (
        <div className={`card challenge-card status-${c.status}`}>
            <div className="challenge-top">
                <Link to={`/u/${oppId}`} className="challenge-opp">vs <b>{oppName}</b></Link>
                <span className="chip">{c.bet ? <Points value={c.bet} suffix=" pts" /> : "Friendly"}</span>
            </div>

            {(c.status === "active" || c.status === "finished") && (
                <div className="challenge-score">
                    <div><span className="muted small">You</span><b><Points value={myScore} /></b></div>
                    <span className="vs">–</span>
                    <div><span className="muted small">{oppName}</span><b><Points value={oppScore} /></b></div>
                </div>
            )}

            <div className="challenge-meta">
                {c.status === "active" && end
                    ? <span><Timer size={14} /> <Countdown to={end} /> left</span>
                    : <span className="muted small"><Timer size={14} /> {formatMinutes(c.durationMinutes)}</span>}
                {result}
            </div>

            {c.status === "active" && <Link to="/" className="btn primary small">Play now</Link>}

            {c.status === "pending" && c.to === me && (
                <div className="challenge-actions">
                    <button
                        className="btn primary small"
                        disabled={busy || (c.bet > 0 && (userData?.points ?? 0) <= c.bet)}
                        onClick={() => userData && act(() => challengeService.accept(userData, c))}
                    >
                        <Check size={14} /> Accept
                    </button>
                    <button className="btn small" disabled={busy} onClick={() => act(() => challengeService.decline(c))}>
                        <X size={14} /> Decline
                    </button>
                </div>
            )}
            {c.status === "pending" && c.to === me && c.bet > 0 && (userData?.points ?? 0) <= c.bet && (
                <p className="error small">You need more than {c.bet.toLocaleString()} points to accept.</p>
            )}
            {c.status === "pending" && c.from === me && (
                <div className="challenge-actions">
                    <span className="muted small">Waiting for {oppName}…</span>
                    <button className="btn small" disabled={busy} onClick={() => act(() => challengeService.cancel(c))}>Cancel</button>
                </div>
            )}
            {error && <p className="error small">{error}</p>}
        </div>
    );
}
