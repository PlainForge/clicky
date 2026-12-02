import {
    GoogleAuthProvider,
    createUserWithEmailAndPassword,
    onAuthStateChanged,
    sendPasswordResetEmail,
    signInWithEmailAndPassword,
    signInWithPopup,
    signOut,
    updateProfile,
    type User,
} from "firebase/auth";
import {
    arrayUnion,
    collection,
    deleteDoc,
    deleteField,
    doc,
    getCountFromServer,
    getDoc,
    getDocs,
    increment,
    limit,
    onSnapshot,
    orderBy,
    query,
    runTransaction,
    serverTimestamp,
    setDoc,
    updateDoc,
    where,
    writeBatch,
    type DocumentData,
} from "firebase/firestore";
import { getDownloadURL, ref, uploadBytes } from "firebase/storage";
import { auth, db, storage } from "./firebase";
import {
    normalizeUser,
    type ArcadeRun,
    type Challenge,
    type Friendship,
    type LeaderboardEntry,
    type Ping,
    type RewardBoard,
    type RewardsDoc,
    type RewardTier,
    type UserDoc,
} from "./types";
import { presence } from "./presence";
import { ARCADE_COUNTDOWN, ARCADE_MAX_BET, ARCADE_MIN_BET, arcadeGame } from "./arcade";
import { currentPeriodKeys } from "./periods";
import { SHOP_BORDERS } from "./borders";
import { DEFAULT_ITEM, findItem, type DotDesign, type Slot } from "./cosmetics";
import { MULTI_SLOTS, POWERUPS, POWERUP_SECONDS, powerupMsLeft, type PowerupId } from "./shop";

export const MAX_NAME = 30;
/** Reaching this many points triggers a prestige: points drop by this amount and prestige goes up by 1. */
export const PRESTIGE_AT = 1_000_000_000;
/** Cost to switch to a new profile icon. Must match iconUpdate() in firestore.rules. */
export const ICON_PRICE = 10;
export const MAX_ABOUT = 200;
/** Challenges last at most this long. Must match validNewChallenge() in firestore.rules. */
export const MAX_CHALLENGE_MINUTES = 5;
/** Players need this many clicks before they show on the accuracy leaderboard. Must match firestore.rules. */
export const ACCURACY_MIN_CLICKS = 100;
/** Most friends whose stats can be followed on the game page. Must match firestore.rules. */
export const MAX_FOLLOWING = 5;

/** Accuracy in basis points (0-10000), as stored on the user doc. Keep in sync with firestore.rules. */
export function accuracyBp(hitClicks: number, totalClicks: number): number {
    return totalClicks >= ACCURACY_MIN_CLICKS ? Math.trunc((hitClicks * 10000) / totalClicks) : 0;
}

/* ------------------------------------------------------------------ */
/* Auth                                                                */
/* ------------------------------------------------------------------ */

const ensuring = new Map<string, Promise<void>>();

export const authService = {
    async signInWithGoogle() {
        const result = await signInWithPopup(auth, new GoogleAuthProvider());
        await userService.ensureUserDoc(result.user);
        return result.user;
    },

    async signInWithEmail(email: string, password: string) {
        const result = await signInWithEmailAndPassword(auth, email, password);
        await userService.ensureUserDoc(result.user);
        return result.user;
    },

    async signUpWithEmail(email: string, password: string, displayName: string) {
        const result = await createUserWithEmailAndPassword(auth, email, password);
        const name = displayName.trim().slice(0, MAX_NAME) || "Player";
        await updateProfile(result.user, { displayName: name });
        await userService.ensureUserDoc(result.user);
        // The doc may have been created by the auth listener before the name was set.
        await userService.updateProfileFields(result.user.uid, { displayName: name });
        return result.user;
    },

    async resetPassword(email: string) {
        await sendPasswordResetEmail(auth, email);
    },

    async logout() {
        await presence.stop().catch(() => {});
        await signOut(auth);
    },

    onAuthStateChanged(callback: (user: User | null) => void) {
        return onAuthStateChanged(auth, callback);
    },
};

/* ------------------------------------------------------------------ */
/* Users                                                               */
/* ------------------------------------------------------------------ */

export interface ProfileFields {
    displayName?: string;
    avatarUrl?: string;
    avatarIcon?: string;
    border?: string;
    about?: string;
}

export const userService = {
    /** Creates the user doc on first login, and back-fills profile fields on old docs. */
    ensureUserDoc(user: User): Promise<void> {
        const existing = ensuring.get(user.uid);
        if (existing) return existing;
        const p = (async () => {
            const refDoc = doc(db, "users", user.uid);
            const snap = await getDoc(refDoc);
            if (!snap.exists()) {
                const name = (user.displayName || user.email?.split("@")[0] || "Player").slice(0, MAX_NAME);
                await setDoc(refDoc, {
                    displayName: name,
                    displayNameLower: name.toLowerCase(),
                    avatarUrl: user.photoURL || "",
                    border: "none",
                    about: "",
                    points: 0,
                    score: 0,
                    hitClicks: 0,
                    totalClicks: 0,
                    challengeWins: 0,
                    challengeLosses: 0,
                    winnings: [],
                    createdAt: serverTimestamp(),
                });
                return;
            }
            const d = snap.data();
            if (typeof d.displayNameLower !== "string" || typeof d.border !== "string" || typeof d.about !== "string") {
                const name = (typeof d.displayName === "string" && d.displayName) ? d.displayName.slice(0, MAX_NAME) : "Player";
                await updateDoc(refDoc, {
                    displayName: name,
                    displayNameLower: name.toLowerCase(),
                    border: typeof d.border === "string" ? d.border : "none",
                    about: typeof d.about === "string" ? d.about : "",
                    avatarUrl: typeof d.avatarUrl === "string" ? d.avatarUrl : (user.photoURL || ""),
                });
            }
        })();
        ensuring.set(user.uid, p);
        p.catch(() => ensuring.delete(user.uid));
        return p;
    },

    subscribe(uid: string, cb: (u: UserDoc | null) => void) {
        return onSnapshot(doc(db, "users", uid), snap => {
            // "estimate" fills in server timestamps (e.g. power-up start) right away
            cb(snap.exists() ? normalizeUser(uid, snap.data({ serverTimestamps: "estimate" })) : null);
        });
    },

    async get(uid: string): Promise<UserDoc | null> {
        const snap = await getDoc(doc(db, "users", uid));
        return snap.exists() ? normalizeUser(uid, snap.data()) : null;
    },

    async updateProfileFields(uid: string, fields: ProfileFields) {
        const data: DocumentData = {};
        if (fields.displayName !== undefined) {
            const name = fields.displayName.trim().slice(0, MAX_NAME);
            if (!name) throw new Error("Display name can't be empty.");
            data.displayName = name;
            data.displayNameLower = name.toLowerCase();
        }
        if (fields.about !== undefined) data.about = fields.about.slice(0, MAX_ABOUT);
        if (fields.border !== undefined) data.border = fields.border;
        if (fields.avatarUrl !== undefined) data.avatarUrl = fields.avatarUrl;
        if (fields.avatarIcon !== undefined) data.avatarIcon = fields.avatarIcon.slice(0, 40);
        await updateDoc(doc(db, "users", uid), data);
    },

    /** Resizes the image to a 256px square and uploads it. Returns the download URL. */
    async uploadAvatar(uid: string, file: File): Promise<string> {
        const blob = await resizeImage(file, { width: 256, height: 256 });
        const r = ref(storage, `avatars/${uid}/avatar.jpg`);
        await uploadBytes(r, blob, { contentType: "image/jpeg" });
        // cache-bust so the new image shows immediately
        return `${await getDownloadURL(r)}&v=${Date.now()}`;
    },

    /** Admin = a doc at admins/{uid}, or `isAdmin: true` on the user's doc. */
    /** Points reached PRESTIGE_AT: reset them and gain a prestige level. */
    async prestige(uid: string) {
        await updateDoc(doc(db, "users", uid), {
            points: increment(-PRESTIGE_AT),
            prestige: increment(1),
            lastPrestigeAt: serverTimestamp(),
        });
    },

    /** Pick a profile icon. A new icon costs ICON_PRICE points; going back to your current one is free. */
    async setAvatarIcon(user: UserDoc, value: string) {
        const ref = doc(db, "users", user.uid);
        if (value === user.avatarIcon) {
            await updateDoc(ref, { avatarUrl: "" });
            return;
        }
        if (user.points < ICON_PRICE) throw new Error(`Changing your icon costs ${ICON_PRICE} points.`);
        await updateDoc(ref, { avatarIcon: value.slice(0, 40), avatarUrl: "", points: increment(-ICON_PRICE) });
    },

    /** Follow (or stop following) a friend's stats on the game page. */
    async setFollowing(uid: string, list: string[]) {
        await updateDoc(doc(db, "users", uid), { following: [...new Set(list)].slice(0, MAX_FOLLOWING) });
    },

    async isAdmin(uid: string): Promise<boolean> {
        try {
            const [adminDoc, userDoc] = await Promise.all([getDoc(doc(db, "admins", uid)), getDoc(doc(db, "users", uid))]);
            return adminDoc.exists() || userDoc.data()?.isAdmin === true;
        } catch {
            return false;
        }
    },

    /** Search by display name prefix, or by exact user id. */
    async search(text: string): Promise<UserDoc[]> {
        const q = text.trim();
        if (!q) return [];
        const results = new Map<string, UserDoc>();
        if (/^[A-Za-z0-9]{20,}$/.test(q)) {
            const byId = await this.get(q);
            if (byId) results.set(byId.uid, byId);
        }
        const lower = q.toLowerCase();
        const snap = await getDocs(query(
            collection(db, "users"),
            where("displayNameLower", ">=", lower),
            where("displayNameLower", "<=", lower + ""),
            orderBy("displayNameLower"),
            limit(20),
        ));
        snap.forEach(d => results.set(d.id, normalizeUser(d.id, d.data())));
        return [...results.values()];
    },
};

/**
 * Resize an image in the browser.
 * With width+height it crops to fill that box; with maxSide it scales down keeping the shape.
 */
async function resizeImage(
    file: File,
    opts: { width?: number; height?: number; maxSide?: number; type?: "image/jpeg" | "image/png" },
): Promise<Blob> {
    const bitmap = await createImageBitmap(file);
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d")!;
    if (opts.width && opts.height) {
        canvas.width = opts.width;
        canvas.height = opts.height;
        const s = Math.min(bitmap.width, bitmap.height);
        ctx.drawImage(bitmap, (bitmap.width - s) / 2, (bitmap.height - s) / 2, s, s, 0, 0, opts.width, opts.height);
    } else {
        const max = opts.maxSide ?? 1600;
        const scale = Math.min(1, max / Math.max(bitmap.width, bitmap.height));
        canvas.width = Math.round(bitmap.width * scale);
        canvas.height = Math.round(bitmap.height * scale);
        ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    }
    const type = opts.type ?? "image/jpeg";
    return new Promise((resolve, reject) =>
        canvas.toBlob(b => (b ? resolve(b) : reject(new Error("Could not process image"))), type, 0.85));
}

/* ------------------------------------------------------------------ */
/* Shop                                                                */
/* ------------------------------------------------------------------ */

export const shopService = {
    async buyBorder(user: UserDoc, borderId: string) {
        const b = SHOP_BORDERS.find(x => x.id === borderId);
        if (!b || b.price === undefined) throw new Error("That border isn't for sale.");
        if (user.ownedBorders.includes(b.id)) throw new Error("You already own this border.");
        if (user.points < b.price) throw new Error("Not enough points.");
        await updateDoc(doc(db, "users", user.uid), {
            points: increment(-b.price),
            ownedBorders: arrayUnion(b.id),
            lastPurchase: b.id,
        });
    },

    /** Buy one minute of a power-up. If it's already running, the minute is added on. */
    async buyPowerup(user: UserDoc, id: PowerupId) {
        const def = POWERUPS.find(p => p.id === id);
        if (!def) throw new Error("Unknown power-up.");
        if (user.points < def.price) throw new Error("Not enough points.");
        const ref = doc(db, "users", user.uid);
        if (id === "multi") {
            // each extra dot has its own slot and timer; at most 4 extra (5 white dots)
            const now = Date.now();
            const free = MULTI_SLOTS.find(k => {
                const p = user.powerups[k];
                return !p?.start || p.start.toMillis() + p.seconds * 1000 < now;
            });
            if (!free) throw new Error("You already have the most white dots (5).");
            await updateDoc(ref, {
                points: increment(-def.price),
                [`powerups.${free}`]: { start: serverTimestamp(), seconds: POWERUP_SECONDS },
                lastPurchase: free,
            });
            return;
        }
        const current = user.powerups[id];
        const restart = () => updateDoc(ref, {
            points: increment(-def.price),
            [`powerups.${id}`]: { start: serverTimestamp(), seconds: POWERUP_SECONDS },
            lastPurchase: id,
        });
        // Still running (with a little margin for clock differences)? Extend it.
        if (current?.start && powerupMsLeft(user, id) > 2000) {
            try {
                await updateDoc(ref, {
                    points: increment(-def.price),
                    [`powerups.${id}`]: { start: current.start, seconds: current.seconds + POWERUP_SECONDS },
                    lastPurchase: id,
                });
                return;
            } catch {
                // it ran out on the server just before we bought; start a fresh minute instead
            }
        }
        await restart();
    },
};

/* ------------------------------------------------------------------ */
/* Cosmetics (cursors, dots, red dots, backgrounds)                    */
/* ------------------------------------------------------------------ */

const UPLOAD_FORMAT: Record<Slot, { opts: Parameters<typeof resizeImage>[1]; ext: string }> = {
    // browsers only show cursors up to ~128px; 32px is the standard size
    cursor: { opts: { width: 32, height: 32, type: "image/png" }, ext: "png" },
    dot: { opts: { width: 256, height: 256, type: "image/png" }, ext: "png" },
    red: { opts: { width: 256, height: 256, type: "image/png" }, ext: "png" },
    bg: { opts: { maxSide: 1600, type: "image/jpeg" }, ext: "jpg" },
    banner: { opts: { maxSide: 1500, type: "image/jpeg" }, ext: "jpg" },
};

export const cosmeticService = {
    async buy(user: UserDoc, id: string) {
        const it = findItem(id);
        if (!it || it.price <= 0) throw new Error("That item isn't for sale.");
        if (user.ownedItems.includes(id)) throw new Error("You already own this.");
        if (user.points < it.price) throw new Error("Not enough points.");
        await updateDoc(doc(db, "users", user.uid), {
            points: increment(-it.price),
            ownedItems: arrayUnion(id),
            lastPurchase: id,
        });
    },

    async equip(uid: string, slot: Slot, id: string) {
        await updateDoc(doc(db, "users", uid), { [`equipped.${slot}`]: id || DEFAULT_ITEM[slot] });
    },

    /** Save a dot design and wear it. */
    async saveDesign(uid: string, slot: "dot" | "red", design: DotDesign) {
        await updateDoc(doc(db, "users", uid), {
            [`custom.${slot}`]: design,
            [`equipped.${slot}`]: `${slot}:custom`,
        });
    },

    /** Upload an image for an "upload" item and wear it. */
    async upload(uid: string, slot: Slot, file: File) {
        if (!file.type.startsWith("image/")) throw new Error("Please choose an image.");
        const { opts, ext } = UPLOAD_FORMAT[slot];
        const blob = await resizeImage(file, opts);
        const r = ref(storage, `cosmetics/${uid}/${slot}.${ext}`);
        await uploadBytes(r, blob, { contentType: opts.type });
        const url = `${await getDownloadURL(r)}&v=${Date.now()}`;
        await updateDoc(doc(db, "users", uid), {
            [`custom.${slot}Url`]: url,
            [`equipped.${slot}`]: `${slot}:upload`,
        });
    },
};

/* ------------------------------------------------------------------ */
/* Admin tools                                                         */
/* ------------------------------------------------------------------ */

export interface StatFields {
    points: number;
    score: number;
    hitClicks: number;
    totalClicks: number;
    prestige: number;
}

let adminCache: { at: number; list: Promise<Set<string>> } | null = null;

export const adminService = {
    /** Overwrite a user's stats. The all-time leaderboard entry follows the lifetime score. */
    async setStats(user: UserDoc, stats: StatFields, targetIsAdmin = false) {
        for (const [k, v] of Object.entries(stats)) {
            if (!Number.isInteger(v) || v < 0) throw new Error(`${k} must be a whole number of 0 or more.`);
        }
        if (stats.hitClicks > stats.totalClicks) throw new Error("Dots hit can't be more than total clicks.");
        const batch = writeBatch(db);
        batch.update(doc(db, "users", user.uid), { ...stats, accuracy: accuracyBp(stats.hitClicks, stats.totalClicks) });
        if (stats.score !== user.score) {
            batch.set(doc(db, boardName(targetIsAdmin), "all", "entries", user.uid), {
                score: stats.score,
                displayName: user.displayName,
                avatarUrl: user.avatarUrl,
                avatarIcon: user.avatarIcon,
                border: user.border,
                updatedAt: serverTimestamp(),
            }, { merge: true });
        }
        await batch.commit();
    },

    /** Every admin's uid (admins/{uid} docs + users with isAdmin: true). Cached for 5 minutes. */
    listAdmins(): Promise<Set<string>> {
        if (adminCache && adminCache.at > Date.now() - 5 * 60_000) return adminCache.list;
        const list = (async () => {
            const [a, b] = await Promise.all([
                getDocs(collection(db, "admins")),
                getDocs(query(collection(db, "users"), where("isAdmin", "==", true))),
            ]);
            return new Set([...a.docs.map(d => d.id), ...b.docs.map(d => d.id)]);
        })();
        adminCache = { at: Date.now(), list };
        list.catch(() => { adminCache = null; });
        return list;
    },

    /** Remove the user from the all-time, this year, this month and today leaderboards. */
    async clearLeaderboards(uid: string, admin = false) {
        const batch = writeBatch(db);
        for (const key of currentPeriodKeys()) batch.delete(doc(db, boardName(admin), key, "entries", uid));
        await batch.commit();
    },
};

/* ------------------------------------------------------------------ */
/* Leaderboards                                                        */
/* ------------------------------------------------------------------ */

/** Admins have their own leaderboards so they never compete with (or win rewards from) players. */
export const boardName = (admin: boolean) => (admin ? "adminLeaderboards" : "leaderboards");
/** Longest-streak leaderboards (separate from points). Entries store `best`. */
export const streakBoardName = (admin: boolean) => (admin ? "adminStreakBoards" : "streakBoards");

export type BoardKind = "points" | "streak" | "wins" | "accuracy" | "prestige";
/** Boards ranked straight from the users collection (all time only) */
const USER_FIELD: Partial<Record<BoardKind, string>> = { wins: "challengeWins", accuracy: "accuracy", prestige: "prestige" };
export const isUserBoard = (kind: BoardKind) => kind in USER_FIELD;
const boardCol = (kind: BoardKind, admin: boolean) => (kind === "streak" ? streakBoardName(admin) : boardName(admin));
const boardField = (kind: BoardKind) => (kind === "streak" ? "best" : "score");
const entriesCol = (period: string, admin = false, kind: BoardKind = "points") =>
    collection(db, boardCol(kind, admin), period, "entries");

export const leaderboardService = {
    /**
     * Top entries. `score` holds the board's value: points, best streak, wins,
     * accuracy (basis points) or prestige. Wins/accuracy/prestige are all-time only.
     */
    async top(period: string, n = 100, admin = false, kind: BoardKind = "points"): Promise<LeaderboardEntry[]> {
        const userField = USER_FIELD[kind];
        if (userField) {
            const admins = await adminService.listAdmins();
            const snap = await getDocs(query(
                collection(db, "users"),
                where(userField, ">", 0),
                orderBy(userField, "desc"),
                limit(n + admins.size),
            ));
            return snap.docs
                .filter(d => admins.has(d.id) === admin)
                .slice(0, n)
                .map(d => {
                    const u = normalizeUser(d.id, d.data());
                    return { uid: u.uid, score: Number(d.data()[userField] ?? 0), displayName: u.displayName, avatarUrl: u.avatarUrl, avatarIcon: u.avatarIcon, border: u.border };
                });
        }
        const field = boardField(kind);
        const snap = await getDocs(query(entriesCol(period, admin, kind), orderBy(field, "desc"), limit(n)));
        return snap.docs.map(d => {
            const x = d.data();
            return {
                uid: d.id,
                score: x[field] ?? 0,
                displayName: x.displayName ?? "Player",
                avatarUrl: x.avatarUrl ?? "",
                avatarIcon: x.avatarIcon ?? "",
                border: x.border ?? "none",
            };
        });
    },

    /** Live points of one player on a points board (0 when they have no entry yet). */
    subscribeOwnScore(period: string, uid: string, admin: boolean, cb: (score: number) => void) {
        return onSnapshot(
            doc(db, boardName(admin), period, "entries", uid),
            s => cb(s.exists() ? Number(s.data().score ?? 0) : 0),
            () => cb(0),
        );
    },

    /** The player just above `score` on a points board, with their rank. */
    async nextAbove(period: string, score: number, uid: string, admin: boolean): Promise<(LeaderboardEntry & { rank: number }) | null> {
        const col = entriesCol(period, admin);
        const snap = await getDocs(query(col, where("score", ">", score), orderBy("score", "asc"), limit(3)));
        const d = snap.docs.find(x => x.id !== uid);
        if (!d) return null;
        const x = d.data();
        const s = Number(x.score ?? 0);
        const higher = await getCountFromServer(query(col, where("score", ">", s)));
        return {
            uid: d.id, score: s, rank: higher.data().count + 1,
            displayName: x.displayName ?? "Player", avatarUrl: x.avatarUrl ?? "", avatarIcon: x.avatarIcon ?? "", border: x.border ?? "none",
        };
    },

    /** Returns { rank, score } for a user in a period, or null if they have no entry. */
    async rankOf(period: string, uid: string, admin = false, kind: BoardKind = "points"): Promise<{ rank: number; score: number } | null> {
        const userField = USER_FIELD[kind];
        if (userField) {
            const u = await getDoc(doc(db, "users", uid));
            const score = Number(u.data()?.[userField] ?? 0);
            if (!u.exists() || score <= 0) return null;
            const [higher, admins] = await Promise.all([
                getCountFromServer(query(collection(db, "users"), where(userField, ">", score))),
                adminService.listAdmins(),
            ]);
            // the count includes both groups; take out the admins above this player (or keep only them)
            const adminScores = await Promise.all([...admins].map(a => getDoc(doc(db, "users", a)).then(x => Number(x.data()?.[userField] ?? 0)).catch(() => 0)));
            const adminsAbove = adminScores.filter(v => v > score).length;
            const count = higher.data().count;
            return { rank: (admin ? adminsAbove : count - adminsAbove) + 1, score };
        }
        const field = boardField(kind);
        const snap = await getDoc(doc(db, boardCol(kind, admin), period, "entries", uid));
        if (!snap.exists()) return null;
        const score = snap.data()[field] ?? 0;
        const higher = await getCountFromServer(query(entriesCol(period, admin, kind), where(field, ">", score)));
        return { rank: higher.data().count + 1, score };
    },
};

/* ------------------------------------------------------------------ */
/* Score sync — batches clicks and writes them every few seconds       */
/* ------------------------------------------------------------------ */

const FLUSH_INTERVAL = 3000;
const MAX_HITS_PER_WRITE = 40;   // rules allow 60
const MAX_REDS_PER_WRITE = 15;   // rules allow 20
const MAX_CLICKS_PER_WRITE = 150; // rules allow 200

interface ScoreContext {
    user: UserDoc;
    isAdmin: boolean;
    activeChallenges: Challenge[];
}

export interface ScoreSyncState {
    /** Points (can be negative) clicked but not yet sent to Firestore */
    pending: number;
    /** Last save error, or null when saving works */
    error: string | null;
}

export const scoreQueue = (() => {
    let hits: number[] = [];
    /** Golden dots caught (points each); the rules allow one per write, a minute apart */
    let golds: number[] = [];
    let reds: number[] = [];
    let misses = 0;
    /** Points lost for missing many times in a row */
    let penalties: number[] = [];
    let inFlight = false;
    let lastDone = 0;
    let skipChallenges = false;
    let failures = 0;
    // Streaks: `cur` is the current run of white-dot hits, `runMax` the best run since
    // the last saved write. The rules check a saved streak never exceeds the saved
    // current streak plus the hits in the same write.
    let cur = 0;
    let runMax = 0;
    let streakDesync = false;
    /** Best streak already on each period board, keyed "admin:period" */
    const periodBest = new Map<string, number>();
    const loadingBest = new Set<string>();
    let getContext: (() => ScoreContext | null) | null = null;
    let timer: number | null = null;
    let state: ScoreSyncState = { pending: 0, error: null };
    const listeners = new Set<() => void>();

    const sum = (a: number[]) => a.reduce((x, y) => x + y, 0);
    function notify(error: string | null = state.error) {
        state = { pending: sum(hits) + sum(golds) - sum(reds) - sum(penalties), error };
        listeners.forEach(l => l());
    }

    async function flush() {
        const ctx = getContext?.();
        if (!ctx || inFlight) return;
        if (hits.length === 0 && golds.length === 0 && reds.length === 0 && misses === 0 && penalties.length === 0) return;
        // Rules require 2s between writes (server time). Counting from when the
        // previous write *finished* keeps us safely past that regardless of latency.
        if (Date.now() - lastDone < FLUSH_INTERVAL) return;

        const takeHits = hits.slice(0, MAX_HITS_PER_WRITE);
        const takeGolds = golds.slice(0, 1);
        const takeReds = reds.slice(0, MAX_REDS_PER_WRITE);
        const allHits = takeHits.length + takeGolds.length;
        const takeMisses = Math.min(misses, MAX_CLICKS_PER_WRITE - allHits - takeReds.length);
        const takePenalties = penalties;
        penalties = [];
        const pts = sum(takeHits) + sum(takeGolds) - sum(takeReds) - sum(takePenalties);
        hits = hits.slice(takeHits.length);
        golds = golds.slice(takeGolds.length);
        reds = reds.slice(takeReds.length);
        misses -= takeMisses;

        // Streaks are only saved when this write contains every click so far
        // (otherwise the hit order between writes is unknown).
        const drained = hits.length === 0 && golds.length === 0 && reds.length === 0 && misses === 0;
        let streakOut: { cur: number; best: number } | null = null;
        if (drained) {
            if (streakDesync) {
                // start counting again from a clean slate
                cur = 0; runMax = 0; streakDesync = false;
                streakOut = { cur: 0, best: 0 };
            } else {
                streakOut = { cur, best: runMax };
            }
        } else {
            streakDesync = true;
        }
        const takenRunMax = runMax;
        if (streakOut) runMax = cur;

        inFlight = true;
        const { user } = ctx;
        const streakWrites: string[] = [];
        try {
            const batch = writeBatch(db);
            const userUpdate: DocumentData = {
                points: increment(pts),
                score: increment(pts),
                hitClicks: increment(allHits),
                totalClicks: increment(allHits + takeReds.length + takeMisses),
                lastPlayAt: serverTimestamp(),
            };
            if (takeReds.length) userUpdate.redHits = increment(takeReds.length);
            if (takeGolds.length) {
                userUpdate.goldHits = increment(takeGolds.length);
                userUpdate.lastGoldAt = serverTimestamp();
            }
            // accuracy leaderboard: the rules check this matches the new click totals
            userUpdate.accuracy = accuracyBp(
                user.hitClicks + allHits,
                user.totalClicks + allHits + takeReds.length + takeMisses,
            );
            if (streakOut) {
                userUpdate.curStreak = streakOut.cur;
                if (streakOut.best > user.bestStreak) userUpdate.bestStreak = streakOut.best;
                if (streakOut.best > 0) {
                    for (const key of currentPeriodKeys()) {
                        const mapKey = `${ctx.isAdmin}:${key}`;
                        const known = periodBest.get(mapKey);
                        if (known === undefined) { void loadBest(user.uid, ctx.isAdmin, key); continue; }
                        if (streakOut.best <= known) continue;
                        batch.set(doc(db, streakBoardName(ctx.isAdmin), key, "entries", user.uid), {
                            best: streakOut.best,
                            displayName: user.displayName,
                            avatarUrl: user.avatarUrl,
                            avatarIcon: user.avatarIcon,
                            border: user.border,
                            updatedAt: serverTimestamp(),
                        });
                        streakWrites.push(mapKey);
                    }
                }
            }
            batch.update(doc(db, "users", user.uid), userUpdate);
            if (pts !== 0) {
                for (const key of currentPeriodKeys()) {
                    batch.set(doc(db, boardName(ctx.isAdmin), key, "entries", user.uid), {
                        score: increment(pts),
                        displayName: user.displayName,
                        avatarUrl: user.avatarUrl,
                        avatarIcon: user.avatarIcon,
                        border: user.border,
                        updatedAt: serverTimestamp(),
                    }, { merge: true });
                }
                if (!skipChallenges) {
                    const now = Date.now();
                    for (const c of ctx.activeChallenges) {
                        const start = c.startAt?.toMillis();
                        if (!start) continue;
                        const end = start + c.durationMinutes * 60_000;
                        if (now < start || now > end - 3000) continue;
                        batch.update(doc(db, "challenges", c.id), { [`scores.${user.uid}`]: increment(pts) });
                    }
                }
            }
            const committed = batch.commit();
            // Firestore applies the write to the local snapshot right away, so these
            // points move from "pending" into userData without waiting for the server.
            notify();
            await committed;
            skipChallenges = false;
            failures = 0;
            if (streakOut) for (const k of streakWrites) periodBest.set(k, streakOut.best);
            notify(null);
        } catch (err) {
            console.warn("Score sync failed, will retry", err);
            // put it back and retry without challenge writes (a challenge may have just ended)
            failures++;
            // After repeated failures, drop any 2x bonus (it may have expired before saving)
            hits = [...(failures >= 3 ? takeHits.map(h => Math.min(h, 5)) : takeHits), ...hits];
            golds = [...takeGolds, ...golds];
            reds = [...takeReds, ...reds];
            penalties = [...takePenalties, ...penalties];
            misses += takeMisses;
            skipChallenges = true;
            // keep the best run for next time, but resync streak counting
            runMax = Math.max(runMax, takenRunMax);
            streakDesync = true;
            notify(friendlyError(err));
        } finally {
            inFlight = false;
            lastDone = Date.now();
        }
    }

    /** Read the player's current best on a streak board (once per period). */
    async function loadBest(uid: string, admin: boolean, key: string) {
        const mapKey = `${admin}:${key}`;
        if (loadingBest.has(mapKey) || periodBest.has(mapKey)) return;
        loadingBest.add(mapKey);
        try {
            const snap = await getDoc(doc(db, streakBoardName(admin), key, "entries", uid));
            periodBest.set(mapKey, snap.exists() ? (snap.data().best ?? 0) : 0);
        } catch {
            // try again on a later write
        } finally {
            loadingBest.delete(mapKey);
        }
    }

    return {
        /** `savedStreak` continues the streak saved on the account (e.g. after a reload). */
        start(ctx: () => ScoreContext | null, savedStreak = 0) {
            if (getContext === null) {
                cur = Math.max(0, savedStreak);
                runMax = cur;
            }
            getContext = ctx;
            if (timer === null) timer = window.setInterval(flush, 500);
        },
        /** The live streak (null before the queue has started). */
        currentStreak(): number | null { return getContext ? cur : null; },
        stop() {
            if (timer !== null) window.clearInterval(timer);
            timer = null;
            getContext = null;
            hits = [];
            golds = [];
            reds = [];
            misses = 0;
            penalties = [];
            cur = 0;
            runMax = 0;
            periodBest.clear();
            notify(null);
        },
        addHit(points: number) {
            hits.push(points);
            cur++;
            runMax = Math.max(runMax, cur);
            notify();
        },
        /** Caught a golden dot worth `points` (100–1000). Counts as a hit for streaks. */
        addGold(points: number) {
            golds.push(points);
            cur++;
            runMax = Math.max(runMax, cur);
            notify();
        },
        /** Clicked a red dot: `penalty` points are taken away. Breaks the streak. */
        addRed(penalty: number) { reds.push(penalty); cur = 0; notify(); },
        /** Missed: breaks the streak. */
        addMiss() { misses++; cur = 0; },
        /** Lose points for missing many times in a row (call alongside addMiss). */
        addMissPenalty(points: number) { if (points > 0) { penalties.push(points); notify(); } },
        pendingPoints() { return state.pending; },
        subscribe(l: () => void) { listeners.add(l); return () => { listeners.delete(l); }; },
        getState() { return state; },
        flush,
    };
})();

/* ------------------------------------------------------------------ */
/* Rewards                                                             */
/* ------------------------------------------------------------------ */

export const REWARD_BOARDS: RewardBoard[] = ["points", "streak", "wins", "accuracy", "prestige"];
/** The top this many on every leaderboard get REWARD_POINTS when the year's rewards are paid out. */
export const REWARD_TOP = 50;
export const REWARD_POINTS = 1000;

const emptyBoards = (): Record<RewardBoard, RewardTier[]> => ({ points: [], streak: [], wins: [], accuracy: [], prestige: [] });

/** Which period a reward board ranks: points/streak use that year's board, the rest are all-time. */
export const rewardPeriod = (year: number, board: RewardBoard) => (board === "points" || board === "streak" ? `y${year}` : "all");

/** The (non-admin) players who placed on a board for a year. */
async function rewardRanking(year: number, board: RewardBoard, n: number): Promise<LeaderboardEntry[]> {
    const raw = await leaderboardService.top(rewardPeriod(year, board), n + 20, false, board);
    const admins = await adminService.listAdmins();
    return raw.filter(e => !admins.has(e.uid)).slice(0, n);
}

export const rewardsService = {
    async get(year: number): Promise<RewardsDoc> {
        const snap = await getDoc(doc(db, "rewards", String(year)));
        const out: RewardsDoc = { boards: emptyBoards(), granted: {} };
        if (!snap.exists()) return out;
        const d = snap.data();
        for (const b of REWARD_BOARDS) out.boards[b] = (d.boards?.[b] ?? []) as RewardTier[];
        // older docs: one list of tiers for the points board
        if (!d.boards?.points && Array.isArray(d.tiers)) out.boards.points = d.tiers as RewardTier[];
        out.granted = { ...(d.granted ?? {}) };
        if (!out.granted.points && d.grantedAt) out.granted.points = d.grantedAt;
        return out;
    },

    async save(year: number, board: RewardBoard, tiers: RewardTier[]) {
        await setDoc(doc(db, "rewards", String(year)), { boards: { [board]: tiers } }, { merge: true });
    },

    /**
     * Admin only: pay out a board's rewards for a year. The top REWARD_TOP players get
     * REWARD_POINTS each, plus any custom prize for their rank (added to their winnings).
     * Returns the number of players paid, or -1 if it was already paid out (unless `force`).
     */
    async grant(year: number, board: RewardBoard, tiers: RewardTier[], force = false): Promise<number> {
        const rewardsRef = doc(db, "rewards", String(year));
        // Claim the payout first so two admins can't pay it twice
        const claimed = await runTransaction(db, async tx => {
            const snap = await tx.get(rewardsRef);
            const d = snap.data() ?? {};
            const already = d.granted?.[board] || (board === "points" && !d.granted?.points && d.grantedAt);
            if (already && !force) return false;
            tx.set(rewardsRef, { granted: { [board]: serverTimestamp() } }, { merge: true });
            return true;
        });
        if (!claimed) return -1;
        try {
            const maxTier = Math.max(0, ...tiers.map(t => t.toRank));
            const top = await rewardRanking(year, board, Math.max(REWARD_TOP, maxTier));
            const batch = writeBatch(db);
            let count = 0;
            top.forEach((entry, i) => {
                const rank = i + 1;
                const tier = tiers.find(t => rank >= t.fromRank && rank <= t.toRank);
                const points = rank <= REWARD_TOP ? REWARD_POINTS : 0;
                if (!tier && !points) return;
                const update: DocumentData = {
                    winnings: arrayUnion({ year, rank, board, title: tier?.title ?? `Top ${REWARD_TOP}`, points }),
                };
                if (points) update.points = increment(points);
                batch.update(doc(db, "users", entry.uid), update);
                count++;
            });
            await batch.commit();
            return count;
        } catch (err) {
            await setDoc(rewardsRef, { granted: { [board]: deleteField() } }, { merge: true }).catch(() => {});
            throw err;
        }
    },

    /** Admin only: pay out every board for last year that hasn't been paid yet. */
    async autoGrant(): Promise<void> {
        const year = new Date().getUTCFullYear() - 1;
        const current = await rewardsService.get(year);
        for (const b of REWARD_BOARDS) {
            if (current.granted[b]) continue;
            try {
                await rewardsService.grant(year, b, current.boards[b]);
            } catch (err) {
                console.warn("Automatic reward payout failed", year, b, err);
            }
        }
    },
};

/* ------------------------------------------------------------------ */
/* Challenges                                                          */
/* ------------------------------------------------------------------ */

function toChallenge(id: string, d: DocumentData): Challenge {
    return {
        id,
        from: d.from,
        to: d.to,
        fromName: d.fromName ?? "Player",
        toName: d.toName ?? "Player",
        participants: d.participants ?? [],
        bet: d.bet ?? 0,
        durationMinutes: d.durationMinutes ?? 0,
        status: d.status,
        createdAt: d.createdAt ?? null,
        startAt: d.startAt ?? null,
        scores: d.scores ?? {},
        claimed: d.claimed ?? {},
        winner: d.winner ?? null,
    };
}

export function computeWinner(c: Challenge): string {
    const a = c.scores[c.from] ?? 0;
    const b = c.scores[c.to] ?? 0;
    return a > b ? c.from : b > a ? c.to : "tie";
}

/** What `uid` receives when claiming a closed challenge. */
export function challengePayout(c: Challenge, uid: string): number {
    if (c.status === "finished") {
        if (c.winner === uid) return c.bet * 2;
        if (c.winner === "tie") return c.bet;
        return 0;
    }
    if ((c.status === "declined" || c.status === "cancelled") && c.from === uid) return c.bet;
    // accepted but never started: both bets go back
    if (c.status === "aborted") return c.bet;
    return 0;
}

/** Statuses that are over (shown in history). */
export const CLOSED_STATUSES = ["finished", "declined", "cancelled", "aborted"] as const;

export const challengeService = {
    subscribe(uid: string, cb: (list: Challenge[]) => void) {
        return onSnapshot(
            query(collection(db, "challenges"), where("participants", "array-contains", uid), orderBy("createdAt", "desc"), limit(100)),
            snap => cb(snap.docs.map(d => toChallenge(d.id, d.data()))),
            err => console.warn("Challenge listener error", err),
        );
    },

    /** Creates a challenge and puts the challenger's bet in escrow. */
    async create(me: UserDoc, opponent: UserDoc, bet: number, durationMinutes: number) {
        const max = Math.min(me.points, opponent.points) - 1;
        if (!Number.isInteger(bet) || bet < 0) throw new Error("Bet must be a whole number.");
        if (bet > 0 && bet > max) throw new Error(`Bet must be less than both players' points (max ${Math.max(0, max)}).`);
        if (me.uid === opponent.uid) throw new Error("You can't challenge yourself.");
        if (!Number.isInteger(durationMinutes) || durationMinutes < 1 || durationMinutes > MAX_CHALLENGE_MINUTES) {
            throw new Error(`Challenges last 1 to ${MAX_CHALLENGE_MINUTES} minutes.`);
        }
        const cRef = doc(collection(db, "challenges"));
        const batch = writeBatch(db);
        batch.set(cRef, {
            from: me.uid,
            to: opponent.uid,
            fromName: me.displayName,
            toName: opponent.displayName,
            participants: [me.uid, opponent.uid],
            bet,
            durationMinutes,
            status: "pending",
            createdAt: serverTimestamp(),
            startAt: null,
            scores: { [me.uid]: 0, [opponent.uid]: 0 },
            claimed: { [me.uid]: false, [opponent.uid]: false },
            winner: null,
        });
        batch.update(doc(db, "users", me.uid), { points: increment(-bet), lastTx: cRef.id });
        await batch.commit();
        return cRef.id;
    },

    /** Opponent accepts: their bet goes into escrow. The timer starts once both players are online. */
    async accept(me: UserDoc, c: Challenge) {
        if (c.bet > 0 && c.bet >= me.points) throw new Error("You don't have enough points to accept this bet.");
        const batch = writeBatch(db);
        batch.update(doc(db, "challenges", c.id), { status: "ready" });
        batch.update(doc(db, "users", me.uid), { points: increment(-c.bet), lastTx: c.id });
        await batch.commit();
    },

    /** Both players are online: start the timer (the rules check presence). */
    async start(challengeId: string) {
        await runTransaction(db, async tx => {
            const r = doc(db, "challenges", challengeId);
            const snap = await tx.get(r);
            if (!snap.exists() || snap.data().status !== "ready") return;
            tx.update(r, { status: "active", startAt: serverTimestamp() });
        });
    },

    /** Call off an accepted challenge that hasn't started; both bets are refunded. */
    async abort(c: Challenge) {
        await updateDoc(doc(db, "challenges", c.id), { status: "aborted" });
    },

    /** A player's past challenges, newest first (anyone can view). */
    async history(uid: string, n = 200): Promise<Challenge[]> {
        const snap = await getDocs(query(
            collection(db, "challenges"),
            where("participants", "array-contains", uid),
            orderBy("createdAt", "desc"),
            limit(n),
        ));
        return snap.docs.map(d => toChallenge(d.id, d.data())).filter(c => (CLOSED_STATUSES as readonly string[]).includes(c.status));
    },

    async decline(c: Challenge) {
        await updateDoc(doc(db, "challenges", c.id), { status: "declined" });
    },

    async cancel(c: Challenge) {
        await updateDoc(doc(db, "challenges", c.id), { status: "cancelled" });
    },

    /** Marks an expired active challenge as finished with the computed winner. */
    async finish(challengeId: string) {
        await runTransaction(db, async tx => {
            const r = doc(db, "challenges", challengeId);
            const snap = await tx.get(r);
            if (!snap.exists()) return;
            const c = toChallenge(snap.id, snap.data());
            if (c.status !== "active") return;
            tx.update(r, { status: "finished", winner: computeWinner(c) });
        });
    },

    /** Collect winnings / refund from a closed challenge. */
    async claim(uid: string, c: Challenge) {
        const payout = challengePayout(c, uid);
        const batch = writeBatch(db);
        batch.update(doc(db, "challenges", c.id), { [`claimed.${uid}`]: true });
        const userUpdate: DocumentData = { points: increment(payout), lastTx: c.id };
        if (c.status === "finished" && c.winner === uid) userUpdate.challengeWins = increment(1);
        if (c.status === "finished" && c.winner !== uid && c.winner !== "tie") userUpdate.challengeLosses = increment(1);
        batch.update(doc(db, "users", uid), userUpdate);
        await batch.commit();
    },
};

/* ------------------------------------------------------------------ */
/* Friends                                                             */
/* ------------------------------------------------------------------ */

/** friendships/{a_b}: one doc per pair, ids sorted so both players find the same doc. */
export const pairId = (a: string, b: string) => (a < b ? `${a}_${b}` : `${b}_${a}`);

function toFriendship(id: string, d: DocumentData): Friendship {
    return {
        id,
        members: d.members ?? [],
        from: d.from,
        to: d.to,
        fromName: d.fromName ?? "Player",
        toName: d.toName ?? "Player",
        status: d.status,
        createdAt: d.createdAt ?? null,
        respondedAt: d.respondedAt ?? null,
    };
}

/** After a decline, the same player can ask again after this long. Must match firestore.rules. */
export const FRIEND_RETRY_MS = 60 * 60_000;

export const friendService = {
    subscribe(uid: string, cb: (list: Friendship[]) => void) {
        return onSnapshot(
            query(collection(db, "friendships"), where("members", "array-contains", uid)),
            snap => cb(snap.docs.map(d => toFriendship(d.id, d.data({ serverTimestamps: "estimate" })))),
            err => console.warn("Friends listener error", err),
        );
    },

    /** Send a friend request (or accept theirs, if they already asked). */
    async request(me: UserDoc, other: { uid: string; displayName: string }) {
        if (me.uid === other.uid) throw new Error("You can't add yourself.");
        const ref = doc(db, "friendships", pairId(me.uid, other.uid));
        const snap = await getDoc(ref);
        const fields = {
            from: me.uid,
            to: other.uid,
            fromName: me.displayName.slice(0, MAX_NAME),
            toName: other.displayName.slice(0, MAX_NAME),
            status: "pending",
            createdAt: serverTimestamp(),
            respondedAt: null,
        };
        if (!snap.exists()) {
            await setDoc(ref, { members: [me.uid, other.uid].sort(), ...fields });
            return;
        }
        const f = toFriendship(snap.id, snap.data());
        if (f.status === "accepted") return;
        if (f.status === "pending" && f.to === me.uid) { await friendService.respond(f, true); return; }
        if (f.status === "pending") return; // already sent
        if (f.from === me.uid && f.respondedAt && f.respondedAt.toMillis() + FRIEND_RETRY_MS > Date.now()) {
            throw new Error("They declined recently. Try again in a bit.");
        }
        await updateDoc(ref, fields);
    },

    async respond(f: Friendship, accept: boolean) {
        await updateDoc(doc(db, "friendships", f.id), { status: accept ? "accepted" : "declined", respondedAt: serverTimestamp() });
    },

    /** Unfriend, or cancel a sent request. */
    async remove(f: Friendship) {
        await deleteDoc(doc(db, "friendships", f.id));
    },

    async count(uid: string): Promise<number> {
        const snap = await getCountFromServer(query(
            collection(db, "friendships"),
            where("members", "array-contains", uid),
            where("status", "==", "accepted"),
        ));
        return snap.data().count;
    },
};

/* ------------------------------------------------------------------ */
/* Pings                                                               */
/* ------------------------------------------------------------------ */

/** Up to PING_LIMIT pings per PING_WINDOW; going over means a PING_TIMEOUT. Must match firestore.rules. */
export const PING_LIMIT = 5;
export const PING_WINDOW_MS = 60_000;
export const PING_TIMEOUT_MS = 5 * 60_000;
export const PING_GAP_MS = 2_000;

function toPing(id: string, d: DocumentData): Ping {
    return {
        id,
        from: d.from,
        to: d.to,
        fromName: d.fromName ?? "Player",
        count: d.count ?? 0,
        windowStart: d.windowStart ?? null,
        lastAt: d.lastAt ?? null,
    };
}

/** When this ping doc next allows a ping (ms, 0 = now), and whether that's a spam timeout. */
export function pingBlockedUntil(p: Ping | null): { until: number; timeout: boolean } {
    if (!p || !p.windowStart || !p.lastAt) return { until: 0, timeout: false };
    const start = p.windowStart.toMillis();
    const gap = p.lastAt.toMillis() + PING_GAP_MS;
    if (p.count >= PING_LIMIT) {
        // hit the limit inside one window: timed out
        return { until: Math.max(gap, start + PING_TIMEOUT_MS), timeout: true };
    }
    return { until: gap, timeout: false };
}

export const pingService = {
    /** Pings friends sent to this player. */
    subscribeIncoming(uid: string, cb: (list: Ping[]) => void) {
        return onSnapshot(
            query(collection(db, "pings"), where("to", "==", uid)),
            snap => cb(snap.docs.map(d => toPing(d.id, d.data({ serverTimestamps: "estimate" })))),
            err => console.warn("Ping listener error", err),
        );
    },

    /** This player's last ping to a friend (for the timeout). */
    subscribeOutgoing(from: string, to: string, cb: (p: Ping | null) => void) {
        return onSnapshot(
            doc(db, "pings", `${from}_${to}`),
            snap => cb(snap.exists() ? toPing(snap.id, snap.data({ serverTimestamps: "estimate" })) : null),
            () => cb(null),
        );
    },

    async send(me: UserDoc, to: string, current: Ping | null) {
        const blocked = pingBlockedUntil(current);
        if (blocked.until > Date.now()) {
            throw new Error(blocked.timeout ? "Too many pings! You're on a timeout." : "Slow down a little.");
        }
        const ref = doc(db, "pings", `${me.uid}_${to}`);
        const inWindow = !!current?.windowStart && current.windowStart.toMillis() + PING_WINDOW_MS > Date.now() + 1500;
        if (current && inWindow && current.count < PING_LIMIT) {
            await updateDoc(ref, { count: current.count + 1, lastAt: serverTimestamp() });
        } else {
            await setDoc(ref, { from: me.uid, to, fromName: me.displayName.slice(0, MAX_NAME), count: 1, windowStart: serverTimestamp(), lastAt: serverTimestamp() });
        }
    },
};

/* ------------------------------------------------------------------ */
/* Missions                                                            */
/* ------------------------------------------------------------------ */

export const missionService = {
    /** Progress on this period's missions (written by this player's game). */
    subscribe(uid: string, cb: (d: { progress: Record<string, number>; claimed: string[] }) => void) {
        return onSnapshot(doc(db, "missionProgress", uid), snap => {
            const d = snap.data() ?? {};
            cb({
                progress: (d.progress && typeof d.progress === "object") ? d.progress as Record<string, number> : {},
                claimed: Array.isArray(d.claimed) ? (d.claimed as string[]) : [],
            });
        }, err => console.warn("Mission progress unavailable", err));
    },

    async save(uid: string, d: { progress: Record<string, number>; claimed: string[] }) {
        await setDoc(doc(db, "missionProgress", uid), { progress: d.progress, claimed: d.claimed, updatedAt: serverTimestamp() });
    },

    /**
     * Collect a finished mission's reward. The claim doc can only be created once,
     * so each mission pays out once. Resolves to false if it was already claimed.
     */
    async claim(uid: string, mission: { id: string; reward: number }): Promise<boolean> {
        const claimRef = doc(db, "missionClaims", `${uid}_${mission.id}`);
        const batch = writeBatch(db);
        batch.set(claimRef, { uid, mission: mission.id, reward: mission.reward, at: serverTimestamp() });
        batch.update(doc(db, "users", uid), { points: increment(mission.reward), lastMission: mission.id });
        try {
            await batch.commit();
            return true;
        } catch (err) {
            const already = await getDoc(claimRef).then(s => s.exists()).catch(() => false);
            if (already) return false;
            throw err;
        }
    },
};

/* ------------------------------------------------------------------ */
/* Arcade                                                              */
/* ------------------------------------------------------------------ */

const toRun = (id: string, d: DocumentData): ArcadeRun => ({
    id,
    uid: d.uid,
    game: d.game,
    bet: d.bet ?? 0,
    status: d.status ?? "lost",
    startAt: d.startAt ?? null,
    endAt: d.endAt ?? null,
    hits: d.hits ?? 0,
});

/** A run that's still "playing" after this long was abandoned (timer + countdown + grace). */
export function arcadeRunExpired(run: ArcadeRun, now = Date.now()): boolean {
    const g = arcadeGame(run.game);
    const start = run.startAt?.toMillis();
    if (!g || !start) return false;
    return now > start + (g.seconds + ARCADE_COUNTDOWN + 20) * 1000;
}

export const arcadeService = {
    /** Pay the bet and start a run. Returns the run id. */
    async start(uid: string, gameId: string, bet: number, prevRunId = ""): Promise<string> {
        const g = arcadeGame(gameId);
        if (!g) throw new Error("Unknown game.");
        if (!Number.isInteger(bet) || bet < ARCADE_MIN_BET || bet > ARCADE_MAX_BET) {
            throw new Error(`Bet between ${ARCADE_MIN_BET} and ${ARCADE_MAX_BET.toLocaleString()} points.`);
        }
        const runRef = doc(collection(db, "arcadeRuns"));
        const batch = writeBatch(db);
        // a run left unfinished (closed tab) counts as lost before a new one can start
        if (prevRunId) {
            const prev = await getDoc(doc(db, "arcadeRuns", prevRunId)).catch(() => null);
            if (prev?.exists() && prev.data().status === "playing") {
                batch.update(prev.ref, { status: "lost", endAt: serverTimestamp(), hits: prev.data().hits ?? 0 });
            }
        }
        batch.set(runRef, { uid, game: gameId, bet, status: "playing", startAt: serverTimestamp(), endAt: null, hits: 0 });
        batch.update(doc(db, "users", uid), { points: increment(-bet), lastArcade: runRef.id });
        await batch.commit();
        return runRef.id;
    },

    /** End a run. A win pays bet × the game's multiplier. */
    async finish(uid: string, run: ArcadeRun, won: boolean, hits: number) {
        const g = arcadeGame(run.game);
        if (!g) return;
        const batch = writeBatch(db);
        batch.update(doc(db, "arcadeRuns", run.id), { status: won ? "won" : "lost", endAt: serverTimestamp(), hits });
        if (won) {
            batch.update(doc(db, "users", uid), {
                points: increment(run.bet * g.mult),
                lastArcade: run.id,
                arcadeWins: increment(1),
            });
        }
        await batch.commit();
    },

    subscribeRun(id: string, cb: (r: ArcadeRun | null) => void) {
        return onSnapshot(doc(db, "arcadeRuns", id), s => cb(s.exists() ? toRun(s.id, s.data()) : null), () => cb(null));
    },

    /** Recent runs; abandoned ones are marked lost on the way. */
    async history(uid: string, n = 15): Promise<ArcadeRun[]> {
        const snap = await getDocs(query(collection(db, "arcadeRuns"), where("uid", "==", uid), orderBy("startAt", "desc"), limit(n)));
        const runs = snap.docs.map(d => toRun(d.id, d.data()));
        for (const r of runs) {
            if (r.status === "playing" && arcadeRunExpired(r)) {
                r.status = "lost";
                updateDoc(doc(db, "arcadeRuns", r.id), { status: "lost", endAt: serverTimestamp(), hits: r.hits }).catch(() => {});
            }
        }
        return runs;
    },
};

export function friendlyError(err: unknown): string {
    const code = (err as { code?: string })?.code ?? "";
    const map: Record<string, string> = {
        "auth/invalid-credential": "Incorrect email or password.",
        "auth/invalid-email": "That email address doesn't look right.",
        "auth/email-already-in-use": "An account with that email already exists.",
        "auth/weak-password": "Password must be at least 6 characters.",
        "auth/user-not-found": "No account with that email.",
        "auth/too-many-requests": "Too many attempts. Try again later.",
        "auth/popup-closed-by-user": "Sign-in popup was closed.",
        "permission-denied": "You don't have permission to do that.",
    };
    if (map[code]) return map[code];
    if (err instanceof Error) return err.message.replace(/^Firebase: /, "");
    return "Something went wrong.";
}
