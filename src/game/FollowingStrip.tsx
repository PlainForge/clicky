import { useEffect, useState } from "react";
import { Link } from "react-router";
import { Flame } from "lucide-react";
import { userService } from "../lib/firebaseService";
import { usePresence } from "../lib/presence";
import type { UserDoc } from "../lib/types";
import Avatar from "../components/Avatar";
import Points from "../components/Points";

/** Live stats of the friends this player follows, shown above the play area. */
export default function FollowingStrip({ uids }: { uids: string[] }) {
    const isOnline = usePresence();
    const [docs, setDocs] = useState<Record<string, UserDoc | null>>({});
    const key = uids.join(",");

    useEffect(() => {
        if (!key) return;
        const unsubs = key.split(",").map(uid => userService.subscribe(uid, u => setDocs(d => ({ ...d, [uid]: u }))));
        return () => unsubs.forEach(u => u());
    }, [key]);

    const list = uids.map(uid => docs[uid]).filter((u): u is UserDoc => !!u);
    if (!list.length) return null;

    return (
        <div className="hud-following" aria-label="Friends you follow">
            {list.map(u => (
                <Link key={u.uid} to={`/u/${u.uid}`} className="follow-chip" title={`${u.displayName}: ${u.points.toLocaleString()} points`}>
                    <Avatar url={u.avatarUrl} icon={u.avatarIcon} name={u.displayName} border="none" size={22} online={isOnline(u.uid)} />
                    <span className="follow-name">{u.displayName}</span>
                    <b><Points value={u.points} interactive={false} /></b>
                    {u.curStreak >= 2 && <span className="follow-streak"><Flame size={12} />{u.curStreak.toLocaleString()}×</span>}
                </Link>
            ))}
        </div>
    );
}
