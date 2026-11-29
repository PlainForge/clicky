import { useEffect, useRef, useState } from "react";
import { Link, useParams } from "react-router";
import { Camera, Check, Copy, Lock, Pencil, RotateCcw, ShieldCheck, Star, Swords, Trophy } from "lucide-react";
import { useMain } from "../contexts/MainContext";
import { adminService, friendlyError, leaderboardService, MAX_ABOUT, MAX_NAME, userService, type StatFields } from "../lib/firebaseService";
import { PERIOD_TYPES, periodKey } from "../lib/periods";
import { BORDERS, isBorderUnlocked } from "../lib/borders";
import type { UserDoc } from "../lib/types";
import Avatar from "../components/Avatar";
import Loading from "../components/Loading";
import Points from "../components/Points";
import ChallengeModal from "../components/ChallengeModal";
import ProfileBanner from "../components/ProfileBanner";
import { useConfirm } from "../lib/useConfirm";
import type { ConfirmOptions } from "../components/ConfirmDialog";

type Ranks = Record<string, { rank: number; score: number } | null>;

export default function Profile() {
    const { uid = "" } = useParams();
    const { userData, isAdmin } = useMain();
    const isSelf = userData?.uid === uid;

    const [other, setOther] = useState<{ uid: string; data: UserDoc | null } | null>(null);
    const [ranks, setRanks] = useState<{ uid: string; ranks: Ranks } | null>(null);
    const [targetAdmin, setTargetAdmin] = useState(false);
    const [editing, setEditing] = useState(false);
    const [challenging, setChallenging] = useState(false);
    const [copied, setCopied] = useState(false);
    const [reload, setReload] = useState(0);

    // Own profile comes live from context; others are fetched.
    useEffect(() => {
        if (isSelf) return;
        let alive = true;
        userService.get(uid).then(d => { if (alive) setOther({ uid, data: d }); });
        return () => { alive = false; };
    }, [uid, isSelf, reload]);

    useEffect(() => {
        let alive = true;
        (async () => {
            const admin = await userService.isAdmin(uid);
            if (!alive) return;
            setTargetAdmin(admin);
            const list = await Promise.all(PERIOD_TYPES.map(p => leaderboardService.rankOf(periodKey(p.type), uid, admin).catch(() => null)));
            if (!alive) return;
            const r: Ranks = {};
            PERIOD_TYPES.forEach((p, i) => { r[p.type] = list[i]; });
            setRanks({ uid, ranks: r });
        })();
        return () => { alive = false; };
    }, [uid, reload]);

    const profile: UserDoc | null | undefined = isSelf ? userData : (other?.uid === uid ? other.data : undefined);

    if (profile === undefined) return <Loading inline />;
    if (profile === null) return <div className="page"><p className="empty">That player doesn't exist.</p></div>;

    const accuracy = profile.totalClicks ? Math.round((profile.hitClicks / profile.totalClicks) * 100) : 0;
    const canEdit = isSelf || isAdmin;
    const currentRanks = ranks?.uid === uid ? ranks.ranks : null;

    const copyId = async () => {
        await navigator.clipboard.writeText(profile.uid);
        setCopied(true);
        setTimeout(() => setCopied(false), 1500);
    };

    return (
        <div className="page profile">
            <div className="card profile-card">
                <ProfileBanner id={profile.equipped.banner} uploadUrl={profile.custom.bannerUrl} />
                <Avatar url={profile.avatarUrl} icon={profile.avatarIcon} name={profile.displayName} border={profile.border} size={112} />
                <h1 className="profile-name">{profile.displayName}</h1>
                {profile.prestige > 0 && (
                    <span className="prestige-badge" title="Times this player reached 1B points">
                        <Star size={15} fill="currentColor" /> Prestige {profile.prestige}
                    </span>
                )}
                {targetAdmin && (
                    <span className="admin-badge" title="This player is an admin">
                        <ShieldCheck size={16} /> Administrator
                    </span>
                )}
                <button className="uid" onClick={copyId} title="Copy user ID">
                    ID: {profile.uid} {copied ? <Check size={14} /> : <Copy size={14} />}
                </button>
                {profile.about
                    ? <p className="about">{profile.about}</p>
                    : <p className="about muted">{isSelf ? "Add something about yourself." : "No bio yet."}</p>}
                <div className="profile-actions">
                    {canEdit && (
                        <button className="btn" onClick={() => setEditing(true)}><Pencil size={16} /> Edit profile</button>
                    )}
                    {!isSelf && userData && (
                        <button className="btn primary" onClick={() => setChallenging(true)}><Swords size={16} /> Challenge</button>
                    )}
                </div>
            </div>

            <div className="stats-grid">
                <Stat label="Prestige" text={String(profile.prestige)} />
                <Stat label="Points" value={profile.points} />
                <Stat label="Lifetime score" value={profile.score} />
                <Stat label="Accuracy" text={`${accuracy}%`} />
                <Stat label="Dots hit" value={profile.hitClicks} />
            </div>

            {isAdmin && <AdminStats profile={profile} targetIsAdmin={targetAdmin} onChanged={() => setReload(r => r + 1)} />}

            <section className="card">
                <h2><Trophy size={18} /> {targetAdmin ? "Admin leaderboard placement" : "Leaderboard placement"}</h2>
                <div className="ranks">
                    {PERIOD_TYPES.map(p => {
                        const r = currentRanks?.[p.type];
                        return (
                            <div key={p.type} className="rank-box">
                                <span className="muted small">{p.type === "all" ? "All time" : `This ${p.type}`}</span>
                                <span className="rank-value">{currentRanks ? (r ? `#${r.rank}` : "—") : "…"}</span>
                                <span className="muted small">{r ? `${r.score.toLocaleString()} pts` : ""}</span>
                            </div>
                        );
                    })}
                </div>
            </section>

            <section className="card">
                <h2>🏆 Winnings</h2>
                <div className="duel-record">
                    <span><b>{profile.challengeWins}</b> challenges won</span>
                    <span><b>{profile.challengeLosses}</b> lost</span>
                </div>
                {profile.winnings.length === 0 ? (
                    <p className="muted">No yearly rewards yet.</p>
                ) : (
                    <ul className="winnings">
                        {[...profile.winnings].sort((a, b) => b.year - a.year || a.rank - b.rank).map((w, i) => (
                            <li key={i}>
                                <span className="win-rank">#{w.rank}</span>
                                <span>{w.title}</span>
                                <span className="muted">{w.year}</span>
                            </li>
                        ))}
                    </ul>
                )}
            </section>

            {editing && (
                <EditProfile
                    profile={profile}
                    isSelf={isSelf}
                    isAdmin={isAdmin}
                    onClose={() => setEditing(false)}
                    onSaved={d => { if (!isSelf) setOther({ uid, data: d }); }}
                />
            )}
            {challenging && <ChallengeModal opponent={profile} onClose={() => setChallenging(false)} />}
        </div>
    );
}

function AdminStats({ profile, targetIsAdmin, onChanged }: { profile: UserDoc; targetIsAdmin: boolean; onChanged: () => void }) {
    const initial: StatFields = {
        points: profile.points,
        score: profile.score,
        hitClicks: profile.hitClicks,
        totalClicks: profile.totalClicks,
        prestige: profile.prestige,
    };
    const [form, setForm] = useState<StatFields>(initial);
    const [editingFor, setEditingFor] = useState<string | null>(null);
    const [busy, setBusy] = useState(false);
    const [msg, setMsg] = useState<{ text: string; error: boolean } | null>(null);
    const [confirmDialog, ask] = useConfirm();

    // Show the live values until the admin starts editing this profile
    const editing = editingFor === profile.uid;
    const values = editing ? form : initial;
    const accuracy = values.totalClicks ? Math.round((values.hitClicks / values.totalClicks) * 100) : 0;

    const change = (key: keyof StatFields, v: string) => {
        setForm({ ...values, [key]: Math.max(0, Math.floor(Number(v) || 0)) });
        setEditingFor(profile.uid);
    };

    const run = async (label: string, fn: () => Promise<unknown>, warning?: ConfirmOptions) => {
        if (warning && !(await ask(warning))) return;
        setBusy(true);
        setMsg(null);
        try {
            await fn();
            setEditingFor(null);
            setMsg({ text: label, error: false });
            onChanged();
        } catch (err) {
            setMsg({ text: friendlyError(err), error: true });
        } finally {
            setBusy(false);
        }
    };

    const name = profile.displayName;
    const fields: { key: keyof StatFields; label: string }[] = [
        { key: "points", label: "Points" },
        { key: "score", label: "Lifetime score" },
        { key: "hitClicks", label: "Dots hit" },
        { key: "totalClicks", label: "Total clicks" },
        { key: "prestige", label: "Prestige" },
    ];

    return (
        <section className="card admin-panel">
            <h2><ShieldCheck size={18} /> Admin tools</h2>
            <div className="admin-stats">
                {fields.map(f => (
                    <label key={f.key} className="field">
                        <span>{f.label}</span>
                        <input type="number" min={0} step={1} value={values[f.key]} onChange={e => change(f.key, e.target.value)} />
                    </label>
                ))}
            </div>
            <p className="muted small">
                Accuracy: <b>{accuracy}%</b> (dots hit ÷ total clicks). Changing the lifetime score also updates the all-time leaderboard.
            </p>
            {editing && (
                <div className="modal-buttons">
                    <button className="btn ghost" disabled={busy} onClick={() => setEditingFor(null)}>Discard</button>
                    <button className="btn primary" disabled={busy} onClick={() => run("Stats saved.", () => adminService.setStats(profile, form, targetIsAdmin))}>
                        Save stats
                    </button>
                </div>
            )}
            <div className="admin-resets">
                <button className="btn small" disabled={busy} onClick={() => run("Points reset.",
                    () => adminService.setStats(profile, { ...initial, points: 0 }, targetIsAdmin),
                    { title: "Reset points?", message: <>This sets <b>{name}</b>'s points to <b>0</b>.</>, confirmLabel: "Reset points" })}>
                    <RotateCcw size={14} /> Reset points
                </button>
                <button className="btn small" disabled={busy} onClick={() => run("Accuracy reset.",
                    () => adminService.setStats(profile, { ...initial, hitClicks: 0, totalClicks: 0 }, targetIsAdmin),
                    { title: "Reset accuracy?", message: <>This sets <b>{name}</b>'s dots hit and total clicks to <b>0</b>.</>, confirmLabel: "Reset accuracy" })}>
                    <RotateCcw size={14} /> Reset accuracy
                </button>
                <button className="btn small" disabled={busy} onClick={() => run("Removed from current leaderboards.",
                    () => adminService.clearLeaderboards(profile.uid, targetIsAdmin),
                    { title: "Clear leaderboards?", message: <>This removes <b>{name}</b> from the all-time, this year, this month and today leaderboards.</>, confirmLabel: "Clear leaderboards" })}>
                    <RotateCcw size={14} /> Clear leaderboards
                </button>
                <button className="btn small danger" disabled={busy} onClick={() => run("Everything reset.",
                    async () => {
                        await adminService.setStats(profile, { points: 0, score: 0, hitClicks: 0, totalClicks: 0, prestige: 0 }, targetIsAdmin);
                        await adminService.clearLeaderboards(profile.uid, targetIsAdmin);
                    },
                    {
                        title: "Reset everything?",
                        message: <>This resets <b>all</b> of <b>{name}</b>'s points, prestige, lifetime score, accuracy and leaderboard entries. <b>This can't be undone.</b></>,
                        confirmLabel: "Reset everything",
                    })}>
                    <RotateCcw size={14} /> Reset everything
                </button>
            </div>
            {msg && <p className={msg.error ? "error" : "info"}>{msg.text}</p>}
            {confirmDialog}
        </section>
    );
}

function Stat({ label, value, text }: { label: string; value?: number; text?: string }) {
    const big = value !== undefined && value >= 100_000;
    return (
        <div className="card stat">
            <span className="stat-value">{value !== undefined ? <Points value={value} interactive={false} /> : text}</span>
            <span className="muted small">{label}</span>
            {/* always show the exact number under a shortened one */}
            {big && <span className="stat-exact">{value.toLocaleString()}</span>}
        </div>
    );
}

function EditProfile({ profile, isSelf, isAdmin, onClose, onSaved }: {
    profile: UserDoc;
    isSelf: boolean;
    isAdmin: boolean;
    onClose: () => void;
    onSaved: (d: UserDoc) => void;
}) {
    const [name, setName] = useState(profile.displayName);
    const [about, setAbout] = useState(profile.about);
    const [border, setBorder] = useState(profile.border);
    const [avatarUrl, setAvatarUrl] = useState(profile.avatarUrl);
    const [busy, setBusy] = useState(false);
    const [uploading, setUploading] = useState(false);
    const [error, setError] = useState("");
    const fileRef = useRef<HTMLInputElement>(null);

    const onFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;
        if (!file.type.startsWith("image/")) { setError("Please choose an image."); return; }
        setError("");
        setUploading(true);
        try {
            setAvatarUrl(await userService.uploadAvatar(profile.uid, file));
        } catch (err) {
            setError(friendlyError(err));
        } finally {
            setUploading(false);
        }
    };

    const save = async (e: React.FormEvent) => {
        e.preventDefault();
        setBusy(true);
        setError("");
        try {
            await userService.updateProfileFields(profile.uid, { displayName: name, about, border, avatarUrl });
            onSaved({ ...profile, displayName: name.trim(), about, border, avatarUrl });
            onClose();
        } catch (err) {
            setError(friendlyError(err));
        } finally {
            setBusy(false);
        }
    };

    return (
        <div className="modal-backdrop" onClick={onClose}>
            <form className="modal card wide" onClick={e => e.stopPropagation()} onSubmit={save}>
                <h2>Edit profile</h2>
                <div className="edit-avatar">
                    <Avatar url={avatarUrl} icon={profile.avatarIcon} name={name} border={border} size={96} />
                    <div className="edit-avatar-actions">
                        {isSelf && (
                            <>
                                <button type="button" className="btn" onClick={() => fileRef.current?.click()} disabled={uploading}>
                                    <Camera size={16} /> {uploading ? "Uploading…" : "Upload picture"}
                                </button>
                                <input ref={fileRef} type="file" accept="image/*" hidden onChange={onFile} />
                            </>
                        )}
                        {avatarUrl && <button type="button" className="btn ghost" onClick={() => setAvatarUrl("")}>Remove picture</button>}
                    </div>
                </div>

                <label className="field">
                    <span>Display name</span>
                    <input value={name} onChange={e => setName(e.target.value)} maxLength={MAX_NAME} required />
                </label>

                <label className="field">
                    <span>About me <small className="muted">({about.length}/{MAX_ABOUT})</small></span>
                    <textarea value={about} onChange={e => setAbout(e.target.value)} maxLength={MAX_ABOUT} rows={3} />
                </label>

                <div className="field">
                    <span>Picture border {isSelf && <Link to="/shop" className="small link-inline" onClick={onClose}>Get more in the shop →</Link>}</span>
                    <div className="border-grid">
                        {BORDERS.map(b => {
                            const unlocked = isBorderUnlocked(b, profile.score, isAdmin, profile.ownedBorders);
                            const lockText = b.price !== undefined ? `Buy in the shop for ${b.price.toLocaleString()} points` : `Unlocks at ${b.unlockAt.toLocaleString()} lifetime score`;
                            return (
                                <button
                                    type="button"
                                    key={b.id}
                                    className={`border-option ${border === b.id ? "selected" : ""}`}
                                    disabled={!unlocked}
                                    onClick={() => setBorder(b.id)}
                                    title={unlocked ? b.name : lockText}
                                >
                                    <Avatar url={avatarUrl} icon={profile.avatarIcon} name={name} border={b.id} size={44} />
                                    <span className="small">{b.name}</span>
                                    {!unlocked && <span className="lock"><Lock size={12} /> {b.price !== undefined ? "Shop" : b.unlockAt.toLocaleString()}</span>}
                                </button>
                            );
                        })}
                    </div>
                </div>

                {error && <p className="error">{error}</p>}
                <div className="modal-buttons">
                    <button type="button" className="btn ghost" onClick={onClose}>Cancel</button>
                    <button className="btn primary" disabled={busy || uploading}>{busy ? "Saving…" : "Save"}</button>
                </div>
            </form>
        </div>
    );
}
