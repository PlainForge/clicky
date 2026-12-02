import { useEffect, useState, useSyncExternalStore } from "react";
import { useNavigate } from "react-router";
import { Bell, Gift, Hand, Swords, Target, UserPlus, Wifi, X } from "lucide-react";
import { useMain } from "../contexts/MainContext";
import { pingService } from "../lib/firebaseService";
import { presence } from "../lib/presence";
import { notifications, useNotifications, type Note, type NoteKind } from "../lib/notifications";
import { challengeEndMs, type Ping } from "../lib/types";
import { boardLabel } from "../lib/boards";

const ms = (t: { toMillis(): number } | null | undefined) => (t ? t.toMillis() : Date.now());

export function NoteIcon({ kind, size = 18 }: { kind: NoteKind; size?: number }) {
    switch (kind) {
        case "friend": return <UserPlus size={size} />;
        case "duel": return <Swords size={size} />;
        case "online": return <Wifi size={size} />;
        case "ping": return <Hand size={size} />;
        case "mission": return <Target size={size} />;
        case "win":
        case "reward": return <Gift size={size} />;
        default: return <Bell size={size} />;
    }
}

/** Turns changes to duels, friends, pings and winnings into notifications. */
function useNotificationWatcher() {
    const { userData, challenges, friendships } = useMain();
    const uid = userData?.uid;
    const presenceVersion = useSyncExternalStore(presence.subscribe, presence.version);
    const [pings, setPings] = useState<Ping[]>([]);

    useEffect(() => {
        if (!uid) return;
        notifications.start(uid);
        const unsub = pingService.subscribeIncoming(uid, setPings);
        return () => { unsub(); notifications.stop(); };
    }, [uid]);

    const winnings = userData?.winnings;
    useEffect(() => {
        if (!uid) return;
        const push = notifications.push;

        for (const c of challenges) {
            const iAmFrom = c.from === uid;
            const opp = iAmFrom ? c.toName : c.fromName;
            if (c.status === "pending" && !iAmFrom) {
                push({
                    id: `duel-new:${c.id}`, kind: "duel", at: ms(c.createdAt),
                    text: `${opp} challenged you!`,
                    sub: `${c.bet ? `${c.bet.toLocaleString()} pt bet` : "Friendly"} · ${c.durationMinutes} min`,
                    link: "/challenges?tab=incoming",
                });
            }
            if (c.status === "ready" && iAmFrom) {
                push({
                    id: `duel-accepted:${c.id}`, kind: "duel", at: Date.now(),
                    text: `${opp} accepted your challenge`,
                    sub: presence.isOnline(c.to) ? "Starting now…" : "It starts when you're both online.",
                    link: "/challenges?tab=active",
                });
            }
            if (c.status === "active") {
                push({
                    id: `duel-start:${c.id}`, kind: "online", at: ms(c.startAt),
                    text: `${opp} is online. Your duel has started!`,
                    sub: `${c.durationMinutes} min · tap to play`,
                    link: "/play",
                });
            }
            if (c.status === "declined" && iAmFrom) {
                push({ id: `duel-declined:${c.id}`, kind: "duel", at: ms(c.createdAt), text: `${opp} declined your challenge`, link: "/challenges?tab=history" });
            }
            if (c.status === "finished") {
                const won = c.winner === uid;
                const tie = c.winner === "tie";
                push({
                    id: `duel-end:${c.id}`, kind: "duel", at: challengeEndMs(c) ?? Date.now(),
                    text: tie ? `Your duel with ${opp} was a tie` : won ? `You beat ${opp}!` : `${opp} won your duel`,
                    sub: `${(c.scores[uid] ?? 0).toLocaleString()} – ${(c.scores[iAmFrom ? c.to : c.from] ?? 0).toLocaleString()}`
                        + (c.bet ? (tie ? " · bet returned" : won ? ` · +${(c.bet * 2).toLocaleString()} pts` : ` · −${c.bet.toLocaleString()} pts`) : ""),
                    link: "/challenges?tab=history",
                });
            }
        }

        for (const f of friendships) {
            const iAmFrom = f.from === uid;
            if (f.status === "pending" && !iAmFrom) {
                push({ id: `fr-req:${f.id}:${ms(f.createdAt)}`, kind: "friend", at: ms(f.createdAt), text: `${f.fromName} sent you a friend request`, link: "/friends?tab=requests" });
            }
            if (f.status === "accepted" && iAmFrom) {
                push({ id: `fr-ok:${f.id}`, kind: "friend", at: ms(f.respondedAt), text: `${f.toName} accepted your friend request`, link: `/u/${f.to}` });
            }
            if (f.status === "declined" && iAmFrom) {
                push({ id: `fr-no:${f.id}:${ms(f.respondedAt)}`, kind: "friend", at: ms(f.respondedAt), text: `${f.toName} declined your friend request` });
            }
        }

        for (const p of pings) {
            const at = ms(p.lastAt);
            if (Date.now() - at > 5 * 60_000) continue;   // old pings aren't news
            push({ id: `ping:${p.id}:${at}`, kind: "ping", at, text: `${p.fromName} pinged you! 👋`, link: `/u/${p.from}` });
        }

        for (const w of winnings ?? []) {
            push({
                id: `win:${w.year}:${w.board ?? "points"}:${w.rank}`, kind: "reward", at: Date.now(),
                text: `You placed #${w.rank} on the ${w.year} ${boardLabel(w.board).toLowerCase()} leaderboard!`,
                sub: [w.points ? `+${w.points.toLocaleString()} points` : "", w.title].filter(Boolean).join(" · "),
                link: `/u/${uid}`,
            });
        }
    }, [uid, challenges, friendships, pings, winnings, presenceVersion]);
}

/** Toasts at the top of the screen. Mount once inside the router. */
export default function NotificationLayer() {
    useNotificationWatcher();
    const { toasts } = useNotifications();
    const navigate = useNavigate();
    if (!toasts.length) return null;
    const open = (n: Note) => {
        notifications.dismiss(n.id);
        if (n.link) navigate(n.link);
    };
    return (
        <div className="toast-stack" role="status" aria-live="polite">
            {toasts.map(n => (
                <div key={n.id} className={`toast toast-${n.kind} ${n.link ? "clickable" : ""}`} onClick={() => open(n)}>
                    <span className="toast-icon"><NoteIcon kind={n.kind} /></span>
                    <div className="toast-text">
                        <b>{n.text}</b>
                        {n.sub && <span className="muted small">{n.sub}</span>}
                    </div>
                    <button
                        className="icon-btn toast-close"
                        aria-label="Dismiss"
                        onClick={e => { e.stopPropagation(); notifications.dismiss(n.id); }}
                    >
                        <X size={14} />
                    </button>
                </div>
            ))}
        </div>
    );
}
