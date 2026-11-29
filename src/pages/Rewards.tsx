import { useEffect, useState } from "react";
import { useSearchParams } from "react-router";
import { ChevronLeft, ChevronRight, Gift, Pencil, Plus, ShieldCheck, Trash2 } from "lucide-react";
import { useMain } from "../contexts/MainContext";
import { friendlyError, rewardsService } from "../lib/firebaseService";
import type { RewardsDoc, RewardTier } from "../lib/types";
import Loading from "../components/Loading";
import { useConfirm } from "../lib/useConfirm";

const rankLabel = (t: RewardTier) => (t.fromRank === t.toRank ? `#${t.fromRank}` : `#${t.fromRank} – #${t.toRank}`);

export default function Rewards() {
    const { isAdmin } = useMain();
    const [params, setParams] = useSearchParams();
    const thisYear = new Date().getUTCFullYear();
    const year = Number(params.get("year")) || thisYear;

    const [data, setData] = useState<{ year: number; doc: RewardsDoc } | null>(null);
    const [editing, setEditing] = useState<RewardTier[] | null>(null);
    const [busy, setBusy] = useState(false);
    const [msg, setMsg] = useState("");
    const [reload, setReload] = useState(0);
    const [confirmDialog, ask] = useConfirm();

    useEffect(() => {
        let alive = true;
        rewardsService.get(year)
            .then(d => { if (alive) setData({ year, doc: d }); })
            .catch(() => { if (alive) setData({ year, doc: { tiers: [], grantedAt: null } }); });
        return () => { alive = false; };
    }, [year, reload]);

    const setYear = (y: number) => { setEditing(null); setMsg(""); setParams({ year: String(y) }); };
    const loaded = data?.year === year ? data.doc : null;

    const save = async () => {
        if (!editing) return;
        const clean = editing
            .filter(t => t.title.trim())
            .map(t => ({ ...t, title: t.title.trim(), description: t.description.trim(), toRank: Math.max(t.fromRank, t.toRank) }))
            .sort((a, b) => a.fromRank - b.fromRank);
        setBusy(true);
        setMsg("");
        try {
            await rewardsService.save(year, clean);
            setEditing(null);
            setReload(r => r + 1);
        } catch (err) {
            setMsg(friendlyError(err));
        } finally {
            setBusy(false);
        }
    };

    const grant = async () => {
        if (!loaded) return;
        const ok = await ask({
            title: `Grant ${year} rewards?`,
            message: (
                <>
                    <p>This gives each reward to the players currently at those ranks on the {year} leaderboard.</p>
                    {loaded.grantedAt && (
                        <p><b>Rewards were already granted on {loaded.grantedAt.toDate().toLocaleDateString()}.</b> Granting again can give players duplicate rewards.</p>
                    )}
                </>
            ),
            confirmLabel: "Grant rewards",
            danger: !!loaded.grantedAt,
        });
        if (!ok) return;
        setBusy(true);
        setMsg("");
        try {
            const n = await rewardsService.grant(year, loaded.tiers);
            setMsg(`Granted rewards to ${n} player${n === 1 ? "" : "s"}.`);
            setReload(r => r + 1);
        } catch (err) {
            setMsg(friendlyError(err));
        } finally {
            setBusy(false);
        }
    };

    const update = (i: number, patch: Partial<RewardTier>) =>
        setEditing(list => list && list.map((t, j) => (j === i ? { ...t, ...patch } : t)));

    return (
        <div className="page">
            <h1 className="page-title">Yearly rewards</h1>
            <div className="period-nav">
                <button className="icon-btn" onClick={() => setYear(year - 1)} aria-label="Previous year"><ChevronLeft /></button>
                <span>{year}{year === thisYear && <span className="muted"> · current</span>}</span>
                <button className="icon-btn" onClick={() => setYear(year + 1)} disabled={year > thisYear} aria-label="Next year"><ChevronRight /></button>
            </div>
            <p className="muted center">Finish the year near the top of the yearly leaderboard to win.</p>

            {!loaded ? <Loading inline /> : editing ? (
                <div className="card admin-panel">
                    <div className="admin-head">
                        <ShieldCheck size={20} />
                        <div>
                            <h2>Edit {year} rewards</h2>
                            <p className="muted small">Set which ranks win what. Tiers without a reward name are skipped.</p>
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
                                    <button
                                        className="icon-btn danger"
                                        onClick={() => setEditing(l => l && l.filter((_, j) => j !== i))}
                                        aria-label="Remove tier"
                                        title="Remove tier"
                                    >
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
                                    <label className="field tier-edit-reward"><span>Reward</span>
                                        <input value={t.title} placeholder="e.g. $50 gift card" onChange={e => update(i, { title: e.target.value })} maxLength={80} />
                                    </label>
                                    <label className="field tier-edit-desc"><span>Description <small className="muted">(optional)</small></span>
                                        <input value={t.description} placeholder="Any details about the prize" onChange={e => update(i, { description: e.target.value })} maxLength={200} />
                                    </label>
                                </div>
                            </div>
                        ))}
                        <button className="add-tier" onClick={() => {
                            const next = (editing.at(-1)?.toRank ?? 0) + 1;
                            setEditing([...editing, { fromRank: next, toRank: next, title: "", description: "" }]);
                        }}><Plus size={16} /> Add tier</button>
                    </div>

                    {msg && <p className="error">{msg}</p>}
                    <div className="admin-footer">
                        <button className="btn ghost" onClick={() => setEditing(null)}>Cancel</button>
                        <button className="btn primary" disabled={busy} onClick={save}>{busy ? "Saving…" : "Save rewards"}</button>
                    </div>
                </div>
            ) : (
                <>
                    {loaded.tiers.length === 0 ? (
                        <p className="empty">No rewards announced for {year} yet.</p>
                    ) : (
                        <ul className="tiers">
                            {loaded.tiers.map((t, i) => (
                                <li key={i} className={`card tier tier-${Math.min(t.fromRank, 4)}`}>
                                    <span className="tier-rank">{rankLabel(t)}</span>
                                    <div>
                                        <b>{t.title}</b>
                                        {t.description && <p className="muted small">{t.description}</p>}
                                    </div>
                                </li>
                            ))}
                        </ul>
                    )}
                    {loaded.grantedAt && <p className="muted small center">Rewards granted on {loaded.grantedAt.toDate().toLocaleDateString()}.</p>}
                    {isAdmin && (
                        <div className="card admin-panel">
                            <div className="admin-head">
                                <ShieldCheck size={20} />
                                <div>
                                    <h2>Admin tools</h2>
                                    <p className="muted small">Only admins can see this.</p>
                                </div>
                            </div>
                            <div className="admin-status">
                                <div>
                                    <span className="muted small">Tiers</span>
                                    <b>{loaded.tiers.length}</b>
                                </div>
                                <div>
                                    <span className="muted small">Status</span>
                                    <b>{loaded.grantedAt ? `Granted ${loaded.grantedAt.toDate().toLocaleDateString()}` : "Not granted yet"}</b>
                                </div>
                            </div>
                            <div className="admin-footer">
                                <button className="btn" onClick={() => { setMsg(""); setEditing(loaded.tiers.length ? loaded.tiers : [{ fromRank: 1, toRank: 1, title: "", description: "" }]); }}>
                                    <Pencil size={16} /> Edit rewards
                                </button>
                                <button className="btn primary" disabled={busy || loaded.tiers.length === 0} onClick={grant}>
                                    <Gift size={16} /> {busy ? "Granting…" : "Grant to winners"}
                                </button>
                            </div>
                            <p className="muted small">
                                Granting gives each tier's reward to the players currently at those ranks on the {year} leaderboard.
                            </p>
                            {msg && <p className={msg.startsWith("Granted") ? "info" : "error"}>{msg}</p>}
                        </div>
                    )}
                </>
            )}
            {confirmDialog}
        </div>
    );
}
