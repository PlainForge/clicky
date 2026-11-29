import { useEffect, useRef } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router';
import './App.css';
import { useMain } from './contexts/MainContext';
import Login from './auth/Login';
import Loading from './components/Loading';
import Header from './components/Header';
import GameBoard from './game/GameBoard';
import Leaderboard from './pages/Leaderboard';
import Profile from './pages/Profile';
import Search from './pages/Search';
import Challenges from './pages/Challenges';
import Rewards from './pages/Rewards';
import Shop from './pages/Shop';
import Settings from './pages/Settings';
import { sound } from './lib/sound';
import PrestigeCelebration from './components/PrestigeCelebration';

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

/** Re-mounts the page on navigation so it plays a short enter animation. */
function AnimatedRoutes({ children }: { children: React.ReactNode }) {
    const location = useLocation();
    return (
        <div key={location.pathname} className="page-transition">
            <Routes location={location}>{children}</Routes>
        </div>
    );
}

function App() {
    const { user, loading } = useMain();

    useEffect(() => {
        document.title = "Clicky";
    }, []);

    if (loading) return <Loading />;
    if (!user) return <Login />;

    return (
        <BrowserRouter>
            <div className="app">
                <Header />
                <PageSound />
                <PrestigeCelebration />
                <main className="main">
                    <AnimatedRoutes>
                        <Route path="/" element={<GameBoard />} />
                        <Route path="/leaderboard" element={<Leaderboard />} />
                        <Route path="/u/:uid" element={<Profile />} />
                        <Route path="/search" element={<Search />} />
                        <Route path="/challenges" element={<Challenges />} />
                        <Route path="/rewards" element={<Rewards />} />
                        <Route path="/shop" element={<Shop />} />
                        <Route path="/settings" element={<Settings />} />
                        <Route path="*" element={<Navigate to="/" replace />} />
                    </AnimatedRoutes>
                </main>
            </div>
        </BrowserRouter>
    );
}

export default App;
