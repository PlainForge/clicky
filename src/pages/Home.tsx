import { Link } from "react-router";
import { Flame, Gamepad2, Gift, Joystick, Search, Settings, ShoppingBag, Star, Swords, Target, Trophy, UserRound, Users } from "lucide-react";
import { useMain } from "../contexts/MainContext";
import { useFriends } from "../lib/useFriends";
import { claimableCount, useMissions } from "../lib/missions";
import { useLivePoints } from "../lib/useScoreSync";
import Avatar from "../components/Avatar";
import Points from "../components/Points";

interface Tile {
    to: string;
    label: string;
    hint: string;
    icon: React.ReactNode;
    badge?: number;
    tone?: "primary" | "gold";
    /** Spans the whole row */
    wide?: boolean;
}

/** Main menu: every page as a big game-style button. */
export default function Home() {
    const { userData, challenges } = useMain();
    const { incoming: friendRequests } = useFriends();
    const missionState = useMissions();
    const livePoints = useLivePoints();
    if (!userData) return null;

    const duelBadge = challenges.filter(c => (c.status === "pending" && c.to === userData.uid) || c.status === "ready" || c.status === "active").length;
    const missionsReady = claimableCount(missionState);

    const tiles: Tile[] = [
        { to: "/play", label: "Play", hint: "Tap the white dot", icon: <Gamepad2 />, tone: "primary", wide: true },
        { to: "/arcade", label: "Arcade", hint: "Bet & beat the clock", icon: <Joystick />, tone: "gold", wide: true },
        { to: "/missions", label: "Missions", hint: "Daily & weekly", icon: <Target />, badge: missionsReady },
        { to: "/challenges", label: "Duels", hint: "1v1 a player", icon: <Swords />, badge: duelBadge },
        { to: "/leaderboard", label: "Ranks", hint: "Leaderboards", icon: <Trophy /> },
        { to: "/friends", label: "Friends", hint: "Your crew", icon: <Users />, badge: friendRequests.length },
        { to: "/shop", label: "Shop", hint: "Power-ups & style", icon: <ShoppingBag /> },
        { to: "/rewards", label: "Rewards", hint: "Yearly prizes", icon: <Gift /> },
        { to: `/u/${userData.uid}`, label: "Profile", hint: "Stats & trophies", icon: <UserRound /> },
        { to: "/search", label: "Players", hint: "Find anyone", icon: <Search /> },
        { to: "/settings", label: "Settings", hint: "Sound & account", icon: <Settings /> },
    ];

    return (
        <div className="page home">
            <Link to={`/u/${userData.uid}`} className="home-hero card">
                <Avatar url={userData.avatarUrl} icon={userData.avatarIcon} name={userData.displayName} border={userData.border} size={56} />
                <div className="home-hero-text">
                    <span className="muted small">Welcome back</span>
                    <b className="home-name">{userData.displayName}</b>
                </div>
                <div className="home-hero-stats">
                    <span className="home-stat" title="Points"><b><Points value={livePoints} /></b> pts</span>
                    <span className="home-stat muted" title="Prestige"><Star size={13} fill="currentColor" /> {userData.prestige}</span>
                    {userData.curStreak >= 2 && <span className="home-stat muted" title="Current streak"><Flame size={13} /> {userData.curStreak}</span>}
                </div>
            </Link>

            <nav className="menu-grid" aria-label="Main menu">
                {tiles.map(t => (
                    <Link key={t.to} to={t.to} className={`menu-tile ${t.tone ?? ""} ${t.wide ? "wide" : ""}`}>
                        {!!t.badge && <span className="badge menu-badge">{t.badge}</span>}
                        <span className="menu-icon">{t.icon}</span>
                        <span className="menu-label">{t.label}</span>
                        <span className="menu-hint">{t.hint}</span>
                    </Link>
                ))}
            </nav>
        </div>
    );
}
