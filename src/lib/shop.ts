import type { UserDoc } from "./types";

export type PowerupId = "slow" | "big" | "shield" | "double" | "multi" | "freeze" | "triple";

export interface PowerupDef {
    id: PowerupId;
    name: string;
    description: string;
    /** Points per minute. Must match powerupPrices() in firestore.rules. */
    price: number;
}

/** Each purchase lasts this long; buying again while active adds another minute. */
export const POWERUP_SECONDS = 60;

/**
 * "Extra dot" adds one more white dot for a minute. Each purchase uses its own
 * slot (multi1…multi4), so up to 4 extra = 5 white dots at once.
 */
export const MULTI_SLOTS = ["multi1", "multi2", "multi3", "multi4"] as const;
export const MAX_WHITE_DOTS = MULTI_SLOTS.length + 1;

/*
 * Pricing: a decent player earns roughly 150–250 points a minute.
 * Helpers cost well under a minute of play; 2x points costs more than a
 * minute of normal play, so it only pays off if you play well while it's on.
 */
export const POWERUPS: PowerupDef[] = [
    { id: "shield", name: "Shield", description: "No red dots appear.", price: 80 },
    { id: "slow", name: "Slow-mo", description: "White dots move at half speed.", price: 120 },
    { id: "big", name: "Big dot", description: "White dots are 60% bigger. Points stay the same.", price: 120 },
    { id: "multi", name: "Extra dot", description: "One more white dot for a minute. Stacks up to 5 white dots.", price: 200 },
    { id: "freeze", name: "Freeze", description: "White dots stop moving. They still grow and shrink.", price: 250 },
    { id: "double", name: "2× points", description: "Every white dot is worth double.", price: 300 },
    { id: "triple", name: "3× points", description: "Every white dot is worth triple. Doesn't stack with 2×.", price: 700 },
];

function msLeft(user: UserDoc | null, key: string, now: number): number {
    const p = user?.powerups[key];
    if (!p || !p.start) return 0;
    return Math.max(0, p.start.toMillis() + p.seconds * 1000 - now);
}

/** Time left on each running extra-dot slot. */
export function multiLeft(user: UserDoc | null, now = Date.now()): number[] {
    return MULTI_SLOTS.map(k => msLeft(user, k, now)).filter(ms => ms > 0);
}

/**
 * Milliseconds left on a power-up (0 if not active).
 * For "multi" it's the one that runs out soonest.
 */
export function powerupMsLeft(user: UserDoc | null, id: PowerupId, now = Date.now()): number {
    if (id === "multi") {
        const left = multiLeft(user, now);
        return left.length ? Math.min(...left) : 0;
    }
    return msLeft(user, id, now);
}
