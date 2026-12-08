import { Link } from "react-router";
import { Star } from "lucide-react";
import { useMain } from "../contexts/MainContext";
import { useLivePoints } from "../lib/useScoreSync";
import Points from "./Points";
import NotificationBell from "./NotificationBell";

/** Points and notifications, floating in the top-right corner of the game. */
export default function TopHud() {
    const { userData } = useMain();
    const livePoints = useLivePoints();
    if (!userData) return null;
    const prestige = userData.prestige ?? 0;
    return (
        <div className="top-hud">
            <Link
                to={`/u/${userData.uid}`}
                className="balance"
                title={`Prestige ${prestige} · see your exact points on your profile`}
            >
                <span className={`prestige-tag ${prestige ? "" : "zero"}`}>
                    <Star size={12} fill="currentColor" />{prestige}
                </span>
                <Points value={livePoints} suffix=" pts" interactive={false} />
            </Link>
            <NotificationBell />
        </div>
    );
}
