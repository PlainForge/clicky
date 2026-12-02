import type { Timestamp } from "firebase/firestore";
import { DEFAULT_ITEM, normalizeDesign, type DotDesign, type Slot } from "./cosmetics";

export interface Winning {
    year: number;
    rank: number;
    title: string;
    /** Which leaderboard it was won on (older rewards: points) */
    board?: string;
    /** Points paid out with this reward */
    points?: number;
}

export interface UserDoc {
    uid: string;
    displayName: string;
    displayNameLower: string;
    avatarUrl: string;
    /** Free profile icon "icon:#fg:#bg" (used when there's no photo) */
    avatarIcon: string;
    border: string;
    about: string;
    /** Spendable balance: click points + challenge winnings - challenge losses */
    points: number;
    /** Lifetime points earned by clicking (never decreases) */
    score: number;
    hitClicks: number;
    totalClicks: number;
    challengeWins: number;
    challengeLosses: number;
    /** Times the player hit 1B points and reset (like Call of Duty prestige) */
    prestige: number;
    /** Longest run of white-dot hits without a miss or red dot */
    bestStreak: number;
    /** Current streak as last saved (so it survives a reload) */
    curStreak: number;
    /** Hit rate in basis points (0–10000), only set once a player has 100+ clicks */
    accuracy: number;
    /** Golden dots caught */
    goldHits: number;
    /** When the last golden dot was caught (ms, 0 = never). Golden dots appear at most once a minute. */
    lastGoldAt: number;
    /** Arcade challenges won */
    arcadeWins: number;
    /** The latest arcade run (an unfinished one is closed as lost before the next starts) */
    lastArcade: string;
    /** Friends whose stats this player follows on the game page */
    following: string[];
    /** Set in the console (users can never set it themselves) */
    isAdmin: boolean;
    /** Shop borders this player bought */
    ownedBorders: string[];
    /** Shop cosmetics this player bought (cursor/dot/red/bg items) */
    ownedItems: string[];
    /** Currently used cosmetic per slot */
    equipped: Record<Slot, string>;
    /** Designs and uploaded images for custom/upload cosmetics */
    custom: UserCustom;
    /** Active / past power-ups: start time + total seconds */
    powerups: Partial<Record<string, PowerupState>>;
    winnings: Winning[];
}

export interface UserCustom {
    dot: DotDesign;
    red: DotDesign;
    dotUrl: string;
    redUrl: string;
    cursorUrl: string;
    bgUrl: string;
    bannerUrl: string;
}

export interface PowerupState {
    start: Timestamp | null;
    seconds: number;
}

export interface LeaderboardEntry {
    uid: string;
    score: number;
    displayName: string;
    avatarUrl: string;
    avatarIcon: string;
    border: string;
}

/**
 * pending  -> sent, waiting for the opponent
 * ready    -> accepted (both bets held), waiting until both players are online
 * active   -> timer running
 * finished / declined / cancelled / aborted (ready, but never started: both refunded)
 */
export type ChallengeStatus = "pending" | "ready" | "active" | "declined" | "cancelled" | "aborted" | "finished";

export interface Challenge {
    id: string;
    from: string;
    to: string;
    fromName: string;
    toName: string;
    participants: string[];
    bet: number;
    durationMinutes: number;
    status: ChallengeStatus;
    createdAt: Timestamp | null;
    startAt: Timestamp | null;
    scores: Record<string, number>;
    claimed: Record<string, boolean>;
    winner: string | null;
}

export type FriendStatus = "pending" | "accepted" | "declined";

/** friendships/{a_b} — one doc per pair of players (ids sorted). */
export interface Friendship {
    id: string;
    members: string[];
    from: string;
    to: string;
    fromName: string;
    toName: string;
    status: FriendStatus;
    createdAt: Timestamp | null;
    respondedAt: Timestamp | null;
}

/** pings/{from_to} — the latest ping from one friend to another. */
export interface Ping {
    id: string;
    from: string;
    to: string;
    fromName: string;
    count: number;
    windowStart: Timestamp | null;
    lastAt: Timestamp | null;
}

export type ArcadeStatus = "playing" | "won" | "lost";

/** arcadeRuns/{id} — one solo arcade challenge with its bet. */
export interface ArcadeRun {
    id: string;
    uid: string;
    game: string;
    bet: number;
    status: ArcadeStatus;
    startAt: Timestamp | null;
    endAt: Timestamp | null;
    hits: number;
}

/** missionProgress/{uid} — progress on this day's and week's missions (claims are separate). */
export interface MissionProgressDoc {
    progress: Record<string, number>;
    claimed: string[];
}

export interface RewardTier {
    fromRank: number;
    toRank: number;
    title: string;
    description: string;
}

export type RewardBoard = "points" | "streak" | "wins" | "accuracy" | "prestige";

export interface RewardsDoc {
    /** Custom prizes per leaderboard */
    boards: Record<RewardBoard, RewardTier[]>;
    /** When each leaderboard's rewards were paid out */
    granted: Partial<Record<RewardBoard, Timestamp>>;
}

/** Fill defaults for fields that older user documents may not have. */
export function normalizeUser(uid: string, d: Record<string, unknown>): UserDoc {
    const name = typeof d.displayName === "string" && d.displayName ? d.displayName : "Player";
    return {
        uid,
        displayName: name,
        displayNameLower: typeof d.displayNameLower === "string" ? d.displayNameLower : name.toLowerCase(),
        avatarUrl: typeof d.avatarUrl === "string" ? d.avatarUrl : "",
        avatarIcon: typeof d.avatarIcon === "string" ? d.avatarIcon : "",
        border: typeof d.border === "string" ? d.border : "none",
        about: typeof d.about === "string" ? d.about : "",
        points: typeof d.points === "number" ? d.points : 0,
        score: typeof d.score === "number" ? d.score : (typeof d.points === "number" ? d.points : 0),
        hitClicks: typeof d.hitClicks === "number" ? d.hitClicks : 0,
        totalClicks: typeof d.totalClicks === "number" ? d.totalClicks : 0,
        challengeWins: typeof d.challengeWins === "number" ? d.challengeWins : 0,
        challengeLosses: typeof d.challengeLosses === "number" ? d.challengeLosses : 0,
        prestige: typeof d.prestige === "number" ? d.prestige : 0,
        bestStreak: typeof d.bestStreak === "number" ? d.bestStreak : 0,
        accuracy: typeof d.accuracy === "number" ? d.accuracy : 0,
        goldHits: typeof d.goldHits === "number" ? d.goldHits : 0,
        lastGoldAt: d.lastGoldAt && typeof (d.lastGoldAt as Timestamp).toMillis === "function" ? (d.lastGoldAt as Timestamp).toMillis() : 0,
        arcadeWins: typeof d.arcadeWins === "number" ? d.arcadeWins : 0,
        lastArcade: typeof d.lastArcade === "string" ? d.lastArcade : "",
        following: Array.isArray(d.following) ? (d.following as string[]).filter(x => typeof x === "string") : [],
        isAdmin: d.isAdmin === true,
        curStreak: typeof d.curStreak === "number" ? d.curStreak : 0,
        ownedBorders: Array.isArray(d.ownedBorders) ? (d.ownedBorders as string[]) : [],
        ownedItems: Array.isArray(d.ownedItems) ? (d.ownedItems as string[]) : [],
        equipped: normalizeEquipped(d.equipped),
        custom: normalizeCustom(d.custom),
        powerups: (d.powerups && typeof d.powerups === "object") ? (d.powerups as Record<string, PowerupState>) : {},
        winnings: Array.isArray(d.winnings) ? (d.winnings as Winning[]) : [],
    };
}

function normalizeEquipped(raw: unknown): Record<Slot, string> {
    const e = (raw && typeof raw === "object" ? raw : {}) as Partial<Record<Slot, unknown>>;
    const out = { ...DEFAULT_ITEM };
    for (const slot of Object.keys(out) as Slot[]) {
        const v = e[slot];
        if (typeof v === "string" && v.startsWith(slot + ":")) out[slot] = v;
    }
    return out;
}

function normalizeCustom(raw: unknown): UserCustom {
    const c = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
    const str = (v: unknown) => (typeof v === "string" ? v : "");
    return {
        dot: normalizeDesign(c.dot, "dot"),
        red: normalizeDesign(c.red, "red"),
        dotUrl: str(c.dotUrl),
        redUrl: str(c.redUrl),
        cursorUrl: str(c.cursorUrl),
        bgUrl: str(c.bgUrl),
        bannerUrl: str(c.bannerUrl),
    };
}

export function challengeEndMs(c: Challenge): number | null {
    if (!c.startAt) return null;
    return c.startAt.toMillis() + c.durationMinutes * 60_000;
}
