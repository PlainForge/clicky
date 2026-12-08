import { lazy, memo, Suspense, useCallback, useEffect, useRef } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation, useNavigate } from 'react-router';
import { X } from 'lucide-react';
import './App.css';
import { useMain } from './contexts/MainContext';
import Login from './auth/Login';
import Loading from './components/Loading';
import NavDrawer from './components/NavDrawer';
import TopHud from './components/TopHud';
import TooltipLayer from './components/TooltipLayer';
import GameBoard from './game/GameBoard';
import { sound } from './lib/sound';
import PrestigeCelebration from './components/PrestigeCelebration';
import NotificationLayer from './components/Notifications';
import { notifications, useNotifications } from './lib/notifications';

// Menus load when first opened, so the game starts faster.
// After a new version is deployed, an open tab may ask for page files that no longer
// exist: reload once to get the new version instead of showing a blank page.
function page<T extends React.ComponentType>(load: () => Promise<{ default: T }>) {
    return lazy(() => load().catch(err => {
        const key = "clicky-reloaded-for-update";
        if (!sessionStorage.getItem(key)) {
            sessionStorage.setItem(key, "1");
            window.location.reload();
            return new Promise<{ default: T }>(() => {});
        }
        throw err;
    }).then(m => { sessionStorage.removeItem("clicky-reloaded-for-update"); return m; }));
}

const Leaderboard = page(() => import('./pages/Leaderboard'));
const Profile = page(() => import('./pages/Profile'));
const Search = page(() => import('./pages/Search'));
const Challenges = page(() => import('./pages/Challenges'));
const Rewards = page(() => import('./pages/Rewards'));
const Shop = page(() => import('./pages/Shop'));
const Inventory = page(() => import('./pages/Inventory'));
const Settings = page(() => import('./pages/Settings'));
const Friends = page(() => import('./pages/Friends'));
const ChallengeHistory = page(() => import('./pages/ChallengeHistory'));
const Missions = page(() => import('./pages/Missions'));
const Arcade = page(() => import('./pages/Arcade'));
const ArcadePlay = page(() => import('./game/ArcadePlay'));

/** Whoosh when a menu opens or closes — not on first load. */
function PageSound() {
    const { pathname } = useLocation();
    const first = useRef(true);
    useEffect(() => {
        if (first.current) { first.current = false; return; }
        sound.nav();
    }, [pathname]);
    return null;
}

/** Opening a menu counts as seeing the notifications that link to it. */
function SeenOnVisit() {
    const { pathname } = useLocation();
    const { history } = useNotifications();
    useEffect(() => { notifications.markReadForPath(pathname); }, [pathname]);
    // ones that arrive while you're already here: mark read, but still show the pop-up
    useEffect(() => { notifications.markReadForPath(pathname, false); }, [pathname, history]);
    return null;
}

/**
 * Every page other than the game is a menu: a panel over the game, opened from the
 * navigation drawer. The URL still names the menu, so links and the back button work.
 * "/" is the game with no menu open.
 */
function MenuLayer() {
    const location = useLocation();
    const navigate = useNavigate();
    const { pathname } = location;
    // the arcade game is a full-screen game of its own: it has its own leave button
    const full = pathname.startsWith("/arcade/play/");
    const open = pathname !== "/" && pathname !== "/play";
    const close = useCallback(() => navigate("/"), [navigate]);

    useEffect(() => {
        if (!open || full) return;
        const onKey = (e: KeyboardEvent) => {
            // let open popups (confirm dialogs etc.) handle Escape first
            if (e.key === "Escape" && !document.querySelector(".modal-backdrop")) close();
        };
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
    }, [open, full, close]);

    if (pathname === "/play") return <Navigate to="/" replace />;
    if (!open) return null;

    return (
        <div className={`menu-layer ${full ? "full" : ""}`}>
            {!full && <div className="menu-backdrop" onClick={close} aria-hidden />}
            <section className="menu-panel" role="dialog" aria-modal="true">
                {!full && (
                    <button className="icon-btn menu-panel-close" onClick={close} aria-label="Close and go back to the game" title="Back to the game">
                        <X size={18} />
                    </button>
                )}
                <div key={pathname} className="menu-panel-body page-transition">
                    <Suspense fallback={<div className="page-loading" aria-hidden />}>
                        <Routes location={location}>
                            <Route path="/missions" element={<Missions />} />
                            <Route path="/arcade" element={<Arcade />} />
                            <Route path="/arcade/play/:runId" element={<ArcadePlay />} />
                            <Route path="/leaderboard" element={<Leaderboard />} />
                            <Route path="/u/:uid" element={<Profile />} />
                            <Route path="/search" element={<Search />} />
                            <Route path="/challenges" element={<Challenges />} />
                            <Route path="/history/:uid" element={<ChallengeHistory />} />
                            <Route path="/friends" element={<Friends />} />
                            <Route path="/rewards" element={<Rewards />} />
                            <Route path="/shop" element={<Shop />} />
                            <Route path="/inventory" element={<Inventory />} />
                            <Route path="/settings" element={<Settings />} />
                            <Route path="*" element={<Navigate to="/" replace />} />
                        </Routes>
                    </Suspense>
                </div>
            </section>
        </div>
    );
}

/**
 * Everything inside the router. Memoized with no props, so it does NOT re-render
 * every time the user document changes (every few seconds while playing):
 * only the parts that read the context update.
 */
const Shell = memo(function Shell() {
    return (
        <BrowserRouter>
            <div className="app">
                <PageSound />
                <SeenOnVisit />
                <PrestigeCelebration />
                <NotificationLayer />
                {/* the game is always there, full screen */}
                <main className="main">
                    <GameBoard />
                </main>
                <NavDrawer />
                <TopHud />
                <MenuLayer />
                <TooltipLayer />
            </div>
        </BrowserRouter>
    );
});

function App() {
    const { user, loading } = useMain();

    useEffect(() => {
        document.title = "Clicky";
    }, []);

    if (loading) return <Loading />;
    if (!user) return <Login />;
    return <Shell />;
}

export default App;
