/**
 * Leaderboard periods. Keys are based on UTC so everyone shares the same
 * day/month/year, and they match what firestore.rules validates:
 *   all | y2026 | m2026-11 | d2026-11-29   (month/day are NOT zero-padded)
 */
export type PeriodType = "all" | "year" | "month" | "day";

export const PERIOD_TYPES: { type: PeriodType; label: string }[] = [
    { type: "all", label: "All time" },
    { type: "year", label: "Year" },
    { type: "month", label: "Month" },
    { type: "day", label: "Day" },
];

export function periodKey(type: PeriodType, date: Date = new Date()): string {
    const y = date.getUTCFullYear();
    const m = date.getUTCMonth() + 1;
    const d = date.getUTCDate();
    switch (type) {
        case "all": return "all";
        case "year": return `y${y}`;
        case "month": return `m${y}-${m}`;
        case "day": return `d${y}-${m}-${d}`;
    }
}

export function currentPeriodKeys(date: Date = new Date()): string[] {
    return PERIOD_TYPES.map(p => periodKey(p.type, date));
}

/** Move a date back/forward by `offset` periods (in UTC). */
export function shiftDate(type: PeriodType, offset: number, base: Date = new Date()): Date {
    const d = new Date(Date.UTC(base.getUTCFullYear(), base.getUTCMonth(), base.getUTCDate()));
    if (type === "year") d.setUTCFullYear(d.getUTCFullYear() + offset, 0, 1);
    if (type === "month") d.setUTCMonth(d.getUTCMonth() + offset, 1);
    if (type === "day") d.setUTCDate(d.getUTCDate() + offset);
    return d;
}

export function periodLabel(type: PeriodType, date: Date): string {
    const opts: Intl.DateTimeFormatOptions = { timeZone: "UTC" };
    switch (type) {
        case "all": return "All time";
        case "year": return String(date.getUTCFullYear());
        case "month": return date.toLocaleDateString(undefined, { ...opts, month: "long", year: "numeric" });
        case "day": return date.toLocaleDateString(undefined, { ...opts, weekday: "short", month: "short", day: "numeric", year: "numeric" });
    }
}
