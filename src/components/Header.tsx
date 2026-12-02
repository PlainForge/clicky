import { useLayoutEffect, useRef } from "react";
import { NavLink } from "react-router";
import { Gamepad2, House, Star } from "lucide-react";
import { useMain } from "../contexts/MainContext";
import Points from "./Points";
import { useLivePoints } from "../lib/useScoreSync";
import { useFriends } from "../lib/useFriends";
import { claimableCount, useMissions } from "../lib/missions";
import NotificationBell from "./NotificationBell";
import logo from "../assets/clicky-logo.svg";

/**
 * Navigation is just Home (the main menu with every page) and Play.
 * The right side shows your points and notifications.
 */
export default function Header() {
    const { userData, challenges } = useMain();
    const livePoints = useLivePoints();
    const balanceRef = useRef<HTMLAnchorElement>(null);
    const prestige = userData?.prestige ?? 0;
    const { incoming: friendRequests } = useFriends();
    const missionState = useMissions();

    // Re-fit only when the number of digits changes, not on every single point
    const digits = String(Math.trunc(livePoints)).length;
    // Shrink the points text until it fits the space it has
    useLayoutEffect(() => {
        const el = balanceRef.current;
        if (!el) return;
        const fit = () => {
            el.style.fontSize = "";
            let size = parseFloat(getComputedStyle(el).fontSize);
            while (el.scrollWidth > el.clientWidth && size > 9) {
                size -= 0.5;
                el.style.fontSize = `${size}px`;
            }
        };
        fit();
        const ro = new ResizeObserver(fit);
        if (el.parentElement) ro.observe(el.parentElement);
        return () => ro.disconnect();
    }, [digits, prestige]);

    if (!userData) return null;

    // something waiting on the main menu: duel invites, live duels, friend requests, missions to collect
    const waiting = challenges.filter(c => (c.status === "pending" && c.to === userData.uid) || c.status === "ready" || c.status === "active").length
        + friendRequests.length
        + claimableCount(missionState);

    return (
        <header className="header">
            <NavLink to="/" end className="home-btn" title="Home" aria-label="Home">
                <img src={logo} alt="" className="brand-logo" width={30} height={30} />
                <span className="home-btn-label"><House size={16} /> Home</span>
                {waiting > 0 && <span className="badge home-badge">{waiting > 9 ? "9+" : waiting}</span>}
            </NavLink>
            <NavLink to="/play" className="play-btn" title="Play" aria-label="Play">
                <Gamepad2 size={18} /><span className="play-btn-label">Play</span>
            </NavLink>
            <div className="header-right">
                <NavLink
                    ref={balanceRef}
                    to={`/u/${userData.uid}`}
                    className="balance"
                    title={`Prestige ${prestige} · see your exact points on your profile`}
                >
                    <span className={`prestige-tag ${prestige ? "" : "zero"}`}>
                        <Star size={12} fill="currentColor" />{prestige}
                    </span>
                    <Points value={livePoints} suffix=" pts" interactive={false} />
                </NavLink>
                <NotificationBell />
            </div>
        </header>
    );
}
