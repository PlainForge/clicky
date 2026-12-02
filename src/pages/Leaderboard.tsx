import { useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import { ChevronLeft, ChevronRight, Flame, Gift, Star, Swords, Target, Trophy } from "lucide-react";
import { useMain } from "../contexts/MainContext";
import { leaderboardService, type BoardKind } from "../lib/firebaseService";
import { PERIOD_TYPES, periodKey, periodLabel, shiftDate, type PeriodType } from "../lib/periods";
import { BOARDS, boardInfo, formatBoardValue } from "../lib/boards";
import { usePresence } from "../lib/presence";
import type { LeaderboardEntry } from "../lib/types";
import Avatar from "../components/Avatar";
import Points from "../components/Points";

const BOARD_ICONS: Record<BoardKind, React.ReactNode> = {
    points: <Trophy size={14} />,
    streak: <Flame size={14} />,
    wins: <Swords size={14} />,
    accuracy: <Target size={14} />,
    prestige: <Star size={14} />,
};

export default function Leaderboard() {
    const { userData, isAdmin } = useMain();
    const isOnline = usePresence();
    const navigate = useNavigate();
    const [params, setParams] = useSearchParams();
    const board = boardInfo(params.get("k") ?? "points");
    const kind = board.kind;
    // Wins / accuracy / prestige are all-time only
    const type: PeriodType = board.periods ? ((params.get("p") as PeriodType) || "all") : "all";
    // Only admins can see the admin leaderboard
    const adminBoard = isAdmin && params.get("b") === "admins";
    const offset = board.periods ? Number(params.get("o") || 0) : 0;
    const date = shiftDate(type, offset);
    const key = periodKey(type, date);
    const uid = userData?.uid;

    const [rows, setRows] = useState<{ key: string; list: LeaderboardEntry[] } | null>(null);
    const [mine, setMine] = useState<{ key: string; rank: number; score: number } | null>(null);

    useEffect(() => {
        let alive = true;
        const tag = `${kind}:${adminBoard}:${key}`;
        leaderboardService.top(key, 100, adminBoard, kind)
            .then(list => { if (alive) setRows({ key: tag, list }); })
            .catch(() => { if (alive) setRows({ key: tag, list: [] }); });
        if (uid) {
            leaderboardService.rankOf(key, uid, adminBoard, kind)
                .then(r => { if (alive) setMine(r ? { key: tag, ...r } : null); })
                .catch(() => {});
        }
        return () => { alive = false; };
    }, [key, uid, adminBoard, kind]);

    const tag = `${kind}:${adminBoard}:${key}`;
    const go = (next: { p?: PeriodType; o?: number; admins?: boolean; k?: BoardKind }) => {
        const p = next.p ?? type;
        const o = next.o ?? (next.p ? 0 : offset);
        const admins = next.admins ?? adminBoard;
        const k = next.k ?? kind;
        setParams({ p, o: String(o), ...(admins ? { b: "admins" } : {}), ...(k !== "points" ? { k } : {}) });
    };
    const setPeriod = (p: PeriodType, o = 0) => go({ p, o });
    const loading = !rows || rows.key !== tag;
    const list = rows?.list ?? [];
    const myRow = mine && mine.key === tag ? mine : null;
    const showValue = (v: number) => (kind === "points" ? <Points value={v} /> : <span className="streak-value">{formatBoardValue(kind, v)}</span>);
    const meInList = list.some(r => r.uid === userData?.uid);

    return (
        <div className="page">
            <div className="board-head">
                <h1 className="page-title">{adminBoard ? "Admin leaderboard" : "Leaderboard"}</h1>
                {isAdmin && (
                    <div className="segmented board-switch">
                        <button className={!adminBoard ? "active" : ""} onClick={() => go({ admins: false })}>Players</button>
                        <button className={adminBoard ? "active" : ""} onClick={() => go({ admins: true })}>Admins</button>
                    </div>
                )}
            </div>

            <div className="chip-row" role="tablist" aria-label="Leaderboard">
                {BOARDS.map(b => (
                    <button
                        key={b.kind}
                        role="tab"
                        aria-selected={kind === b.kind}
                        className={`chip-tab ${kind === b.kind ? "active" : ""}`}
                        onClick={() => go({ k: b.kind, ...(b.periods ? {} : { p: "all" as PeriodType }) })}
                    >
                        {BOARD_ICONS[b.kind]} {b.label}
                    </button>
                ))}
            </div>
            <p className="muted small">
                {board.description}
                {adminBoard && " Admins compete here, separately from players, and can't win rewards. Only admins can see this board."}
            </p>

            {board.periods && (
                <div className="tabs">
                    {PERIOD_TYPES.map(p => (
                        <button key={p.type} className={type === p.type ? "tab active" : "tab"} onClick={() => setPeriod(p.type)}>
                            {p.label}
                        </button>
                    ))}
                </div>
            )}

            {type !== "all" && (
                <div className="period-nav">
                    <button className="icon-btn" onClick={() => setPeriod(type, offset - 1)} aria-label="Previous"><ChevronLeft /></button>
                    <span>{periodLabel(type, date)}{offset === 0 && <span className="muted"> · current</span>}</span>
                    <button className="icon-btn" disabled={offset >= 0} onClick={() => setPeriod(type, offset + 1)} aria-label="Next"><ChevronRight /></button>
                </div>
            )}

            {!adminBoard && (type === "year" || !board.periods) && (
                <Link to={`/rewards?board=${kind}&year=${date.getUTCFullYear()}`} className="rewards-banner">
                    <Gift size={18} /> Top 50 win 1,000 points. See the {date.getUTCFullYear()} {board.label.toLowerCase()} rewards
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
                <p className="empty">Nobody here yet. Be the first!</p>
            ) : (
                <ol className="board">
                    {list.map((r, i) => (
                        <li
                            key={r.uid}
                            className={`board-row ${r.uid === userData?.uid ? "me" : ""} ${i < 3 ? `top${i + 1}` : ""}`}
                            onClick={() => navigate(`/u/${r.uid}`)}
                        >
                            <span className="rank">{i < 3 ? ["🥇", "🥈", "🥉"][i] : i + 1}</span>
                            <Avatar url={r.avatarUrl} icon={r.avatarIcon} name={r.displayName} border={r.border} size={40} online={isOnline(r.uid)} />
                            <span className="board-name">{r.displayName}</span>
                            <span className="board-score">{showValue(r.score)}</span>
                        </li>
                    ))}
                </ol>
            )}

            {!loading && userData && !meInList && (
                <div className="board-row me sticky-me" onClick={() => navigate(`/u/${userData.uid}`)}>
                    <span className="rank">{myRow ? `#${myRow.rank}` : "—"}</span>
                    <Avatar url={userData.avatarUrl} icon={userData.avatarIcon} name={userData.displayName} border={userData.border} size={40} online />
                    <span className="board-name">You</span>
                    <span className="board-score">{showValue(myRow?.score ?? 0)}</span>
                </div>
            )}
            {board.periods && <p className="muted small center">Days, months and years reset at 00:00 UTC.</p>}
        </div>
    );
}
