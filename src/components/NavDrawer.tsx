import { useEffect, useState } from "react";
import { NavLink, useLocation } from "react-router";
import {
    Backpack, Flame, Gift, Joystick, Menu, PanelLeftClose, PanelLeftOpen, Search, Settings,
    ShoppingBag, Star, Swords, Target, Trophy, UserRound, Users, X,
} from "lucide-react";
import { useMain } from "../contexts/MainContext";
import { useFriends } from "../lib/useFriends";
import { claimableCount, useMissions } from "../lib/missions";
import { useLivePoints } from "../lib/useScoreSync";
import Avatar from "./Avatar";
import Points from "./Points";
import logo from "../assets/clicky-logo.svg";

interface Item {
    to: string;
    label: string;
    hint: string;
    icon: React.ReactNode;
    badge?: number;
}

const COLLAPSED_KEY = "clicky-nav-collapsed";
const RAIL_OPEN_KEY = "clicky-nav-rail-open";
const readFlag = (key: string) => { try { return localStorage.getItem(key) === "1"; } catch { return false; } };
const writeFlag = (key: string, on: boolean) => { try { localStorage.setItem(key, on ? "1" : "0"); } catch { /* storage blocked */ } };

/**
 * The game is the only screen. This is the button in its top-left corner and the
 * menu it opens; every other page opens as a panel over the game.
 *
 * Two looks, remembered on this device:
 *  - full: a slide-in menu with labels. Closes after you pick a page.
 *  - collapsed: a slim bar of icons (labels show as tooltips) that stays open
 *    beside the game while you play, until you close it.
 */
export default function NavDrawer() {
    const { userData, challenges } = useMain();
    const { incoming: friendRequests } = useFriends();
    const missionState = useMissions();
    const livePoints = useLivePoints();
    const { pathname } = useLocation();
    const [collapsed, setCollapsed] = useState(() => readFlag(COLLAPSED_KEY));
    // the icon bar stays open across pages (and reloads)
    const [railOpen, setRailOpen] = useState(() => readFlag(COLLAPSED_KEY) && readFlag(RAIL_OPEN_KEY));
    // the full menu is open on the page it was opened from: going to any other page closes it
    const [openOn, setOpenOn] = useState<string | null>(null);
    const open = collapsed ? railOpen : openOn === pathname;

    const setOpen = (o: boolean) => {
        if (collapsed) { setRailOpen(o); writeFlag(RAIL_OPEN_KEY, o); }
        else setOpenOn(o ? pathname : null);
    };
    const toggleCollapsed = () => {
        const next = !collapsed;
        setCollapsed(next);
        writeFlag(COLLAPSED_KEY, next);
        // stay open in the new look
        if (next) { setRailOpen(true); writeFlag(RAIL_OPEN_KEY, true); }
        else setOpenOn(pathname);
    };
    const pick = () => { if (!collapsed) setOpenOn(null); };

    // the open icon bar takes room from the game instead of covering it
    const rail = collapsed && open;
    useEffect(() => {
        document.documentElement.classList.toggle("rail-open", rail);
        return () => document.documentElement.classList.remove("rail-open");
    }, [rail]);

    // Escape closes the full menu (the icon bar is meant to stay)
    useEffect(() => {
        if (!open || collapsed) return;
        const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setOpenOn(null); };
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
    }, [open, collapsed]);

    if (!userData) return null;

    const duels = challenges.filter(c => (c.status === "pending" && c.to === userData.uid) || c.status === "ready" || c.status === "active").length;
    const missionsReady = claimableCount(missionState);
    const waiting = duels + friendRequests.length + missionsReady;

    const items: Item[] = [
        { to: "/arcade", label: "Arcade", hint: "Bet & beat the clock", icon: <Joystick size={20} /> },
        { to: "/missions", label: "Missions", hint: "Daily & weekly", icon: <Target size={20} />, badge: missionsReady },
        { to: "/challenges", label: "Duels", hint: "1v1 a player", icon: <Swords size={20} />, badge: duels },
        { to: "/leaderboard", label: "Ranks", hint: "Leaderboards", icon: <Trophy size={20} /> },
        { to: "/friends", label: "Friends", hint: "Your crew", icon: <Users size={20} />, badge: friendRequests.length },
        { to: "/shop", label: "Shop", hint: "Power-ups & style", icon: <ShoppingBag size={20} /> },
        { to: "/inventory", label: "Inventory", hint: "Everything you own", icon: <Backpack size={20} /> },
        { to: "/rewards", label: "Rewards", hint: "Yearly prizes", icon: <Gift size={20} /> },
        { to: `/u/${userData.uid}`, label: "Profile", hint: "Stats & trophies", icon: <UserRound size={20} /> },
        { to: "/search", label: "Players", hint: "Find anyone", icon: <Search size={20} /> },
        { to: "/settings", label: "Settings", hint: "Sound & account", icon: <Settings size={20} /> },
    ];
    // collapsed: the label moves into a tooltip to the right of the icon
    const tip = (text: string) => (collapsed ? { "data-tip": text, "data-tip-pos": "right" } : {});

    return (
        <>
            <button
                className="menu-btn"
                onClick={() => setOpen(true)}
                aria-label={`Open menu${waiting ? ` (${waiting} waiting)` : ""}`}
                aria-expanded={open}
                data-tip="Menu"
                data-tip-pos="bottom"
            >
                <Menu size={22} />
                {waiting > 0 && <span className="badge menu-btn-badge">{waiting > 9 ? "9+" : waiting}</span>}
            </button>

            {!collapsed && <div className={`drawer-backdrop ${open ? "open" : ""}`} onClick={() => setOpen(false)} aria-hidden />}
            <nav className={`drawer ${open ? "open" : ""} ${collapsed ? "collapsed" : ""}`} aria-label="Main menu" aria-hidden={!open} inert={!open}>
                <div className="drawer-head">
                    <span className="drawer-brand"><img src={logo} alt="" width={26} height={26} /><span className="drawer-brand-name">Clicky</span></span>
                    <div className="drawer-head-actions">
                        <button
                            className="icon-btn"
                            onClick={toggleCollapsed}
                            aria-label={collapsed ? "Expand menu" : "Collapse menu to icons"}
                            data-tip={collapsed ? "Expand" : "Collapse to icons"}
                            data-tip-pos={collapsed ? "right" : "bottom"}
                        >
                            {collapsed ? <PanelLeftOpen size={18} /> : <PanelLeftClose size={18} />}
                        </button>
                        <button className="icon-btn" onClick={() => setOpen(false)} aria-label="Close menu" data-tip="Close menu" data-tip-pos={collapsed ? "right" : "bottom"}>
                            <X size={18} />
                        </button>
                    </div>
                </div>

                <div className="drawer-scroll">
                <NavLink to={`/u/${userData.uid}`} className="drawer-hero" onClick={pick} {...tip(userData.displayName)}>
                    <Avatar url={userData.avatarUrl} icon={userData.avatarIcon} name={userData.displayName} border={userData.border} size={collapsed ? 36 : 48} />
                    <div className="drawer-hero-text">
                        <b>{userData.displayName}</b>
                        <span className="muted small">
                            <Points value={livePoints} interactive={false} /> pts
                            <span className="drawer-hero-stat"><Star size={12} fill="currentColor" /> {userData.prestige}</span>
                            {userData.curStreak >= 2 && <span className="drawer-hero-stat"><Flame size={12} /> {userData.curStreak}</span>}
                        </span>
                    </div>
                </NavLink>

                <ul className="drawer-list">
                    {items.map(it => (
                        <li key={it.label}>
                            <NavLink
                                to={it.to}
                                className="drawer-link"
                                onClick={pick}
                                aria-label={collapsed ? it.label : undefined}
                                {...tip(it.badge ? `${it.label} · ${it.badge} waiting` : it.label)}
                            >
                                <span className="drawer-icon">
                                    {it.icon}
                                    {collapsed && !!it.badge && <span className="badge drawer-icon-badge">{it.badge > 9 ? "9+" : it.badge}</span>}
                                </span>
                                <span className="drawer-text">
                                    <span className="drawer-label">{it.label}</span>
                                    <span className="drawer-hint">{it.hint}</span>
                                </span>
                                {!collapsed && !!it.badge && <span className="badge">{it.badge > 9 ? "9+" : it.badge}</span>}
                            </NavLink>
                        </li>
                    ))}
                </ul>
                </div>

            </nav>
        </>
    );
}
