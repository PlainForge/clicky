import type { UserDoc } from "./types";

export type PowerupId = "slow" | "big" | "shield" | "double";

export interface PowerupDef {
    id: PowerupId;
    name: string;
    description: string;
    /** Points per minute. Must match powerupPrices() in firestore.rules. */
    price: number;
}

/** Each purchase lasts this long; buying again while active adds another minute. */
export const POWERUP_SECONDS = 60;

/*
 * Pricing: a decent player earns roughly 150–250 points a minute.
 * Helpers cost well under a minute of play; 2x points costs more than a
 * minute of normal play, so it only pays off if you play well while it's on.
 */
export const POWERUPS: PowerupDef[] = [
    { id: "shield", name: "Shield", description: "No red dots appear.", price: 80 },
    { id: "slow", name: "Slow-mo", description: "The white dot moves at half speed.", price: 120 },
    { id: "big", name: "Big dot", description: "The white dot is 60% bigger. Points stay the same.", price: 120 },
    { id: "double", name: "2× points", description: "Every white dot is worth double.", price: 300 },
];

/** Milliseconds left on a power-up (0 if not active). */
export function powerupMsLeft(user: UserDoc | null, id: PowerupId, now = Date.now()): number {
    const p = user?.powerups[id];
    if (!p || !p.start) return 0;
    return Math.max(0, p.start.toMillis() + p.seconds * 1000 - now);
}
