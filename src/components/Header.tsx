import { useLayoutEffect, useRef } from "react";
import { NavLink } from "react-router";
import { Gamepad2, LogOut, Search, Settings, ShoppingBag, Star, Swords, Trophy, Gift } from "lucide-react";
import { authService } from "../lib/firebaseService";
import { useMain } from "../contexts/MainContext";
import Avatar from "./Avatar";
import Points from "./Points";
import { useLivePoints } from "../lib/useScoreSync";

export default function Header() {
    const { userData, challenges } = useMain();
    const livePoints = useLivePoints();
    const balanceRef = useRef<HTMLAnchorElement>(null);
    const prestige = userData?.prestige ?? 0;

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
    }, [livePoints, prestige]);

    if (!userData) return null;

    const incoming = challenges.filter(c => c.status === "pending" && c.to === userData.uid).length;

    const links = [
        { to: "/", label: "Play", icon: <Gamepad2 size={20} />, end: true },
        { to: "/leaderboard", label: "Ranks", icon: <Trophy size={20} /> },
        { to: "/challenges", label: "Duels", icon: <Swords size={20} />, badge: incoming },
        { to: "/shop", label: "Shop", icon: <ShoppingBag size={20} /> },
        { to: "/search", label: "Search", icon: <Search size={20} /> },
        { to: "/rewards", label: "Rewards", icon: <Gift size={20} /> },
    ];

    return (
        <>
            <header className="header">
                <NavLink to="/" className="brand">
                    <span className="brand-dot" /> <span className="brand-name">Clicky</span>
                </NavLink>
                <nav className="top-nav">
                    {links.map(l => (
                        <NavLink key={l.to} to={l.to} end={l.end} className="nav-link" title={l.label}>
                            {l.icon}<span>{l.label}</span>
                            {!!l.badge && <span className="badge">{l.badge}</span>}
                        </NavLink>
                    ))}
                </nav>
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
                    <NavLink to={`/u/${userData.uid}`} className="header-avatar" title="Your profile">
                        <Avatar url={userData.avatarUrl} icon={userData.avatarIcon} name={userData.displayName} border={userData.border} size={36} />
                    </NavLink>
                    <NavLink to="/settings" className="icon-btn settings-link" title="Settings" aria-label="Settings">
                        <Settings size={18} />
                    </NavLink>
                    <button className="icon-btn header-logout" onClick={() => authService.logout()} title="Log out" aria-label="Log out">
                        <LogOut size={18} />
                    </button>
                </div>
            </header>
            <nav className="bottom-nav">
                {links.map(l => (
                    <NavLink key={l.to} to={l.to} end={l.end} className="bottom-link">
                        <span className="bottom-icon">{l.icon}{!!l.badge && <span className="badge">{l.badge}</span>}</span>
                        <span>{l.label}</span>
                    </NavLink>
                ))}
            </nav>
        </>
    );
}
