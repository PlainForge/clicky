import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { ChevronLeft, ChevronRight, Gift, Pencil, Plus, ShieldCheck, Trash2, Trophy } from "lucide-react";
import { useMain } from "../contexts/MainContext";
import {
    friendlyError, leaderboardService, REWARD_BOARDS, REWARD_POINTS, REWARD_TOP, rewardPeriod, rewardsService,
} from "../lib/firebaseService";
import { boardInfo, formatBoardValue } from "../lib/boards";
import type { RewardBoard, RewardsDoc, RewardTier } from "../lib/types";
import Loading from "../components/Loading";
import Points from "../components/Points";
import { useConfirm } from "../lib/useConfirm";

const rankLabel = (t: RewardTier) => (t.fromRank === t.toRank ? `#${t.fromRank}` : `#${t.fromRank} – #${t.toRank}`);

export default function Rewards() {
    const { isAdmin, userData } = useMain();
    const [params, setParams] = useSearchParams();
    const thisYear = new Date().getUTCFullYear();
    const year = Number(params.get("year")) || thisYear;
    const board = (REWARD_BOARDS as string[]).includes(params.get("board") ?? "") ? params.get("board") as RewardBoard : "points";
    const info = boardInfo(board);
    const uid = userData?.uid;

    const [data, setData] = useState<{ year: number; doc: RewardsDoc } | null>(null);
    const [mine, setMine] = useState<{ tag: string; rank: number | null; score: number } | null>(null);
    const [editing, setEditing] = useState<RewardTier[] | null>(null);
    const [busy, setBusy] = useState(false);
    const [msg, setMsg] = useState<{ text: string; error: boolean } | null>(null);
    const [reload, setReload] = useState(0);
    const [confirmDialog, ask] = useConfirm();

    useEffect(() => {
        let alive = true;
        rewardsService.get(year)
            .then(d => { if (alive) setData({ year, doc: d }); })
            .catch(() => { if (alive) setData({ year, doc: { boards: { points: [], streak: [], wins: [], accuracy: [], prestige: [] }, granted: {} } }); });
        return () => { alive = false; };
    }, [year, reload]);

    // Where the player stands right now on this board
    const tag = `${board}:${year}`;
    useEffect(() => {
        if (!uid) return;
        let alive = true;
        leaderboardService.rankOf(rewardPeriod(year, board), uid, false, board)
            .then(r => { if (alive) setMine({ tag, rank: r?.rank ?? null, score: r?.score ?? 0 }); })
            .catch(() => { if (alive) setMine({ tag, rank: null, score: 0 }); });
        return () => { alive = false; };
    }, [uid, year, board, tag]);

    const go = (next: { year?: number; board?: RewardBoard }) => {
        setEditing(null);
        setMsg(null);
        setParams({ year: String(next.year ?? year), board: next.board ?? board });
    };
    const loaded = data?.year === year ? data.doc : null;
    const tiers = loaded?.boards[board] ?? [];
    const granted = loaded?.granted[board] ?? null;
    const myRank = mine?.tag === tag ? mine : null;
    const ended = year < thisYear;

    const save = async () => {
        if (!editing) return;
        const clean = editing
            .filter(t => t.title.trim())
            .map(t => ({ ...t, title: t.title.trim(), description: t.description.trim(), toRank: Math.max(t.fromRank, t.toRank) }))
            .sort((a, b) => a.fromRank - b.fromRank);
        setBusy(true);
        setMsg(null);
        try {
            await rewardsService.save(year, board, clean);
            setEditing(null);
            setReload(r => r + 1);
        } catch (err) {
            setMsg({ text: friendlyError(err), error: true });
        } finally {
            setBusy(false);
        }
    };

    const payOut = async () => {
        const ok = await ask({
            title: `Pay out ${year} ${info.label.toLowerCase()} rewards?`,
            message: (
                <>
                    <p>The top {REWARD_TOP} players on the {year} {info.label.toLowerCase()} leaderboard right now get <b>{REWARD_POINTS.toLocaleString()} points</b> each, plus any prize below.</p>
                    {!ended && <p>The year isn't over yet. Rewards are normally paid out automatically after Dec 31.</p>}
                    {granted && <p><b>This was already paid out on {granted.toDate().toLocaleDateString()}.</b> Paying again gives players the points twice.</p>}
                </>
            ),
            confirmLabel: "Pay out",
            danger: !!granted || !ended,
        });
        if (!ok) return;
        setBusy(true);
        setMsg(null);
        try {
            const n = await rewardsService.grant(year, board, tiers, true);
            setMsg({ text: `Paid ${n} player${n === 1 ? "" : "s"}.`, error: false });
            setReload(r => r + 1);
        } catch (err) {
            setMsg({ text: friendlyError(err), error: true });
        } finally {
            setBusy(false);
        }
    };

    const update = (i: number, patch: Partial<RewardTier>) =>
        setEditing(list => list && list.map((t, j) => (j === i ? { ...t, ...patch } : t)));

    // What each rank wins: custom prizes, then the automatic points for the top 50
    const prizeRows = [
        ...tiers.map(t => ({ key: `t${t.fromRank}`, rank: rankLabel(t), title: t.title, description: t.description, points: t.fromRank <= REWARD_TOP })),
        { key: "auto", rank: `#1 – #${REWARD_TOP}`, title: `${REWARD_POINTS.toLocaleString()} points`, description: "Everyone in the top 50 gets this, on top of any prize above.", points: true },
    ];

    const status = granted
        ? `Paid out on ${granted.toDate().toLocaleDateString()}`
        : ended ? "Paying out soon" : `Paid out automatically after Dec 31, ${year} (UTC)`;

    return (
        <div className="page">
            <div className="board-head">
                <h1 className="page-title">Rewards</h1>
                <div className="period-nav compact">
                    <button className="icon-btn" onClick={() => go({ year: year - 1 })} aria-label="Previous year"><ChevronLeft /></button>
                    <span>{year}</span>
                    <button className="icon-btn" onClick={() => go({ year: year + 1 })} disabled={year >= thisYear} aria-label="Next year"><ChevronRight /></button>
                </div>
            </div>

            <div className="chip-row" role="tablist" aria-label="Leaderboard">
                {REWARD_BOARDS.map(b => (
                    <button key={b} role="tab" aria-selected={board === b} className={`chip-tab ${board === b ? "active" : ""}`} onClick={() => go({ board: b })}>
                        {boardInfo(b).label}
                    </button>
                ))}
            </div>

            <section className="card reward-hero">
                <Trophy size={28} />
                <h2>Top {REWARD_TOP} on {info.label} win <span className="nowrap">{REWARD_POINTS.toLocaleString()} points</span></h2>
                <p className="muted">
                    {board === "points" || board === "streak" ? `Ranked by the ${year} ${info.label.toLowerCase()} leaderboard.` : "Ranked by the all-time leaderboard when the year ends."}
                    {" "}{status}.
                </p>
                <div className="reward-hero-foot">
                    {isAdmin ? (
                        <span className="muted small">Admins can't win rewards.</span>
                    ) : myRank ? (
                        <span className={`reward-you ${myRank.rank && myRank.rank <= REWARD_TOP ? "in" : ""}`}>
                            {myRank.rank
                                ? <>You're <b>#{myRank.rank}</b> ({board === "points" ? <Points value={myRank.score} suffix=" pts" /> : formatBoardValue(board, myRank.score)}){myRank.rank <= REWARD_TOP ? " · in the money!" : ` · ${myRank.rank - REWARD_TOP} spots to go`}</>
                                : "You're not on this board yet."}
                        </span>
                    ) : <span className="muted small">Checking your rank…</span>}
                    <Link className="btn small" to={`/leaderboard?k=${board}${board === "points" || board === "streak" ? `&p=year&o=${year - thisYear}` : ""}`}>
                        View leaderboard
                    </Link>
                </div>
            </section>

            {!loaded ? <Loading inline /> : editing ? (
                <div className="card admin-panel">
                    <div className="admin-head">
                        <ShieldCheck size={20} />
                        <div>
                            <h2>Edit {year} {info.label.toLowerCase()} prizes</h2>
                            <p className="muted small">Extra prizes on top of the automatic {REWARD_POINTS.toLocaleString()} points. Tiers without a name are skipped.</p>
                        </div>
                    </div>

                    <div className="tier-edit-list">
                        {editing.map((t, i) => (
                            <div key={i} className="tier-edit">
                                <div className="tier-edit-head">
                                    <span className="tier-edit-title">
                                        Tier {i + 1}
                                        <span className="muted"> · {rankLabel({ ...t, toRank: Math.max(t.fromRank, t.toRank) })}</span>
                                    </span>
                                    <button className="icon-btn danger" onClick={() => setEditing(l => l && l.filter((_, j) => j !== i))} aria-label="Remove tier" title="Remove tier">
                                        <Trash2 size={16} />
                                    </button>
                                </div>
                                <div className="tier-edit-grid">
                                    <label className="field"><span>From rank</span>
                                        <input type="number" min={1} value={t.fromRank} onChange={e => update(i, { fromRank: Math.max(1, Number(e.target.value) || 1) })} />
                                    </label>
                                    <label className="field"><span>To rank</span>
                                        <input type="number" min={1} value={t.toRank} onChange={e => update(i, { toRank: Math.max(1, Number(e.target.value) || 1) })} />
                                    </label>
                                    <label className="field tier-edit-reward"><span>Prize</span>
                                        <input value={t.title} placeholder="e.g. $50 gift card" onChange={e => update(i, { title: e.target.value })} maxLength={80} />
                                    </label>
                                    <label className="field tier-edit-desc"><span>Details <small className="muted">(optional)</small></span>
                                        <input value={t.description} placeholder="Anything players should know" onChange={e => update(i, { description: e.target.value })} maxLength={200} />
                                    </label>
                                </div>
                            </div>
                        ))}
                        <button className="add-tier" onClick={() => {
                            const next = (editing.at(-1)?.toRank ?? 0) + 1;
                            setEditing([...editing, { fromRank: next, toRank: next, title: "", description: "" }]);
                        }}><Plus size={16} /> Add tier</button>
                    </div>

                    {msg && <p className={msg.error ? "error" : "info"}>{msg.text}</p>}
                    <div className="admin-footer">
                        <button className="btn ghost" onClick={() => setEditing(null)}>Cancel</button>
                        <button className="btn primary" disabled={busy} onClick={save}>{busy ? "Saving…" : "Save prizes"}</button>
                    </div>
                </div>
            ) : (
                <>
                    <h2 className="section-title">What you can win</h2>
                    <ul className="tiers">
                        {prizeRows.map((t, i) => (
                            <li key={t.key} className={`card tier tier-${t.key === "auto" ? 4 : Math.min(i + 1, 4)}`}>
                                <span className="tier-rank">{t.rank}</span>
                                <div>
                                    <b>{t.title}</b>
                                    {t.description && <p className="muted small">{t.description}</p>}
                                </div>
                                {t.key !== "auto" && t.points && <span className="chip">+{REWARD_POINTS.toLocaleString()} pts</span>}
                            </li>
                        ))}
                    </ul>

                    {isAdmin && (
                        <div className="card admin-panel">
                            <div className="admin-head">
                                <ShieldCheck size={20} />
                                <div>
                                    <h2>Admin tools</h2>
                                    <p className="muted small">
                                        Only admins see this. Each board pays out automatically the first time an admin opens the app after the year ends.
                                    </p>
                                </div>
                            </div>
                            <div className="admin-footer">
                                <button className="btn" onClick={() => { setMsg(null); setEditing(tiers.length ? tiers : [{ fromRank: 1, toRank: 1, title: "", description: "" }]); }}>
                                    <Pencil size={16} /> Edit prizes
                                </button>
                                <button className="btn primary" disabled={busy} onClick={payOut}>
                                    <Gift size={16} /> {busy ? "Paying…" : "Pay out now"}
                                </button>
                            </div>
                            {msg && <p className={msg.error ? "error" : "info"}>{msg.text}</p>}
                        </div>
                    )}
                </>
            )}
            {confirmDialog}
        </div>
    );
}
