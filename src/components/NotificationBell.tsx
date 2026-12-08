import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router";
import { Bell } from "lucide-react";
import { notifications, useNotifications } from "../lib/notifications";
import { NoteIcon } from "./Notifications";

function ago(at: number): string {
    const s = Math.max(0, Math.floor((Date.now() - at) / 1000));
    if (s < 60) return "just now";
    if (s < 3600) return `${Math.floor(s / 60)}m ago`;
    if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
    return `${Math.floor(s / 86400)}d ago`;
}

/** Bell in the header with the list of recent notifications. */
export default function NotificationBell() {
    const { history, unread } = useNotifications();
    const [open, setOpen] = useState(false);
    const ref = useRef<HTMLDivElement>(null);
    const navigate = useNavigate();

    // close when tapping anywhere else
    useEffect(() => {
        if (!open) return;
        const onDown = (e: PointerEvent) => {
            if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
        };
        document.addEventListener("pointerdown", onDown);
        return () => document.removeEventListener("pointerdown", onDown);
    }, [open]);

    const toggle = () => {
        if (open) notifications.markAllRead();
        else notifications.dismissAll();   // the list shows them; toasts would cover it
        setOpen(o => !o);
    };

    return (
        <div className="bell" ref={ref}>
            <button className="icon-btn bell-btn" onClick={toggle} aria-expanded={open} aria-label={`Notifications${unread ? ` (${unread} new)` : ""}`} title="Notifications">
                <Bell size={18} />
                {unread > 0 && <span className="badge bell-badge">{unread > 9 ? "9+" : unread}</span>}
            </button>
            {open && (
                <div className="bell-panel card dropdown" role="dialog" aria-label="Notifications">
                    <div className="bell-head">
                        <b>Notifications</b>
                        {history.length > 0 && <button className="link-btn small" onClick={() => notifications.clear()}>Clear</button>}
                    </div>
                    <div className="dropdown-body">
                    {history.length === 0 ? (
                        <p className="muted small bell-empty">Nothing yet. Friend requests, duels and pings show up here.</p>
                    ) : (
                        <ul className="bell-list">
                            {history.map(n => (
                                <li
                                    key={n.id}
                                    className={`bell-item ${n.read ? "" : "unread"} ${n.link ? "clickable" : ""}`}
                                    onClick={() => {
                                        if (!n.link) return;
                                        notifications.markAllRead();
                                        setOpen(false);
                                        navigate(n.link);
                                    }}
                                >
                                    <span className="toast-icon"><NoteIcon kind={n.kind} size={16} /></span>
                                    <div className="toast-text">
                                        <span>{n.text}</span>
                                        <span className="muted small">{n.sub ? `${n.sub} · ` : ""}{ago(n.at)}</span>
                                    </div>
                                </li>
                            ))}
                        </ul>
                    )}
                    </div>
                </div>
            )}
        </div>
    );
}
