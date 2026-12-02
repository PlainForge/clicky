import { useEffect, useRef, useState } from "react";
import { Link, useParams } from "react-router";
import { Camera, Check, Copy, Eye, EyeOff, Hand, History, Lock, Pencil, RotateCcw, ShieldCheck, Star, Swords, Trophy, UserCheck, UserPlus, Users } from "lucide-react";
import { useMain } from "../contexts/MainContext";
import {
    adminService, friendlyError, friendService, leaderboardService, MAX_ABOUT, MAX_FOLLOWING, MAX_NAME,
    pingBlockedUntil, pingService, userService, type StatFields,
} from "../lib/firebaseService";
import { useFriends } from "../lib/useFriends";
import { usePresence } from "../lib/presence";
import { boardLabel } from "../lib/boards";
import { formatDuration } from "../lib/format";
import { PERIOD_TYPES, periodKey } from "../lib/periods";
import { BORDERS, isBorderUnlocked } from "../lib/borders";
import type { Ping, UserDoc, Winning } from "../lib/types";
import Avatar from "../components/Avatar";
import Loading from "../components/Loading";
import Points from "../components/Points";
import ChallengeModal from "../components/ChallengeModal";
import ProfileBanner from "../components/ProfileBanner";
import { useConfirm } from "../lib/useConfirm";
import type { ConfirmOptions } from "../components/ConfirmDialog";
import Portal from "../components/Portal";

type Ranks = Record<string, { rank: number; score: number } | null>;

export default function Profile() {
    const { uid = "" } = useParams();
    const { userData, isAdmin } = useMain();
    const isSelf = userData?.uid === uid;
    const { friends, relation, friendship } = useFriends();
    const isOnline = usePresence();
    const rel = isSelf ? "none" : relation(uid);
    const [friendCount, setFriendCount] = useState<{ uid: string; n: number } | null>(null);
    const [friendBusy, setFriendBusy] = useState(false);
    const [actionMsg, setActionMsg] = useState("");
    const [confirmDialog, ask] = useConfirm();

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
            // only admins can see the admin leaderboards
            if (admin && !isAdmin) { setRanks({ uid, ranks: {} }); return; }
            const list = await Promise.all(PERIOD_TYPES.map(p => leaderboardService.rankOf(periodKey(p.type), uid, admin).catch(() => null)));
            if (!alive) return;
            const r: Ranks = {};
            PERIOD_TYPES.forEach((p, i) => { r[p.type] = list[i]; });
            setRanks({ uid, ranks: r });
        })();
        return () => { alive = false; };
    }, [uid, reload, isAdmin]);

    // Other players' friend count (your own comes live from your friend list)
    useEffect(() => {
        if (isSelf) return;
        let alive = true;
        friendService.count(uid).then(n => { if (alive) setFriendCount({ uid, n }); }).catch(() => {});
        return () => { alive = false; };
    }, [uid, isSelf, rel]);

    const profile: UserDoc | null | undefined = isSelf ? userData : (other?.uid === uid ? other.data : undefined);

    if (profile === undefined) return <Loading inline />;
    if (profile === null) return <div className="page"><p className="empty">That player doesn't exist.</p></div>;

    const accuracy = profile.totalClicks ? Math.round((profile.hitClicks / profile.totalClicks) * 100) : 0;
    const canEdit = isSelf || isAdmin;
    const currentRanks = ranks?.uid === uid ? ranks.ranks : null;

    const friendsShown = isSelf ? friends.length : (friendCount?.uid === uid ? friendCount.n : null);
    const online = isSelf || isOnline(uid);
    const following = !!userData?.following.includes(uid);
    const f = friendship(uid);

    const friendAct = async (fn: () => Promise<unknown>) => {
        setFriendBusy(true);
        setActionMsg("");
        try { await fn(); } catch (err) { setActionMsg(friendlyError(err)); } finally { setFriendBusy(false); }
    };
    const unfriend = async () => {
        if (!f || !userData) return;
        const ok = await ask({ title: `Remove ${profile.displayName}?`, message: <>You'll stop being friends with <b>{profile.displayName}</b>.</>, confirmLabel: "Remove friend" });
        if (!ok) return;
        await friendAct(async () => {
            await friendService.remove(f);
            if (following) await userService.setFollowing(userData.uid, userData.following.filter(x => x !== uid));
        });
    };
    const toggleFollow = () => {
        if (!userData) return;
        if (!following && userData.following.length >= MAX_FOLLOWING) {
            setActionMsg(`You can follow up to ${MAX_FOLLOWING} friends.`);
            return;
        }
        void friendAct(() => userService.setFollowing(
            userData.uid,
            following ? userData.following.filter(x => x !== uid) : [...userData.following, uid],
        ));
    };

    const copyId = async () => {
        await navigator.clipboard.writeText(profile.uid);
        setCopied(true);
        setTimeout(() => setCopied(false), 1500);
    };

    return (
        <div className="page profile">
            <div className="card profile-card">
                <ProfileBanner id={profile.equipped.banner} uploadUrl={profile.custom.bannerUrl} />
                <Avatar url={profile.avatarUrl} icon={profile.avatarIcon} name={profile.displayName} border={profile.border} size={112} online={online} />
                <h1 className="profile-name">{profile.displayName}</h1>
                <div className="profile-tags">
                    <span className={`online-pill ${online ? "" : "off"}`}>{online ? "● Online" : "○ Offline"}</span>
                    {friendsShown !== null && (
                        isSelf ? (
                            <Link to="/friends" className="friend-count clickable" title="See your friends">
                                <Users size={14} /> {friendsShown.toLocaleString()} {friendsShown === 1 ? "friend" : "friends"}
                            </Link>
                        ) : (
                            <span className="friend-count"><Users size={14} /> {friendsShown.toLocaleString()} {friendsShown === 1 ? "friend" : "friends"}</span>
                        )
                    )}
                    {rel === "friends" && <span className="friend-count"><UserCheck size={14} /> Your friend</span>}
                </div>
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
                    {!isSelf && userData && rel === "none" && (
                        <button className="btn" disabled={friendBusy} onClick={() => friendAct(() => friendService.request(userData, profile))}>
                            <UserPlus size={16} /> Add friend
                        </button>
                    )}
                    {!isSelf && rel === "sent" && f && (
                        <button className="btn" disabled={friendBusy} onClick={() => friendAct(() => friendService.remove(f))} title="Cancel request">
                            <Check size={16} /> Request sent
                        </button>
                    )}
                    {!isSelf && rel === "received" && f && (
                        <button className="btn primary" disabled={friendBusy} onClick={() => friendAct(() => friendService.respond(f, true))}>
                            <UserPlus size={16} /> Accept friend request
                        </button>
                    )}
                    {!isSelf && rel === "friends" && userData && (
                        <>
                            <PingButton me={userData} to={uid} onError={setActionMsg} />
                            <button className={`btn ${following ? "active-toggle" : ""}`} disabled={friendBusy} onClick={toggleFollow}
                                title={following ? "Stop showing their stats on your game page" : "Show their live stats on your game page"}>
                                {following ? <><EyeOff size={16} /> Unfollow stats</> : <><Eye size={16} /> Follow stats</>}
                            </button>
                            <button className="btn ghost" disabled={friendBusy} onClick={unfriend}><UserCheck size={16} /> Friends</button>
                        </>
                    )}
                    <Link className="btn ghost" to={`/history/${profile.uid}`}><History size={16} /> Duel history</Link>
                </div>
                {actionMsg && <p className="error small">{actionMsg}</p>}
            </div>

            <div className="stats-grid">
                <Stat label="Prestige" text={String(profile.prestige)} />
                <Stat label="Points" value={profile.points} />
                <Stat label="Lifetime score" value={profile.score} />
                <Stat label="Accuracy" text={`${accuracy}%`} />
                <Stat label="Best streak" text={`${profile.bestStreak.toLocaleString()}×`} />
                <Stat label="Dots hit" value={profile.hitClicks} />
                <Stat label="Duels won" text={profile.challengeWins.toLocaleString()} />
            </div>

            {isAdmin && <AdminStats profile={profile} targetIsAdmin={targetAdmin} onChanged={() => setReload(r => r + 1)} />}

            <section className="card">
                <h2><Trophy size={18} /> {targetAdmin ? "Admin leaderboard placement" : "Leaderboard placement"}</h2>
                {targetAdmin && !isAdmin ? (
                    <p className="muted small">Admins play on their own leaderboard, which only admins can see.</p>
                ) : <div className="ranks">
                    {PERIOD_TYPES.map(p => {
                        const r = currentRanks?.[p.type];
                        return (
                            <div key={p.type} className="rank-box">
                                <span className="muted small">{p.type === "all" ? "All time" : p.type === "day" ? "Today" : `This ${p.type}`}</span>
                                <span className="rank-value">{currentRanks ? (r ? `#${r.rank}` : "—") : "…"}</span>
                                <span className="muted small">{r ? `${r.score.toLocaleString()} pts` : ""}</span>
                            </div>
                        );
                    })}
                </div>}
            </section>

            <Winnings profile={profile} isSelf={isSelf} />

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
            {confirmDialog}
        </div>
    );
}

/** Ping a friend. Spamming it gives you a timeout (enforced in firestore.rules). */
function PingButton({ me, to, onError }: { me: UserDoc; to: string; onError: (m: string) => void }) {
    const [ping, setPing] = useState<Ping | null>(null);
    const [busy, setBusy] = useState(false);
    const [sent, setSent] = useState(false);
    const [now, setNow] = useState(() => Date.now());
    useEffect(() => pingService.subscribeOutgoing(me.uid, to, setPing), [me.uid, to]);
    const blocked = pingBlockedUntil(ping);
    const waiting = blocked.until > now;
    useEffect(() => {
        if (!waiting) return;
        const t = window.setInterval(() => setNow(Date.now()), 500);
        return () => window.clearInterval(t);
    }, [waiting]);

    const send = async () => {
        setBusy(true);
        onError("");
        try {
            await pingService.send(me, to, ping);
            setSent(true);
            setTimeout(() => setSent(false), 1500);
        } catch (err) {
            onError(friendlyError(err));
        } finally {
            setBusy(false);
            setNow(Date.now());
        }
    };

    const timedOut = waiting && blocked.timeout;
    return (
        <button className={`btn ${sent ? "pinged" : ""}`} disabled={busy || waiting} onClick={send}
            title={timedOut ? "You pinged too much. Wait for the timeout to end." : "Send them a ping notification"}>
            <Hand size={16} />
            {timedOut ? `Timeout ${formatDuration(blocked.until - now)}` : sent ? "Pinged!" : "Ping"}
        </button>
    );
}

const MEDALS = ["gold", "silver", "bronze"];

function Winnings({ profile, isSelf }: { profile: UserDoc; isSelf: boolean }) {
    const wins = profile.challengeWins;
    const losses = profile.challengeLosses;
    const played = wins + losses;
    const rate = played ? Math.round((wins / played) * 100) : 0;
    const rewards: Winning[] = [...profile.winnings].sort((a, b) => b.year - a.year || a.rank - b.rank);
    const rewardPoints = rewards.reduce((s, w) => s + (w.points ?? 0), 0);
    const best = rewards.length ? Math.min(...rewards.map(w => w.rank)) : null;

    return (
        <section className="card winnings-card">
            <h2><Trophy size={18} /> Winnings</h2>

            <div className="winnings-summary">
                <div className="win-stat">
                    <b>{rewards.length}</b>
                    <span className="muted small">{rewards.length === 1 ? "Reward" : "Rewards"}</span>
                </div>
                <div className="win-stat">
                    <b>{best ? `#${best}` : "—"}</b>
                    <span className="muted small">Best finish</span>
                </div>
                <div className="win-stat">
                    <b>{rewardPoints ? <Points value={rewardPoints} /> : "0"}</b>
                    <span className="muted small">Points won</span>
                </div>
            </div>

            <div className="duel-bar-wrap">
                <div className="duel-bar-labels small">
                    <span><Swords size={13} /> Duels</span>
                    <span><b className="win-text">{wins}W</b> · <b className="loss-text">{losses}L</b>{played > 0 && <span className="muted"> · {rate}% won</span>}</span>
                </div>
                <div className="duel-bar" aria-hidden="true">
                    {played > 0 ? <span style={{ width: `${rate}%` }} /> : null}
                </div>
            </div>

            {rewards.length === 0 ? (
                <p className="muted small winnings-empty">
                    {isSelf ? "Finish a year in the top 50 of any leaderboard to win rewards." : "No rewards yet."}{" "}
                    <Link to="/rewards">See rewards →</Link>
                </p>
            ) : (
                <ul className="trophy-grid">
                    {rewards.map((w, i) => (
                        <li key={i} className={`trophy ${MEDALS[w.rank - 1] ?? ""}`}>
                            <span className="trophy-rank">#{w.rank}</span>
                            <div className="trophy-body">
                                <b>{w.title}</b>
                                <span className="muted small">{w.year} · {boardLabel(w.board)}</span>
                            </div>
                            {!!w.points && <span className="chip">+{w.points.toLocaleString()}</span>}
                        </li>
                    ))}
                </ul>
            )}
        </section>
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
        <Portal>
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
        </Portal>
    );
}
