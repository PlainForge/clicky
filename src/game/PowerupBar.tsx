import { useEffect, useState } from "react";
import { Link } from "react-router";
import { multiLeft, POWERUPS, powerupMsLeft } from "../lib/shop";
import { formatDuration } from "../lib/format";
import type { UserDoc } from "../lib/types";
import PowerupIcon from "../components/PowerupIcon";

/** Active power-ups with countdowns, shown in the top-left of the play area. */
export default function PowerupBar({ user }: { user: UserDoc | null }) {
    const [now, setNow] = useState(() => Date.now());
    useEffect(() => {
        const t = window.setInterval(() => setNow(Date.now()), 250);
        return () => window.clearInterval(t);
    }, []);

    const active = POWERUPS
        .map(p => ({ p, left: powerupMsLeft(user, p.id, now) }))
        .filter(x => x.left > 0);

    if (active.length === 0) return null;

    return (
        <div className="powerup-bar">
            {active.map(({ p, left }) => (
                <Link
                    key={p.id}
                    to="/shop"
                    className={`powerup-chip ${left < 10_000 ? "ending" : ""}`}
                    title={`${p.name}: ${p.description} Tap to buy more time.`}
                    onPointerDown={e => e.stopPropagation()}
                >
                    <PowerupIcon id={p.id} size={14} />
                    <span>{p.id === "double" ? "2×" : p.id === "triple" ? "3×" : p.id === "multi" ? `+${multiLeft(user, now).length} dot${multiLeft(user, now).length > 1 ? "s" : ""}` : p.name}</span>
                    <b>{formatDuration(left)}</b>
                </Link>
            ))}
        </div>
    );
}
