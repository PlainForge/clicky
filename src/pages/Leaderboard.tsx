import { useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import { ChevronLeft, ChevronRight, Gift } from "lucide-react";
import { useMain } from "../contexts/MainContext";
import { leaderboardService } from "../lib/firebaseService";
import { PERIOD_TYPES, periodKey, periodLabel, shiftDate, type PeriodType } from "../lib/periods";
import type { LeaderboardEntry } from "../lib/types";
import Avatar from "../components/Avatar";
import Points from "../components/Points";

export default function Leaderboard() {
    const { userData } = useMain();
    const navigate = useNavigate();
    const [params, setParams] = useSearchParams();
    const type = (params.get("p") as PeriodType) || "all";
    const adminBoard = params.get("b") === "admins";
    const offset = Number(params.get("o") || 0);
    const date = shiftDate(type, offset);
    const key = periodKey(type, date);
    const uid = userData?.uid;

    const [rows, setRows] = useState<{ key: string; list: LeaderboardEntry[] } | null>(null);
    const [mine, setMine] = useState<{ key: string; rank: number; score: number } | null>(null);

    useEffect(() => {
        let alive = true;
        leaderboardService.top(key, 100, adminBoard)
            .then(list => { if (alive) setRows({ key: `${adminBoard}:${key}`, list }); })
            .catch(() => { if (alive) setRows({ key: `${adminBoard}:${key}`, list: [] }); });
        if (uid) {
            leaderboardService.rankOf(key, uid, adminBoard)
                .then(r => { if (alive) setMine(r ? { key: `${adminBoard}:${key}`, ...r } : null); })
                .catch(() => {});
        }
        return () => { alive = false; };
    }, [key, uid, adminBoard]);

    const setPeriod = (p: PeriodType, o = 0) => setParams({ p, o: String(o), ...(adminBoard ? { b: "admins" } : {}) });
    const setBoard = (admins: boolean) => setParams({ p: type, o: String(offset), ...(admins ? { b: "admins" } : {}) });
    const loading = !rows || rows.key !== `${adminBoard}:${key}`;
    const list = rows?.list ?? [];
    const myRow = mine && mine.key === `${adminBoard}:${key}` ? mine : null;
    const meInList = list.some(r => r.uid === userData?.uid);

    return (
        <div className="page">
            <div className="board-head">
                <h1 className="page-title">{adminBoard ? "Admin leaderboard" : "Leaderboard"}</h1>
                <div className="segmented board-switch">
                    <button className={!adminBoard ? "active" : ""} onClick={() => setBoard(false)}>Players</button>
                    <button className={adminBoard ? "active" : ""} onClick={() => setBoard(true)}>Admins</button>
                </div>
            </div>
            {adminBoard && <p className="muted small">Admins compete here, separately from players, and can't win yearly rewards.</p>}
            <div className="tabs">
                {PERIOD_TYPES.map(p => (
                    <button key={p.type} className={type === p.type ? "tab active" : "tab"} onClick={() => setPeriod(p.type)}>
                        {p.label}
                    </button>
                ))}
            </div>

            {type !== "all" && (
                <div className="period-nav">
                    <button className="icon-btn" onClick={() => setPeriod(type, offset - 1)} aria-label="Previous"><ChevronLeft /></button>
                    <span>{periodLabel(type, date)}{offset === 0 && <span className="muted"> · current</span>}</span>
                    <button className="icon-btn" disabled={offset >= 0} onClick={() => setPeriod(type, offset + 1)} aria-label="Next"><ChevronRight /></button>
                </div>
            )}

            {type === "year" && !adminBoard && (
                <Link to={`/rewards?year=${date.getUTCFullYear()}`} className="rewards-banner">
                    <Gift size={18} /> See the {date.getUTCFullYear()} rewards
                </Link>
            )}

            {loading ? (
                // placeholder rows while the period loads (no spinner)
                <ol className="board" aria-busy="true" aria-label="Loading leaderboard">
                    {Array.from({ length: 6 }, (_, i) => (
                        <li key={i} className="board-row skeleton-row">
                            <span className="skeleton skeleton-rank" />
                            <span className="skeleton skeleton-avatar" />
                            <span className="skeleton skeleton-name" style={{ width: `${55 - i * 5}%` }} />
                            <span className="skeleton skeleton-score" />
                        </li>
                    ))}
                </ol>
            ) : list.length === 0 ? (
                <p className="empty">No scores yet for this period. Be the first!</p>
            ) : (
                <ol className="board">
                    {list.map((r, i) => (
                        <li
                            key={r.uid}
                            className={`board-row ${r.uid === userData?.uid ? "me" : ""} ${i < 3 ? `top${i + 1}` : ""}`}
                            onClick={() => navigate(`/u/${r.uid}`)}
                        >
                            <span className="rank">{i < 3 ? ["🥇", "🥈", "🥉"][i] : i + 1}</span>
                            <Avatar url={r.avatarUrl} icon={r.avatarIcon} name={r.displayName} border={r.border} size={40} />
                            <span className="board-name">{r.displayName}</span>
                            <span className="board-score"><Points value={r.score} /></span>
                        </li>
                    ))}
                </ol>
            )}

            {!loading && userData && !meInList && (
                <div className="board-row me sticky-me" onClick={() => navigate(`/u/${userData.uid}`)}>
                    <span className="rank">{myRow ? `#${myRow.rank}` : "—"}</span>
                    <Avatar url={userData.avatarUrl} icon={userData.avatarIcon} name={userData.displayName} border={userData.border} size={40} />
                    <span className="board-name">You</span>
                    <span className="board-score"><Points value={myRow?.score ?? 0} /></span>
                </div>
            )}
            <p className="muted small center">Days, months and years reset at 00:00 UTC.</p>
        </div>
    );
}
