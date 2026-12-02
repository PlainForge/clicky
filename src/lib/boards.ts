import type { BoardKind } from "./firebaseService";

export interface BoardInfo {
    kind: BoardKind;
    label: string;
    /** One line explaining how the board is ranked */
    description: string;
    /** Has day / month / year boards (the others are all-time) */
    periods: boolean;
}

export const BOARDS: BoardInfo[] = [
    { kind: "points", label: "Points", description: "Points earned by clicking dots.", periods: true },
    { kind: "streak", label: "Longest streak", description: "Most white dots hit in a row without missing or touching a red dot.", periods: true },
    { kind: "wins", label: "Duel wins", description: "Most challenges won. All time.", periods: false },
    { kind: "accuracy", label: "Accuracy", description: "Dots hit ÷ total clicks. Needs at least 100 clicks. All time.", periods: false },
    { kind: "prestige", label: "Prestige", description: "Times a player reached 1B points. All time.", periods: false },
];

export const boardInfo = (kind: string | undefined): BoardInfo =>
    BOARDS.find(b => b.kind === kind) ?? BOARDS[0];

export const boardLabel = (kind: string | undefined) => boardInfo(kind).label;

/** Format a board value for display (not used for points, which use <Points>). */
export function formatBoardValue(kind: BoardKind, v: number): string {
    switch (kind) {
        case "streak": return `${v.toLocaleString()}×`;
        case "accuracy": return `${(v / 100).toFixed(2)}%`;
        case "wins": return `${v.toLocaleString()} ${v === 1 ? "win" : "wins"}`;
        case "prestige": return `★ ${v.toLocaleString()}`;
        default: return v.toLocaleString();
    }
}
