import { dayNumber } from "./missions";

/**
 * Arcade: solo challenges you bet on. Tap the target colour X times before the
 * timer runs out, while lots of other coloured dots fly around.
 *
 * `mult`, `seconds` and `target` are mirrored in arcadeGames() in firestore.rules.
 */
export interface ArcadeGame {
    id: string;
    name: string;
    blurb: string;
    /** Taps on the target colour needed to win */
    target: number;
    /** Time limit (after the 3-2-1 countdown) */
    seconds: number;
    /** Dots on screen (one of the target colour at a time... see `targets`) */
    dots: number;
    /** How many target-coloured dots are on screen at once */
    targets: number;
    /** Speed factor (1 = normal dot speed) */
    speed: number;
    /** Dots sometimes swap colours */
    swaps: boolean;
    /** Win pays bet × mult */
    mult: number;
    difficulty: "Easy" | "Medium" | "Hard" | "Insane";
}

export const ARCADE_GAMES: ArcadeGame[] = [
    { id: "rush", name: "Color Rush", blurb: "A handful of decoys. Warm up.", target: 10, seconds: 30, dots: 12, targets: 2, speed: 1, swaps: false, mult: 2, difficulty: "Easy" },
    { id: "frenzy", name: "Frenzy", blurb: "More dots, more speed.", target: 15, seconds: 30, dots: 20, targets: 2, speed: 1.35, swaps: false, mult: 3, difficulty: "Medium" },
    { id: "chaos", name: "Chaos", blurb: "Dots swap colours. Watch closely.", target: 20, seconds: 30, dots: 28, targets: 2, speed: 1.6, swaps: true, mult: 4, difficulty: "Hard" },
    { id: "nightmare", name: "Nightmare", blurb: "One target, a swarm of fakes, no mercy.", target: 20, seconds: 30, dots: 36, targets: 1, speed: 2, swaps: true, mult: 6, difficulty: "Insane" },
];

export const arcadeGame = (id: string) => ARCADE_GAMES.find(g => g.id === id) ?? null;

export const ARCADE_MIN_BET = 10;
export const ARCADE_MAX_BET = 5000;
/** Seconds of 3-2-1 countdown before the timer starts */
export const ARCADE_COUNTDOWN = 3;
/** Each tap on a wrong colour takes this many seconds off the clock */
export const ARCADE_WRONG_PENALTY = 2;

export interface ArcadeColor { id: string; name: string; hex: string }

export const ARCADE_COLORS: ArcadeColor[] = [
    { id: "yellow", name: "yellow", hex: "#ffd23f" },
    { id: "blue", name: "blue", hex: "#3a86ff" },
    { id: "green", name: "green", hex: "#38d66b" },
    { id: "purple", name: "purple", hex: "#a259ff" },
    { id: "orange", name: "orange", hex: "#ff8c2e" },
    { id: "pink", name: "pink", hex: "#ff5ab4" },
    { id: "cyan", name: "cyan", hex: "#2fe0e0" },
    { id: "red", name: "red", hex: "#ff4d4d" },
];

/** The target colour changes every day (at 12 AM Eastern, like missions), and differs per game. */
export function targetColor(gameId: string, date = new Date()): ArcadeColor {
    const day = dayNumber(date.getTime());
    let h = day;
    for (const ch of gameId) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
    return ARCADE_COLORS[h % ARCADE_COLORS.length];
}
