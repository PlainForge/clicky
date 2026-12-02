import { useCallback, useEffect, useRef, useState } from "react";
import { ChevronsUp, PartyPopper } from "lucide-react";
import { useMain } from "../contexts/MainContext";
import { leaderboardService } from "../lib/firebaseService";
import { useScoreSync } from "../lib/useScoreSync";
import { periodKey } from "../lib/periods";
import { sound } from "../lib/sound";
import type { LeaderboardEntry } from "../lib/types";

type Rival = LeaderboardEntry & { rank: number };

/** Show the next player once you're this close: 10% of your score, at least 150 points. */
const closeEnough = (live: number, gap: number) => gap <= Math.max(150, Math.ceil(Math.abs(live) * 0.1));
/** Rivals keep playing too: check again this often */
const REFRESH_MS = 45_000;
const BANNER_MS = 4_000;

interface Passed { id: number; uid: string; name: string; where: string }

/** Tracks the player just above you on one points leaderboard. */
function useRival(period: string, uid: string, admin: boolean, pending: number, onPass: (r: Rival) => void) {
    const [own, setOwn] = useState<number | null>(null);
    const [rival, setRival] = useState<Rival | null>(null);
    const live = own === null ? null : own + pending;
    const liveRef = useRef(live);
    const fetching = useRef(false);

    useEffect(() => { liveRef.current = live; }, [live]);
    useEffect(() => leaderboardService.subscribeOwnScore(period, uid, admin, setOwn), [period, uid, admin]);

    const refresh = useCallback(async () => {
        const score = liveRef.current;
        if (fetching.current || score === null) return;
        fetching.current = true;
        try {
            setRival(await leaderboardService.nextAbove(period, score, uid, admin));
        } catch {
            // offline or no permission: just don't show a rival
        } finally {
            fetching.current = false;
        }
    }, [period, uid, admin]);

    const loaded = own !== null;
    useEffect(() => {
        if (!loaded) return;
        void refresh();
        const t = window.setInterval(() => void refresh(), REFRESH_MS);
        return () => window.clearInterval(t);
    }, [loaded, refresh]);

    // Passed them: celebrate, then look for the next one up
    const passedRef = useRef<string | null>(null);
    useEffect(() => {
        if (live === null || !rival || live <= rival.score) return;
        const key = `${rival.uid}:${rival.score}`;
        if (passedRef.current === key) return;
        passedRef.current = key;
        onPass(rival);
        void refresh();
    }, [live, rival, onPass, refresh]);

    const gap = live !== null && rival ? rival.score - live + 1 : null;
    return { rival, gap, live };
}

/**
 * On the game page: "120 pts to pass Bob" when you're close to the next player on
 * today's or the all-time leaderboard, and a fanfare + banner when you pass them.
 */
export default function RivalTracker() {
    const { userData, isAdmin } = useMain();
    const { pending } = useScoreSync();
    const [passed, setPassed] = useState<Passed | null>(null);
    const bannerId = useRef(0);
    const uid = userData?.uid ?? "";

    const lastSound = useRef(0);
    const announce = useCallback((r: Rival, label: string) => {
        // passing the same player on both boards at once: one fanfare and one banner
        const together = Date.now() - lastSound.current < 1500;
        if (!together) {
            sound.overtake();
            if (navigator.vibrate) navigator.vibrate([20, 40, 20, 40, 60]);
        }
        lastSound.current = Date.now();
        const id = ++bannerId.current;
        const where = `#${r.rank} ${label}`;
        setPassed(p => ({ id, uid: r.uid, name: r.displayName, where: together && p?.uid === r.uid ? `${p.where} · ${where}` : where }));
        window.setTimeout(() => setPassed(p => (p?.id === id ? null : p)), BANNER_MS);
    }, []);
    const onPassToday = useCallback((r: Rival) => announce(r, "today"), [announce]);
    const onPassAll = useCallback((r: Rival) => announce(r, "all time"), [announce]);

    // the day key is fixed for this visit (a new day starts a new board)
    const [today] = useState(() => periodKey("day"));
    const day = useRival(today, uid, isAdmin, pending, onPassToday);
    const all = useRival("all", uid, isAdmin, pending, onPassAll);

    const close = [
        { key: "today", label: "today", r: day },
        { key: "all", label: "all time", r: all },
    ].filter(x => x.r.rival && x.r.gap !== null && x.r.live !== null && x.r.gap > 0 && closeEnough(x.r.live, x.r.gap));
    // same player next on both boards: one row ("#5 today · #3 all time")
    const rows = close.filter((x, i) => close.findIndex(y => y.r.rival!.uid === x.r.rival!.uid) === i).map(x => ({
        ...x,
        label: close.filter(y => y.r.rival!.uid === x.r.rival!.uid).map(y => `#${y.r.rival!.rank} ${y.label}`).join(" · "),
    }));

    if (!uid || (!passed && rows.length === 0)) return null;

    return (
        <div className="rival-strip" aria-live="polite">
            {passed && (
                <div key={passed.id} className="rival-passed">
                    <PartyPopper size={16} />
                    <span>You passed <b>{passed.name}</b>! Now <b>{passed.where}</b></span>
                </div>
            )}
            {!passed && rows.map(x => (
                <div key={x.key} className="rival-chip">
                    <ChevronsUp size={16} className="rival-icon" />
                    <span className="rival-text">
                        <b>{x.r.gap!.toLocaleString()}</b> pts to pass <b className="rival-name">{x.r.rival!.displayName}</b>
                    </span>
                    <span className="rival-rank">{x.label}</span>
                </div>
            ))}
        </div>
    );
}
