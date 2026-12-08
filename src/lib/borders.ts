export interface BorderPreset {
    id: string;
    name: string;
    /** Lifetime click score needed to unlock (free borders) */
    unlockAt: number;
    /** Points price for shop borders. Must match shopBorders() in firestore.rules. */
    price?: number;
}

/** Free borders, unlocked by lifetime score */
export const FREE_BORDERS: BorderPreset[] = [
    { id: "none", name: "None", unlockAt: 0 },
    { id: "white", name: "Classic", unlockAt: 0 },
    { id: "sapphire", name: "Sapphire", unlockAt: 0 },
    { id: "emerald", name: "Emerald", unlockAt: 100 },
    { id: "crimson", name: "Crimson", unlockAt: 250 },
    { id: "gold", name: "Gold", unlockAt: 1000 },
    { id: "neon", name: "Neon", unlockAt: 2500 },
    { id: "ice", name: "Ice", unlockAt: 5000 },
    { id: "fire", name: "Fire", unlockAt: 10000 },
    { id: "rainbow", name: "Rainbow", unlockAt: 25000 },
    { id: "galaxy", name: "Galaxy", unlockAt: 50000 },
];

/** Borders bought with points in the shop */
export const SHOP_BORDERS: BorderPreset[] = [
    { id: "mono", name: "Mono", unlockAt: 0, price: 500 },
    { id: "smoke", name: "Smoke", unlockAt: 0, price: 1_000 },
    { id: "mint", name: "Mint", unlockAt: 0, price: 1_500 },
    { id: "sunset", name: "Sunset", unlockAt: 0, price: 2_500 },
    { id: "rose", name: "Rose gold", unlockAt: 0, price: 3_500 },
    { id: "ocean", name: "Ocean", unlockAt: 0, price: 5_000 },
    { id: "carbon", name: "Carbon", unlockAt: 0, price: 6_000 },
    { id: "toxic", name: "Toxic", unlockAt: 0, price: 7_500 },
    { id: "stripes", name: "Candy", unlockAt: 0, price: 10_000 },
    { id: "pulse", name: "Pulse", unlockAt: 0, price: 15_000 },
    { id: "frost", name: "Frost", unlockAt: 0, price: 20_000 },
    { id: "glitch", name: "Glitch", unlockAt: 0, price: 25_000 },
    { id: "plasma", name: "Plasma", unlockAt: 0, price: 40_000 },
    { id: "lava", name: "Lava", unlockAt: 0, price: 60_000 },
    { id: "aurora", name: "Aurora", unlockAt: 0, price: 75_000 },
    { id: "prism", name: "Prism", unlockAt: 0, price: 100_000 },
    { id: "void", name: "Void", unlockAt: 0, price: 150_000 },
    { id: "diamond", name: "Diamond", unlockAt: 0, price: 250_000 },
    { id: "eclipse", name: "Eclipse", unlockAt: 0, price: 350_000 },
    { id: "celestial", name: "Celestial", unlockAt: 0, price: 500_000 },
];

export const BORDERS: BorderPreset[] = [...FREE_BORDERS, ...SHOP_BORDERS];

export function isBorderUnlocked(b: BorderPreset, score: number, isAdmin: boolean, owned: string[] = []) {
    if (isAdmin) return true;
    if (b.price !== undefined) return owned.includes(b.id);
    return score >= b.unlockAt;
}
