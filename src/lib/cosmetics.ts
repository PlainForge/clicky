import type { CSSProperties } from "react";

/*
 * Shop cosmetics: cursors, white dot skins, red dot skins and arena backgrounds.
 * Item ids are "<slot>:<name>". "<slot>:default" is free and always owned.
 * PRICES MUST MATCH shopItems() IN firestore.rules.
 */

export type Slot = "cursor" | "dot" | "red" | "bg" | "banner";
export type ItemKind = "preset" | "custom" | "upload";

export interface ShopItem {
    id: string;
    slot: Slot;
    name: string;
    price: number;
    kind: ItemKind;
    description?: string;
    /** For backgrounds: reacts to the pointer */
    interactive?: boolean;
    animated?: boolean;
}

export const DEFAULT_ITEM: Record<Slot, string> = {
    cursor: "cursor:default",
    dot: "dot:default",
    red: "red:default",
    bg: "bg:default",
    banner: "banner:default",
};

const item = (slot: Slot, name: string, label: string, price: number, extra: Partial<ShopItem> = {}): ShopItem =>
    ({ id: `${slot}:${name}`, slot, name: label, price, kind: "preset", ...extra });

export const SHOP_ITEMS: ShopItem[] = [
    // ---- Cursors
    item("cursor", "default", "Standard", 0),
    item("cursor", "crosshair", "Crosshair", 300),
    item("cursor", "dot", "Dot", 500),
    item("cursor", "ring", "Ring", 1_000),
    item("cursor", "plus", "Plus", 2_000),
    item("cursor", "target", "Target", 4_000),
    item("cursor", "diamond", "Diamond", 8_000),
    item("cursor", "star", "Star", 15_000),
    item("cursor", "sniper", "Sniper", 30_000),
    item("cursor", "heart", "Heart", 3_000),
    item("cursor", "bolt", "Bolt", 6_000),
    item("cursor", "brackets", "Brackets", 12_000),
    item("cursor", "radar", "Radar", 20_000),
    item("cursor", "neon", "Neon", 60_000),
    item("cursor", "gold", "Gold ring", 100_000),
    item("cursor", "upload", "Your own cursor", 250_000, { kind: "upload", description: "Upload any image as your cursor." }),

    // ---- White dots
    item("dot", "default", "Classic", 0),
    item("dot", "silver", "Silver", 300),
    item("dot", "pearl", "Pearl", 600),
    item("dot", "hollow", "Hollow", 1_000),
    item("dot", "bubble", "Bubble", 2_500),
    item("dot", "eclipse", "Eclipse", 5_000),
    item("dot", "checker", "Checker", 10_000),
    item("dot", "sun", "Sun", 25_000, { animated: true }),
    item("dot", "marble", "Marble", 1_500),
    item("dot", "glass", "Glass", 3_500),
    item("dot", "candy", "Candy", 7_500),
    item("dot", "bullseye", "Bullseye", 15_000),
    item("dot", "prism", "Prism", 35_000, { animated: true }),
    item("dot", "orb", "Orb", 50_000, { animated: true }),
    item("dot", "nova", "Nova", 75_000, { animated: true }),
    item("dot", "custom", "Dot designer", 150_000, { kind: "custom", description: "Design your own: colors, pattern, border, shadow." }),
    item("dot", "upload", "Your own picture", 300_000, { kind: "upload", description: "Upload any image as your dot." }),

    // ---- Red dots (always keep a red glow so the bad dot is recognizable)
    item("red", "default", "Classic", 0),
    item("red", "ember", "Ember", 300),
    item("red", "hazard", "Hazard", 1_000),
    item("red", "crimson", "Crimson", 2_500),
    item("red", "magma", "Magma", 5_000, { animated: true }),
    item("red", "ruby", "Ruby", 600),
    item("red", "target", "Target", 1_500),
    item("red", "warning", "Warning", 4_000),
    item("red", "ghost", "Ghost", 7_500),
    item("red", "alarm", "Alarm", 10_000, { animated: true }),
    item("red", "pulse", "Pulse", 15_000, { animated: true }),
    item("red", "inferno", "Inferno", 30_000, { animated: true }),
    item("red", "custom", "Red designer", 100_000, { kind: "custom", description: "Design your own. The red glow always stays on." }),
    item("red", "upload", "Your own picture", 200_000, { kind: "upload", description: "Upload any image. The red glow always stays on." }),

    // ---- Backgrounds
    item("bg", "default", "Plain", 0),
    item("bg", "grid", "Grid", 300),
    item("bg", "dots", "Dots", 500),
    item("bg", "diagonal", "Diagonal", 1_000),
    item("bg", "crosshatch", "Crosshatch", 1_500),
    item("bg", "carbon", "Carbon", 2_000),
    item("bg", "waves", "Waves", 2_500),
    item("bg", "dusk", "Dusk", 3_500),
    item("bg", "starfield", "Starfield", 5_000, { animated: true }),
    item("bg", "nebula", "Nebula", 8_000, { animated: true }),
    item("bg", "aurora", "Aurora", 10_000, { animated: true }),
    item("bg", "rain", "Rain", 20_000, { animated: true }),
    item("bg", "spotlight", "Spotlight", 15_000, { interactive: true, description: "A light follows your cursor." }),
    item("bg", "parallax", "Parallax", 30_000, { interactive: true, description: "Star layers shift as you move." }),
    item("bg", "ripple", "Ripple", 45_000, { interactive: true, description: "Rings ripple out from your cursor." }),
    item("bg", "particles", "Particles", 60_000, { interactive: true, description: "Particles drift and flee your cursor." }),
    item("bg", "upload", "Your own background", 250_000, { kind: "upload", description: "Upload any image as your background." }),

    // ---- Profile banners
    item("banner", "default", "Plain", 0),
    item("banner", "midnight", "Midnight", 300),
    item("banner", "dunes", "Dunes", 500),
    item("banner", "grid", "Blueprint", 800),
    item("banner", "forest", "Forest", 1_000),
    item("banner", "topo", "Topo", 1_500),
    item("banner", "candy", "Candy", 2_000),
    item("banner", "sunset", "Sunset", 2_500),
    item("banner", "checker", "Racing", 4_000),
    item("banner", "waves", "Tides", 6_000, { animated: true }),
    item("banner", "lava", "Lava lamp", 8_000, { animated: true }),
    item("banner", "aurora", "Aurora", 10_000, { animated: true }),
    item("banner", "circuit", "Circuit", 12_000),
    item("banner", "stars", "Night sky", 15_000, { animated: true }),
    item("banner", "rainbow", "Rainbow", 20_000, { animated: true }),
    item("banner", "neon", "Neon", 25_000, { animated: true }),
    item("banner", "matrix", "Code rain", 40_000, { animated: true }),
    item("banner", "cosmic", "Cosmic", 50_000, { animated: true }),
    item("banner", "galaxy", "Galaxy", 75_000, { animated: true }),
    item("banner", "upload", "Your own banner", 200_000, { kind: "upload", description: "Upload any image as your banner." }),
];

export const itemsFor = (slot: Slot) => SHOP_ITEMS.filter(i => i.slot === slot);
export const findItem = (id: string) => SHOP_ITEMS.find(i => i.id === id);

/* ------------------------------------------------------------------ */
/* Dot designer                                                        */
/* ------------------------------------------------------------------ */

export type DotPattern = "solid" | "gradient" | "radial" | "stripes" | "checker" | "dots";
export type DotShadow = "none" | "soft" | "glow";

export interface DotDesign {
    fill: string;
    fill2: string;
    pattern: DotPattern;
    borderColor: string;
    borderWidth: number;
    borderStyle: "solid" | "dashed" | "dotted" | "double";
    shadow: DotShadow;
    shadowColor: string;
}

export const DEFAULT_DESIGN: Record<"dot" | "red", DotDesign> = {
    dot: { fill: "#f5f5f5", fill2: "#9a9a9a", pattern: "radial", borderColor: "#ffffff", borderWidth: 0, borderStyle: "solid", shadow: "soft", shadowColor: "#ffffff" },
    red: { fill: "#ff4d4d", fill2: "#7a0000", pattern: "radial", borderColor: "#ffffff", borderWidth: 0, borderStyle: "solid", shadow: "none", shadowColor: "#ff0000" },
};

const HEX = /^#[0-9a-fA-F]{6}$/;
const pickHex = (v: unknown, fallback: string) => (typeof v === "string" && HEX.test(v) ? v : fallback);

/** Clean up a design read from Firestore. */
export function normalizeDesign(raw: unknown, slot: "dot" | "red"): DotDesign {
    const d = (raw && typeof raw === "object" ? raw : {}) as Partial<DotDesign>;
    const base = DEFAULT_DESIGN[slot];
    const patterns: DotPattern[] = ["solid", "gradient", "radial", "stripes", "checker", "dots"];
    const styles: DotDesign["borderStyle"][] = ["solid", "dashed", "dotted", "double"];
    const shadows: DotShadow[] = ["none", "soft", "glow"];
    return {
        fill: pickHex(d.fill, base.fill),
        fill2: pickHex(d.fill2, base.fill2),
        pattern: patterns.includes(d.pattern as DotPattern) ? d.pattern as DotPattern : base.pattern,
        borderColor: pickHex(d.borderColor, base.borderColor),
        borderWidth: typeof d.borderWidth === "number" ? Math.min(8, Math.max(0, Math.round(d.borderWidth))) : base.borderWidth,
        borderStyle: styles.includes(d.borderStyle as DotDesign["borderStyle"]) ? d.borderStyle as DotDesign["borderStyle"] : base.borderStyle,
        shadow: shadows.includes(d.shadow as DotShadow) ? d.shadow as DotShadow : base.shadow,
        shadowColor: pickHex(d.shadowColor, base.shadowColor),
    };
}

function patternBackground(d: DotDesign): CSSProperties {
    const { fill: a, fill2: b } = d;
    switch (d.pattern) {
        case "solid": return { background: a };
        case "gradient": return { background: `linear-gradient(135deg, ${a}, ${b})` };
        case "radial": return { background: `radial-gradient(circle at 32% 30%, ${a}, ${b})` };
        case "stripes": return { background: `repeating-linear-gradient(45deg, ${a} 0 18%, ${b} 18% 36%)` };
        case "checker": return { background: `conic-gradient(${a} 25%, ${b} 0 50%, ${a} 0 75%, ${b} 0) 0 0 / 50% 50%` };
        case "dots": return { background: `radial-gradient(${b} 22%, transparent 24%) 0 0 / 33% 33%, ${a}` };
    }
}

/** Inline style for a designed dot. Red dots ignore the shadow (the stylesheet forces a red glow). */
export function designStyle(d: DotDesign, slot: "dot" | "red"): CSSProperties {
    const style: CSSProperties = {
        ...patternBackground(d),
        border: d.borderWidth > 0 ? `${d.borderWidth}px ${d.borderStyle} ${d.borderColor}` : "none",
    };
    if (slot === "dot") {
        if (d.shadow === "soft") style.boxShadow = `0 4px 12px ${d.shadowColor}66`;
        if (d.shadow === "glow") style.boxShadow = `0 0 18px 4px ${d.shadowColor}cc`;
    }
    return style;
}

/* ------------------------------------------------------------------ */
/* Cursors                                                             */
/* ------------------------------------------------------------------ */

const O = `stroke="#000" stroke-opacity=".55"`;
const CURSOR_SVGS: Record<string, string> = {
    crosshair: `<g ${O} stroke-width="4" stroke-linecap="round"><path d="M16 3v8M16 21v8M3 16h8M21 16h8"/></g><g stroke="#fff" stroke-width="2" stroke-linecap="round"><path d="M16 3v8M16 21v8M3 16h8M21 16h8"/></g>`,
    dot: `<circle cx="16" cy="16" r="4.5" fill="#fff" ${O} stroke-width="1.5"/>`,
    ring: `<circle cx="16" cy="16" r="8" fill="none" ${O} stroke-width="4"/><circle cx="16" cy="16" r="8" fill="none" stroke="#fff" stroke-width="2"/>`,
    plus: `<path d="M16 6v20M6 16h20" ${O} stroke-width="6" stroke-linecap="round"/><path d="M16 6v20M6 16h20" stroke="#fff" stroke-width="3" stroke-linecap="round"/>`,
    target: `<circle cx="16" cy="16" r="11" fill="none" ${O} stroke-width="4"/><circle cx="16" cy="16" r="11" fill="none" stroke="#fff" stroke-width="2"/><circle cx="16" cy="16" r="3" fill="#fff" ${O}/>`,
    diamond: `<path d="M16 5l11 11-11 11L5 16z" fill="none" ${O} stroke-width="4"/><path d="M16 5l11 11-11 11L5 16z" fill="none" stroke="#fff" stroke-width="2"/><circle cx="16" cy="16" r="1.8" fill="#fff"/>`,
    star: `<path d="M16 4l3.5 7.6 8.3.9-6.2 5.6 1.8 8.2L16 22l-7.4 4.3 1.8-8.2-6.2-5.6 8.3-.9z" fill="#fff" ${O} stroke-width="1.5"/>`,
    sniper: `<circle cx="16" cy="16" r="12" fill="none" ${O} stroke-width="3.5"/><circle cx="16" cy="16" r="12" fill="none" stroke="#fff" stroke-width="1.5"/><path d="M16 1v11M16 20v11M1 16h11M20 16h11" stroke="#fff" stroke-width="1.5"/><circle cx="16" cy="16" r="1.3" fill="#ff3b3b"/>`,
    heart: `<path d="M16 27S5 20 5 12.5A5.5 5.5 0 0 1 16 10a5.5 5.5 0 0 1 11 2.5C27 20 16 27 16 27z" fill="#ff5c8a" ${O} stroke-width="1.5"/>`,
    bolt: `<path d="M18 3L7 18h8l-2 11 12-16h-8z" fill="#ffd43b" ${O} stroke-width="1.5" stroke-linejoin="round"/>`,
    brackets: `<g ${O} stroke-width="4" fill="none" stroke-linecap="round"><path d="M5 11V5h6M21 5h6v6M27 21v6h-6M11 27H5v-6"/></g><g stroke="#fff" stroke-width="2" fill="none" stroke-linecap="round"><path d="M5 11V5h6M21 5h6v6M27 21v6h-6M11 27H5v-6"/></g><circle cx="16" cy="16" r="1.6" fill="#fff"/>`,
    radar: `<circle cx="16" cy="16" r="12" fill="none" stroke="#4dabf7" stroke-opacity=".5" stroke-width="1.5"/><circle cx="16" cy="16" r="7" fill="none" stroke="#4dabf7" stroke-opacity=".8" stroke-width="1.5"/><path d="M16 16L26 9" stroke="#a5d8ff" stroke-width="2" stroke-linecap="round"/><circle cx="16" cy="16" r="2" fill="#a5d8ff"/>`,
    gold: `<circle cx="16" cy="16" r="9" fill="none" stroke="#ffd700" stroke-opacity=".35" stroke-width="6"/><circle cx="16" cy="16" r="9" fill="none" stroke="#ffe066" stroke-width="2.5"/><path d="M16 4v5M16 23v5M4 16h5M23 16h5" stroke="#ffe066" stroke-width="2" stroke-linecap="round"/><circle cx="16" cy="16" r="1.8" fill="#fff6d5"/>`,
    neon: `<circle cx="16" cy="16" r="9" fill="none" stroke="#39ff14" stroke-opacity=".35" stroke-width="6"/><circle cx="16" cy="16" r="9" fill="none" stroke="#b9ff9e" stroke-width="2"/><circle cx="16" cy="16" r="2" fill="#b9ff9e"/>`,
};

export function cursorSvgUrl(name: string): string | null {
    const body = CURSOR_SVGS[name];
    if (!body) return null;
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32">${body}</svg>`;
    return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

/** CSS `cursor` value for an equipped cursor item. */
export function cursorCss(id: string, uploadUrl?: string): string {
    if (id === "cursor:upload" && uploadUrl) return `url("${uploadUrl}") 16 16, crosshair`;
    const url = cursorSvgUrl(id.split(":")[1]);
    return url ? `url("${url}") 16 16, crosshair` : "crosshair";
}
