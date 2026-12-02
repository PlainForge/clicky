import { useEffect, useState } from "react";
import { Link, useParams } from "react-router";
import { ArrowLeft, Calendar, Coins, Swords, Timer } from "lucide-react";
import { useMain } from "../contexts/MainContext";
import { challengeService, userService } from "../lib/firebaseService";
import type { Challenge, UserDoc } from "../lib/types";
import Loading from "../components/Loading";
import Points from "../components/Points";

type Outcome = "win" | "loss" | "tie" | "off";

function outcomeOf(c: Challenge, uid: string): Outcome {
    if (c.status !== "finished") return "off";
    if (c.winner === "tie") return "tie";
    return c.winner === uid ? "win" : "loss";
}

/** Points this player gained (+) or lost (−) from the bet. */
function netOf(c: Challenge, uid: string): number {
    const o = outcomeOf(c, uid);
    return o === "win" ? c.bet : o === "loss" ? -c.bet : 0;
}

const OFF_LABEL: Record<string, string> = {
    declined: "Declined",
    cancelled: "Cancelled",
    aborted: "Called off",
};

export default function ChallengeHistory() {
    const { uid = "" } = useParams();
    const { userData } = useMain();
    const isSelf = userData?.uid === uid;
    const [data, setData] = useState<{ uid: string; list: Challenge[]; user: UserDoc | null } | null>(null);
    const [filter, setFilter] = useState<"all" | "finished">("finished");

    useEffect(() => {
        let alive = true;
        Promise.all([challengeService.history(uid), userService.get(uid)])
            .then(([list, user]) => { if (alive) setData({ uid, list, user }); })
            .catch(() => { if (alive) setData({ uid, list: [], user: null }); });
        return () => { alive = false; };
    }, [uid]);

    if (!data || data.uid !== uid) return <Loading inline />;
    const name = isSelf ? "Your" : `${data.user?.displayName ?? "Player"}'s`;
    const finished = data.list.filter(c => c.status === "finished");
    const shown = filter === "finished" ? finished : data.list;
    const wins = finished.filter(c => outcomeOf(c, uid) === "win").length;
    const losses = finished.filter(c => outcomeOf(c, uid) === "loss").length;
    const ties = finished.length - wins - losses;
    const net = finished.reduce((s, c) => s + netOf(c, uid), 0);

    return (
        <div className="page">
            <Link to={isSelf ? "/challenges" : `/u/${uid}`} className="back-link"><ArrowLeft size={16} /> Back</Link>
            <h1 className="page-title">{name} duel history</h1>

            <div className="history-summary">
                <div className="card"><b className="win-text">{wins}</b><span className="muted small">Wins</span></div>
                <div className="card"><b className="loss-text">{losses}</b><span className="muted small">Losses</span></div>
                <div className="card"><b>{ties}</b><span className="muted small">Ties</span></div>
                <div className="card">
                    <b className={net > 0 ? "win-text" : net < 0 ? "loss-text" : ""}>{net > 0 ? "+" : net < 0 ? "−" : ""}<Points value={Math.abs(net)} /></b>
                    <span className="muted small">Net from bets</span>
                </div>
            </div>

            <div className="segmented">
                <button className={filter === "finished" ? "active" : ""} onClick={() => setFilter("finished")}>Played ({finished.length})</button>
                <button className={filter === "all" ? "active" : ""} onClick={() => setFilter("all")}>Everything ({data.list.length})</button>
            </div>

            {shown.length === 0 ? (
                <p className="empty">No duels here yet.</p>
            ) : (
                <ul className="history-list">
                    {shown.map(c => {
                        const iAmFrom = c.from === uid;
                        const oppId = iAmFrom ? c.to : c.from;
                        const oppName = iAmFrom ? c.toName : c.fromName;
                        const o = outcomeOf(c, uid);
                        const net = netOf(c, uid);
                        const when = c.startAt ?? c.createdAt;
                        return (
                            <li key={c.id} className={`card history-item outcome-${o}`}>
                                <div className="history-top">
                                    <span className={`history-badge ${o}`}>
                                        {o === "win" ? "Won" : o === "loss" ? "Lost" : o === "tie" ? "Tie" : OFF_LABEL[c.status] ?? c.status}
                                    </span>
                                    <span className="history-vs">vs <Link to={`/u/${oppId}`}>{oppName}</Link></span>
                                    {c.bet > 0 && o !== "off" && (
                                        <b className={net > 0 ? "win-text" : net < 0 ? "loss-text" : "muted"}>
                                            {net > 0 ? "+" : net < 0 ? "−" : "±"}<Points value={Math.abs(net) || c.bet} />
                                        </b>
                                    )}
                                </div>
                                {c.status === "finished" && (
                                    <div className="history-score">
                                        <div><span className="muted small">{isSelf ? "You" : data.user?.displayName ?? "Player"}</span><b><Points value={c.scores[uid] ?? 0} /></b></div>
                                        <span className="vs">–</span>
                                        <div><span className="muted small">{oppName}</span><b><Points value={c.scores[oppId] ?? 0} /></b></div>
                                    </div>
                                )}
                                <div className="history-meta muted small">
                                    <span><Calendar size={13} /> {when ? when.toDate().toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" }) : "—"}</span>
                                    <span><Timer size={13} /> {c.durationMinutes} min</span>
                                    <span><Coins size={13} /> {c.bet ? `${c.bet.toLocaleString()} pt bet` : "Friendly"}</span>
                                    <span><Swords size={13} /> {iAmFrom ? "Sent" : "Received"}</span>
                                </div>
                            </li>
                        );
                    })}
                </ul>
            )}
        </div>
    );
}
