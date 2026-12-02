/**
 * Streak point multiplier. Keep in sync with streakMult() in firestore.rules.
 *   10+ in a row -> 2x, 50+ -> 3x, 100+ -> 4x, 500+ -> 5x (max)
 */
export const STREAK_TIERS: { at: number; mult: number }[] = [
    { at: 500, mult: 5 },
    { at: 100, mult: 4 },
    { at: 50, mult: 3 },
    { at: 10, mult: 2 },
];

export function streakMultiplier(streak: number): number {
    return STREAK_TIERS.find(t => streak >= t.at)?.mult ?? 1;
}

/** The next tier above the current streak, or null at max. */
export function nextStreakTier(streak: number): { at: number; mult: number } | null {
    const next = [...STREAK_TIERS].reverse().find(t => streak < t.at);
    return next ?? null;
}
