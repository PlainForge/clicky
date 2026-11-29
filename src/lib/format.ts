export function formatDuration(ms: number): string {
    if (ms <= 0) return "0:00";
    const s = Math.floor(ms / 1000);
    const d = Math.floor(s / 86400);
    const h = Math.floor((s % 86400) / 3600);
    const m = Math.floor((s % 3600) / 60);
    const sec = s % 60;
    if (d > 0) return `${d}d ${h}h ${m}m`;
    if (h > 0) return `${h}:${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}`;
    return `${m}:${String(sec).padStart(2, "0")}`;
}

export function formatMinutes(min: number): string {
    if (min % 1440 === 0) return `${min / 1440} day${min === 1440 ? "" : "s"}`;
    if (min % 60 === 0) return `${min / 60} hour${min === 60 ? "" : "s"}`;
    return `${min} min`;
}

/**
 * Short form for big numbers, always rounded DOWN so it never overstates:
 * 999,999 -> "999.9K", 1,250,000 -> "1.2M".
 */
export function formatCompact(n: number): string {
    const sign = n < 0 ? "-" : "";
    const v = Math.abs(n);
    const units: [number, string][] = [[1e12, "T"], [1e9, "B"], [1e6, "M"], [1e3, "K"]];
    for (const [size, label] of units) {
        if (v >= size) {
            const shown = Math.floor((v / size) * 10) / 10;
            return `${sign}${shown.toLocaleString(undefined, { maximumFractionDigits: 1 })}${label}`;
        }
    }
    return n.toLocaleString();
}
