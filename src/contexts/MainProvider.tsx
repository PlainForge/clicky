import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import { MainContext } from './MainContext';
import { adminService, authService, challengeService, PRESTIGE_AT, scoreQueue, userService } from '../lib/firebaseService';
import { challengeEndMs, type Challenge, type UserDoc } from '../lib/types';

export default function MainProvider({ children }: { children: React.ReactNode }) {
    const [user, setUser] = useState<User | null>(null);
    const [authReady, setAuthReady] = useState(false);
    const [userData, setUserData] = useState<UserDoc | null>(null);
    const [isAdmin, setIsAdmin] = useState(false);
    const [challenges, setChallenges] = useState<Challenge[]>([]);

    useEffect(() => authService.onAuthStateChanged(usr => {
        setUser(usr);
        setAuthReady(true);
        if (!usr) {
            setUserData(null);
            setIsAdmin(false);
            setChallenges([]);
        }
    }), []);

    // Live user document + admin flag + challenges
    useEffect(() => {
        if (!user) return;
        let unsubUser = () => {};
        let unsubChallenges = () => {};
        let cancelled = false;
        userService.ensureUserDoc(user)
            .then(() => {
                if (cancelled) return;
                unsubUser = userService.subscribe(user.uid, setUserData);
                unsubChallenges = challengeService.subscribe(user.uid, setChallenges);
            })
            .catch(err => console.error("Could not load user", err));
        userService.isAdmin(user.uid).then(a => { if (!cancelled) setIsAdmin(a); });
        return () => {
            cancelled = true;
            unsubUser();
            unsubChallenges();
        };
    }, [user]);

    // Score queue needs the latest user + active challenges
    const latest = useRef<{ userData: UserDoc | null; challenges: Challenge[]; isAdmin: boolean }>({ userData: null, challenges: [], isAdmin: false });
    useEffect(() => {
        latest.current = { userData, challenges, isAdmin };
    }, [userData, challenges, isAdmin]);

    // Admins play on their own leaderboard: remove any old entries from the player boards.
    useEffect(() => {
        if (!isAdmin || !user) return;
        adminService.clearLeaderboards(user.uid, false).catch(() => {});
    }, [isAdmin, user]);

    const hasUser = !!userData;
    useEffect(() => {
        if (!hasUser) return;
        scoreQueue.start(() => latest.current.userData ? {
            user: latest.current.userData,
            isAdmin: latest.current.isAdmin,
            activeChallenges: latest.current.challenges.filter(c => c.status === "active"),
        } : null);
        const onHide = () => { if (document.visibilityState === "hidden") scoreQueue.flush(); };
        document.addEventListener("visibilitychange", onHide);
        return () => {
            document.removeEventListener("visibilitychange", onHide);
            scoreQueue.stop();
        };
    }, [hasUser]);

    // Hitting 1B points automatically prestiges (points reset, prestige +1)
    const prestiging = useRef(false);
    const readyToPrestige = !!userData && userData.points >= PRESTIGE_AT;
    const uidForPrestige = userData?.uid;
    useEffect(() => {
        if (!readyToPrestige || !uidForPrestige || prestiging.current) return;
        prestiging.current = true;
        userService.prestige(uidForPrestige)
            .catch(err => console.warn("Prestige failed", err))
            .finally(() => { setTimeout(() => { prestiging.current = false; }, 3000); });
    }, [readyToPrestige, uidForPrestige, userData?.points]);

    // Automatically finish expired challenges and collect payouts/refunds
    const working = useRef(new Set<string>());
    useEffect(() => {
        if (!user) return;
        const uid = user.uid;
        const settle = () => {
            for (const c of latest.current.challenges) {
                if (working.current.has(c.id)) continue;
                let job: Promise<void> | null = null;
                const end = challengeEndMs(c);
                if (c.status === "active" && end !== null && Date.now() > end + 1500) {
                    job = challengeService.finish(c.id);
                } else if (c.status === "finished" && c.claimed[uid] === false) {
                    job = challengeService.claim(uid, c);
                } else if ((c.status === "declined" || c.status === "cancelled") && c.from === uid && c.claimed[uid] === false) {
                    job = challengeService.claim(uid, c);
                }
                if (!job) continue;
                working.current.add(c.id);
                job.catch(err => console.warn("Challenge settle failed", c.id, err))
                    .finally(() => setTimeout(() => working.current.delete(c.id), 3000));
            }
        };
        settle();
        const t = window.setInterval(settle, 2000);
        return () => window.clearInterval(t);
    }, [user, challenges]);

    const loading = !authReady || (!!user && !userData);
    const val = useMemo(() => ({ user, userData, isAdmin, loading, challenges }), [user, userData, isAdmin, loading, challenges]);

    return (
        <MainContext.Provider value={val}>
            {children}
        </MainContext.Provider>
    );
}
