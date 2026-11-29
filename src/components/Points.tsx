import { useState } from "react";
import { formatCompact } from "../lib/format";

interface Props {
    value: number;
    /** Numbers at or above this are shortened (e.g. 1.2M). */
    threshold?: number;
    /** Text after the number, e.g. " pts" */
    suffix?: string;
    className?: string;
    /** When false, a shortened number can't be clicked to show the exact value. */
    interactive?: boolean;
}

/**
 * Shows a points value. Big numbers are shortened so they fit; hover shows the
 * exact value and tapping/clicking toggles between short and exact.
 */
export default function Points({ value, threshold = 100_000, suffix = "", className = "", interactive = true }: Props) {
    const [exact, setExact] = useState(false);
    const full = value.toLocaleString();

    if (Math.abs(value) < threshold) {
        return <span className={`points ${className}`}>{full}{suffix}</span>;
    }
    if (!interactive) {
        return <span className={`points ${className}`}>{formatCompact(value)}{suffix}</span>;
    }

    return (
        <button
            type="button"
            className={`points points-compact ${exact ? "is-exact" : ""} ${className}`}
            title={`${full} points — tap to ${exact ? "shorten" : "show exact"}`}
            aria-label={`${full} points`}
            onPointerDown={e => e.stopPropagation()}
            onClick={e => { e.stopPropagation(); e.preventDefault(); setExact(x => !x); }}
        >
            {exact ? full : formatCompact(value)}{suffix}
        </button>
    );
}
