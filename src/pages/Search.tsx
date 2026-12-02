import { useEffect, useState } from "react";
import { useNavigate } from "react-router";
import { Search as SearchIcon, Swords } from "lucide-react";
import { useMain } from "../contexts/MainContext";
import { userService } from "../lib/firebaseService";
import type { UserDoc } from "../lib/types";
import Avatar from "../components/Avatar";
import Loading from "../components/Loading";
import Points from "../components/Points";
import ChallengeModal from "../components/ChallengeModal";
import { usePresence } from "../lib/presence";

export default function Search() {
    const { userData } = useMain();
    const navigate = useNavigate();
    const [text, setText] = useState("");
    const [result, setResult] = useState<{ q: string; list: UserDoc[] } | null>(null);
    const [target, setTarget] = useState<UserDoc | null>(null);
    const isOnline = usePresence();

    const q = text.trim();

    useEffect(() => {
        if (!q) return;
        let alive = true;
        const t = window.setTimeout(() => {
            userService.search(q)
                .then(list => { if (alive) setResult({ q, list }); })
                .catch(() => { if (alive) setResult({ q, list: [] }); });
        }, 300);
        return () => { alive = false; window.clearTimeout(t); };
    }, [q]);

    const loading = !!q && result?.q !== q;
    const list = q && result?.q === q ? result.list : [];

    return (
        <div className="page">
            <h1 className="page-title">Find players</h1>
            <div className="search-box">
                <SearchIcon size={18} />
                <input
                    autoFocus
                    placeholder="Search by name or user ID"
                    value={text}
                    onChange={e => setText(e.target.value)}
                />
            </div>

            {!q ? (
                <p className="empty">Type a name to search. Names are matched from the start.</p>
            ) : loading ? <Loading inline /> : list.length === 0 ? (
                <p className="empty">No players found.</p>
            ) : (
                <ul className="user-list">
                    {list.map(u => (
                        <li key={u.uid} className="user-row" onClick={() => navigate(`/u/${u.uid}`)}>
                            <Avatar url={u.avatarUrl} icon={u.avatarIcon} name={u.displayName} border={u.border} size={44} online={isOnline(u.uid)} />
                            <div className="user-row-info">
                                <span className="board-name">{u.displayName}{u.uid === userData?.uid && <span className="muted"> (you)</span>}</span>
                                <span className="muted small">
                                    <Points value={u.points} suffix=" pts" />
                                    {isOnline(u.uid) && <span className="online-text"> · online</span>}
                                </span>
                            </div>
                            {u.uid !== userData?.uid && (
                                <button
                                    className="btn small primary"
                                    onClick={e => { e.stopPropagation(); setTarget(u); }}
                                >
                                    <Swords size={14} /> Challenge
                                </button>
                            )}
                        </li>
                    ))}
                </ul>
            )}
            {target && <ChallengeModal opponent={target} onClose={() => setTarget(null)} />}
        </div>
    );
}
