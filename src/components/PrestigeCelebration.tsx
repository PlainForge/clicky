import { useEffect, useState } from "react";
import { Star } from "lucide-react";
import { useMain } from "../contexts/MainContext";
import Portal from "./Portal";

/** Full-screen "you prestiged!" message, shown when the prestige level goes up. */
export default function PrestigeCelebration() {
    const { userData } = useMain();
    const prestige = userData?.prestige ?? 0;
    // the level the player has already seen; starts at whatever they had when the app loaded
    const [seen, setSeen] = useState(prestige);
    const show = prestige > seen;

    useEffect(() => {
        if (!show) return;
        const t = window.setTimeout(() => setSeen(prestige), 6000);
        return () => window.clearTimeout(t);
    }, [show, prestige]);

    if (!show) return null;

    return (
        <Portal>
        <div className="prestige-overlay" onClick={() => setSeen(prestige)}>
            <div className="card prestige-card">
                <Star className="prestige-star" size={64} fill="currentColor" />
                <h2>PRESTIGE {prestige}</h2>
                <p className="muted">
                    You reached 1,000,000,000 points! Your points have been reset and you've ranked up.
                </p>
                <button className="btn primary" onClick={() => setSeen(prestige)}>Let's go</button>
            </div>
        </div>
        </Portal>
    );
}
