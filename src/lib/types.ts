import type { Timestamp } from "firebase/firestore";
import { DEFAULT_ITEM, normalizeDesign, type DotDesign, type Slot } from "./cosmetics";

export interface Winning {
    year: number;
    rank: number;
    title: string;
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

export type ChallengeStatus = "pending" | "active" | "declined" | "cancelled" | "finished";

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

export interface RewardTier {
    fromRank: number;
    toRank: number;
    title: string;
    description: string;
}

export interface RewardsDoc {
    tiers: RewardTier[];
    grantedAt: Timestamp | null;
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
