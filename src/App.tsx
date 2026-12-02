import { lazy, memo, Suspense, useEffect, useRef } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router';
import './App.css';
import { useMain } from './contexts/MainContext';
import Login from './auth/Login';
import Loading from './components/Loading';
import Header from './components/Header';
import GameBoard from './game/GameBoard';
import Home from './pages/Home';
import { sound } from './lib/sound';
import PrestigeCelebration from './components/PrestigeCelebration';
import NotificationLayer from './components/Notifications';
import { notifications, useNotifications } from './lib/notifications';

// Pages other than Home and Play load when first opened, so the app starts faster.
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
const Settings = page(() => import('./pages/Settings'));
const Friends = page(() => import('./pages/Friends'));
const ChallengeHistory = page(() => import('./pages/ChallengeHistory'));
const Missions = page(() => import('./pages/Missions'));
const Arcade = page(() => import('./pages/Arcade'));
const ArcadePlay = page(() => import('./game/ArcadePlay'));

/** Whoosh when the page (tab) changes — not on first load. */
function PageSound() {
    const { pathname } = useLocation();
    const first = useRef(true);
    useEffect(() => {
        if (first.current) { first.current = false; return; }
        sound.nav();
    }, [pathname]);
    return null;
}

/** Opening a page counts as seeing the notifications that link to it. */
function SeenOnVisit() {
    const { pathname } = useLocation();
    const { history } = useNotifications();
    useEffect(() => { notifications.markReadForPath(pathname); }, [pathname]);
    // ones that arrive while you're already here: mark read, but still show the pop-up
    useEffect(() => { notifications.markReadForPath(pathname, false); }, [pathname, history]);
    return null;
}

/** Re-mounts the page on navigation so it plays a short enter animation. */
function AnimatedRoutes({ children }: { children: React.ReactNode }) {
    const location = useLocation();
    return (
        <div key={location.pathname} className="page-transition">
            <Suspense fallback={<div className="page-loading" aria-hidden />}>
                <Routes location={location}>{children}</Routes>
            </Suspense>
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
                <Header />
                <PageSound />
                <SeenOnVisit />
                <PrestigeCelebration />
                <NotificationLayer />
                <main className="main">
                    <AnimatedRoutes>
                        <Route path="/" element={<Home />} />
                        <Route path="/play" element={<GameBoard />} />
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
                        <Route path="/settings" element={<Settings />} />
                        <Route path="*" element={<Navigate to="/" replace />} />
                    </AnimatedRoutes>
                </main>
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
