import { useState } from "react";
import { Link, useSearchParams } from "react-router";
import { Check, History, Search, Timer, X } from "lucide-react";
import { useMain } from "../contexts/MainContext";
import { challengePayout, challengeService, CLOSED_STATUSES, friendlyError } from "../lib/firebaseService";
import { challengeEndMs, type Challenge } from "../lib/types";
import { usePresence } from "../lib/presence";
import Countdown from "../components/Countdown";
import Points from "../components/Points";
import { formatMinutes } from "../lib/format";

type Tab = "history" | "active" | "incoming" | "sent";
const RECENT = 6;

export default function Challenges() {
    const { userData, challenges } = useMain();
    const [params, setParams] = useSearchParams();
    if (!userData) return null;
    const me = userData.uid;

    const lists: Record<Tab, Challenge[]> = {
        history: challenges.filter(c => (CLOSED_STATUSES as readonly string[]).includes(c.status)),
        active: challenges.filter(c => c.status === "active" || c.status === "ready"),
        incoming: challenges.filter(c => c.status === "pending" && c.to === me),
        sent: challenges.filter(c => c.status === "pending" && c.from === me),
    };
    const tabs: { id: Tab; label: string; badge?: boolean }[] = [
        { id: "history", label: "History" },
        { id: "active", label: "Active", badge: lists.active.length > 0 },
        { id: "incoming", label: "Incoming", badge: lists.incoming.length > 0 },
        { id: "sent", label: "Sent" },
    ];
    const asked = params.get("tab") as Tab | null;
    // Open on whatever needs you; otherwise history
    const tab: Tab = asked && asked in lists ? asked
        : lists.incoming.length ? "incoming" : lists.active.length ? "active" : "history";

    const empty: Record<Tab, string> = {
        history: "No finished challenges yet.",
        active: "No active challenges.",
        incoming: "No one has challenged you yet.",
        sent: "No sent challenges waiting for an answer.",
    };
    const shown = tab === "history" ? lists.history.slice(0, RECENT) : lists[tab];

    return (
        <div className="page">
            <div className="board-head">
                <h1 className="page-title">Duels</h1>
                <Link to={`/history/${me}`} className="btn small"><History size={14} /> Full history</Link>
            </div>
            <p className="muted small">
                Challenge a <Link to="/friends">friend</Link> or <Link to="/search"><Search size={12} /> find a player</Link>.
                Duels last up to 5 minutes and start once you're both online.
            </p>

            <div className="tabs duel-tabs" role="tablist">
                {tabs.map(t => (
                    <button
                        key={t.id}
                        role="tab"
                        aria-selected={tab === t.id}
                        className={tab === t.id ? "tab active" : "tab"}
                        onClick={() => setParams({ tab: t.id }, { replace: true })}
                    >
                        {t.label}
                        {lists[t.id].length > 0 && <span className={`tab-count ${t.badge ? "hot" : ""}`}>{lists[t.id].length}</span>}
                    </button>
                ))}
            </div>

            <div key={tab} className="tab-panel">
                {shown.length === 0 ? <p className="empty">{empty[tab]}</p> : (
                    <div className="challenge-list">
                        {shown.map(c => <ChallengeCard key={c.id} c={c} me={me} />)}
                    </div>
                )}
                {tab === "history" && lists.history.length > 0 && (
                    <Link to={`/history/${me}`} className="btn full-history-btn">
                        <History size={16} /> See all {lists.history.length > RECENT ? lists.history.length : ""} challenges with full details
                    </Link>
                )}
            </div>
        </div>
    );
}

function ChallengeCard({ c, me }: { c: Challenge; me: string }) {
    const { userData } = useMain();
    const isOnline = usePresence();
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
    } else if (c.status === "aborted") {
        result = <span className="result muted">Called off · bets returned</span>;
    }

    return (
        <div className={`card challenge-card status-${c.status}`}>
            <div className="challenge-top">
                <Link to={`/u/${oppId}`} className="challenge-opp">
                    vs <b>{oppName}</b>
                    {isOnline(oppId) && <span className="online-pill">online</span>}
                </Link>
                <span className="chip">{c.bet ? <Points value={c.bet} suffix=" pts" /> : "Friendly"}</span>
            </div>

            {(c.status === "active" || c.status === "finished") && (
                <div className="challenge-score">
                    <div><span className="muted small">You</span><b><Points value={myScore} /></b></div>
                    <span className="vs">–</span>
                    <div><span className="muted small">{oppName}</span><b><Points value={oppScore} /></b></div>
                </div>
            )}

            {c.status === "ready" && (
                <p className="waiting-online small">
                    <span className={`pulse-dot ${isOnline(oppId) ? "" : "waiting"}`} />
                    {isOnline(oppId) ? "Both online, starting…" : `Starts when ${oppName} is online.`}
                </p>
            )}

            <div className="challenge-meta">
                {c.status === "active" && end
                    ? <span><Timer size={14} /> <Countdown to={end} /> left</span>
                    : <span className="muted small"><Timer size={14} /> {formatMinutes(c.durationMinutes)}</span>}
                {result}
            </div>

            {c.status === "active" && <Link to="/play" className="btn primary small">Play now</Link>}

            {c.status === "ready" && (
                <div className="challenge-actions">
                    <button className="btn small" disabled={busy} onClick={() => act(() => challengeService.abort(c))}>
                        Call off (refund both)
                    </button>
                </div>
            )}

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
