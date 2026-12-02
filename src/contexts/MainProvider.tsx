import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import { MainContext } from './MainContext';
import { adminService, authService, challengeService, friendService, missionService, PRESTIGE_AT, rewardsService, scoreQueue, userService } from '../lib/firebaseService';
import { missions } from '../lib/missions';
import { notifications } from '../lib/notifications';
import { presence } from '../lib/presence';
import { challengeEndMs, type Challenge, type Friendship, type UserDoc } from '../lib/types';

export default function MainProvider({ children }: { children: React.ReactNode }) {
    const [user, setUser] = useState<User | null>(null);
    const [authReady, setAuthReady] = useState(false);
    const [userData, setUserData] = useState<UserDoc | null>(null);
    const [isAdmin, setIsAdmin] = useState(false);
    const [challenges, setChallenges] = useState<Challenge[]>([]);
    const [friendships, setFriendships] = useState<Friendship[]>([]);

    useEffect(() => authService.onAuthStateChanged(usr => {
        setUser(usr);
        setAuthReady(true);
        if (!usr) {
            setUserData(null);
            setIsAdmin(false);
            setChallenges([]);
            setFriendships([]);
        }
    }), []);

    // Live user document + admin flag + challenges
    useEffect(() => {
        if (!user) return;
        let unsubUser = () => {};
        let unsubChallenges = () => {};
        let unsubFriends = () => {};
        let cancelled = false;
        userService.ensureUserDoc(user)
            .then(() => {
                if (cancelled) return;
                unsubUser = userService.subscribe(user.uid, setUserData);
                unsubChallenges = challengeService.subscribe(user.uid, setChallenges);
                unsubFriends = friendService.subscribe(user.uid, setFriendships);
                presence.start(user.uid);
            })
            .catch(err => console.error("Could not load user", err));
        userService.isAdmin(user.uid).then(a => { if (!cancelled) setIsAdmin(a); });
        return () => {
            cancelled = true;
            unsubUser();
            unsubChallenges();
            unsubFriends();
        };
    }, [user]);

    // Missions: load progress, save it as it changes, and announce finished missions
    useEffect(() => {
        if (!user) return;
        const uid = user.uid;
        missions.start(
            uid,
            d => missionService.save(uid, d),
            m => notifications.push({
                id: `mission:${m.id}`, kind: "mission", at: Date.now(),
                text: `Mission complete: ${m.title}`, sub: `Collect ${m.reward.toLocaleString()} points`, link: "/missions",
            }),
        );
        const unsub = missionService.subscribe(uid, missions.load);
        return () => { unsub(); missions.stop(); };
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
        // Last year's rewards are paid out automatically the first time an admin opens the app
        rewardsService.autoGrant().catch(err => console.warn("Reward payout failed", err));
    }, [isAdmin, user]);

    const hasUser = !!userData;
    useEffect(() => {
        if (!hasUser) return;
        scoreQueue.start(() => latest.current.userData ? {
            user: latest.current.userData,
            isAdmin: latest.current.isAdmin,
            activeChallenges: latest.current.challenges.filter(c => c.status === "active"),
        } : null, latest.current.userData?.curStreak ?? 0);
        const onHide = () => { if (document.visibilityState === "hidden") scoreQueue.flush(); };
        const onPageHide = () => { scoreQueue.flush(); };
        document.addEventListener("visibilitychange", onHide);
        window.addEventListener("pagehide", onPageHide);
        return () => {
            document.removeEventListener("visibilitychange", onHide);
            window.removeEventListener("pagehide", onPageHide);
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
                const other = c.from === uid ? c.to : c.from;
                if (c.status === "ready" && presence.isOnline(uid) && presence.isOnline(other)) {
                    // both online: start the timer
                    job = challengeService.start(c.id);
                } else if (c.status === "active" && end !== null && Date.now() > end + 1500) {
                    job = challengeService.finish(c.id);
                } else if (c.status === "finished" && c.claimed[uid] === false) {
                    job = challengeService.claim(uid, c);
                } else if (c.status === "aborted" && c.claimed[uid] === false) {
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
    const val = useMemo(() => ({ user, userData, isAdmin, loading, challenges, friendships }), [user, userData, isAdmin, loading, challenges, friendships]);

    return (
        <MainContext.Provider value={val}>
            {children}
        </MainContext.Provider>
    );
}
