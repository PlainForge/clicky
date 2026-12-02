import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import { Check, Search, Swords, UserPlus, X } from "lucide-react";
import { useMain } from "../contexts/MainContext";
import { friendlyError, friendService, userService } from "../lib/firebaseService";
import { useFriends, type FriendInfo } from "../lib/useFriends";
import { usePresence } from "../lib/presence";
import type { UserDoc } from "../lib/types";
import Avatar from "../components/Avatar";
import Points from "../components/Points";
import ChallengeModal from "../components/ChallengeModal";

type Tab = "friends" | "requests";

export default function Friends() {
    const { userData } = useMain();
    const { friends, incoming, outgoing } = useFriends();
    const isOnline = usePresence();
    const navigate = useNavigate();
    const [params, setParams] = useSearchParams();
    const tab: Tab = params.get("tab") === "requests" ? "requests" : "friends";
    const [text, setText] = useState("");
    const [target, setTarget] = useState<UserDoc | null>(null);
    const [error, setError] = useState("");
    const [busy, setBusy] = useState<string | null>(null);

    // Friends' current profiles (pictures, points); names come from the friendship doc until loaded
    const [docs, setDocs] = useState<Record<string, UserDoc>>({});
    const ids = useMemo(() => [...friends, ...incoming, ...outgoing].map(f => f.uid).sort().join(","), [friends, incoming, outgoing]);
    useEffect(() => {
        if (!ids) return;
        let alive = true;
        Promise.all(ids.split(",").map(id => userService.get(id).catch(() => null)))
            .then(list => {
                if (!alive) return;
                const next: Record<string, UserDoc> = {};
                for (const u of list) if (u) next[u.uid] = u;
                setDocs(next);
            });
        return () => { alive = false; };
    }, [ids]);

    const q = text.trim().toLowerCase();
    const shown = friends
        .filter(f => !q || (docs[f.uid]?.displayName ?? f.name).toLowerCase().includes(q))
        // online friends first
        .sort((a, b) => Number(isOnline(b.uid)) - Number(isOnline(a.uid)));
    const onlineCount = friends.filter(f => isOnline(f.uid)).length;

    const act = async (key: string, fn: () => Promise<unknown>) => {
        setBusy(key);
        setError("");
        try { await fn(); } catch (err) { setError(friendlyError(err)); } finally { setBusy(null); }
    };

    const row = (f: FriendInfo, actions: React.ReactNode, sub?: React.ReactNode) => {
        const u = docs[f.uid];
        return (
            <li key={f.uid} className="user-row" onClick={() => navigate(`/u/${f.uid}`)}>
                <Avatar url={u?.avatarUrl} icon={u?.avatarIcon} name={u?.displayName ?? f.name} border={u?.border} size={44} online={isOnline(f.uid)} />
                <div className="user-row-info">
                    <span className="board-name">{u?.displayName ?? f.name}</span>
                    <span className="muted small">{sub ?? (u ? <Points value={u.points} suffix=" pts" /> : "…")}</span>
                </div>
                <div className="row-actions" onClick={e => e.stopPropagation()}>{actions}</div>
            </li>
        );
    };

    if (!userData) return null;

    return (
        <div className="page">
            <div className="board-head">
                <h1 className="page-title">Friends</h1>
                <Link to="/search" className="btn small"><UserPlus size={14} /> Add friends</Link>
            </div>
            <p className="muted small">
                {friends.length} {friends.length === 1 ? "friend" : "friends"}{friends.length > 0 && <> · <span className="online-text">{onlineCount} online</span></>}
            </p>

            <div className="tabs">
                <button className={tab === "friends" ? "tab active" : "tab"} onClick={() => setParams({}, { replace: true })}>
                    Friends {friends.length > 0 && <span className="tab-count">{friends.length}</span>}
                </button>
                <button className={tab === "requests" ? "tab active" : "tab"} onClick={() => setParams({ tab: "requests" }, { replace: true })}>
                    Requests {incoming.length > 0 && <span className="tab-count hot">{incoming.length}</span>}
                </button>
            </div>
            {error && <p className="error">{error}</p>}

            <div key={tab} className="tab-panel">
                {tab === "friends" ? (
                    <>
                        {friends.length > 0 && (
                            <div className="search-box">
                                <Search size={18} />
                                <input placeholder="Search your friends" value={text} onChange={e => setText(e.target.value)} />
                            </div>
                        )}
                        {friends.length === 0 ? (
                            <p className="empty">No friends yet. <Link to="/search">Find players</Link> and add them from their profile.</p>
                        ) : shown.length === 0 ? (
                            <p className="empty">No friends match “{text}”.</p>
                        ) : (
                            <ul className="user-list">
                                {shown.map(f => row(f,
                                    <button
                                        className="btn small primary"
                                        disabled={!docs[f.uid]}
                                        onClick={() => docs[f.uid] && setTarget(docs[f.uid])}
                                    >
                                        <Swords size={14} /> Challenge
                                    </button>,
                                ))}
                            </ul>
                        )}
                    </>
                ) : (
                    <>
                        <h2 className="section-title">Received</h2>
                        {incoming.length === 0 ? <p className="muted small">No friend requests.</p> : (
                            <ul className="user-list">
                                {incoming.map(f => row(f,
                                    <>
                                        <button className="btn small primary" disabled={busy === f.uid} onClick={() => act(f.uid, () => friendService.respond(f.f, true))}>
                                            <Check size={14} /> Accept
                                        </button>
                                        <button className="btn small" disabled={busy === f.uid} onClick={() => act(f.uid, () => friendService.respond(f.f, false))} aria-label="Decline">
                                            <X size={14} />
                                        </button>
                                    </>,
                                    "Wants to be friends",
                                ))}
                            </ul>
                        )}
                        <h2 className="section-title">Sent</h2>
                        {outgoing.length === 0 ? <p className="muted small">No pending requests.</p> : (
                            <ul className="user-list">
                                {outgoing.map(f => row(f,
                                    <button className="btn small" disabled={busy === f.uid} onClick={() => act(f.uid, () => friendService.remove(f.f))}>
                                        Cancel
                                    </button>,
                                    "Waiting for an answer…",
                                ))}
                            </ul>
                        )}
                    </>
                )}
            </div>
            {target && <ChallengeModal opponent={target} onClose={() => setTarget(null)} />}
        </div>
    );
}
