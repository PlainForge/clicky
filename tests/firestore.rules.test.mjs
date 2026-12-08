/*
 * Firestore security rules tests (the rules are the game's anti-cheat).
 * Run with `npm run test:rules`: it starts the Firestore emulator, runs this file, and stops it.
 */
import { initializeTestEnvironment, assertSucceeds, assertFails } from "@firebase/rules-unit-testing";
import { readFileSync } from "node:fs";
import {
    doc, setDoc, updateDoc, writeBatch, increment, serverTimestamp, getDoc, Timestamp, collection,
    query, where, orderBy, limit, getDocs,
} from "firebase/firestore";

const env = await initializeTestEnvironment({
    projectId: "demo-clicky",
    firestore: { rules: readFileSync(process.argv[2] ?? new URL("../firestore.rules", import.meta.url), "utf8"), host: "127.0.0.1", port: 8080 },
});

let pass = 0, fail = 0;
async function t(name, fn) {
    try { await fn(); pass++; console.log("  ok  ", name); }
    catch (e) { fail++; console.log("  FAIL", name, "-", e.message.split("\n")[0]); }
}
const sleep = ms => new Promise(r => setTimeout(r, ms));

const now = new Date();
const y = now.getUTCFullYear(), m = now.getUTCMonth() + 1, d = now.getUTCDate();
const periods = ["all", `y${y}`, `m${y}-${m}`, `d${y}-${m}-${d}`];

const newUser = name => ({
    displayName: name, displayNameLower: name.toLowerCase(), avatarUrl: "", border: "none", about: "",
    points: 0, score: 0, hitClicks: 0, totalClicks: 0, challengeWins: 0, challengeLosses: 0, winnings: [],
    createdAt: serverTimestamp(),
});

const A = env.authenticatedContext("alice").firestore();
const B = env.authenticatedContext("bob").firestore();
const C = env.authenticatedContext("carol").firestore();
const ADMIN = env.authenticatedContext("admin1").firestore();

function playBatch(db, uid, hits, pts, { entryPts = pts, period = null, challengeIds = [] } = {}) {
    const b = writeBatch(db);
    b.update(doc(db, "users", uid), {
        points: increment(pts), score: increment(pts), hitClicks: increment(hits),
        totalClicks: increment(hits), lastPlayAt: serverTimestamp(),
    });
    if (pts > 0) {
        for (const k of period ? [period] : periods) {
            b.set(doc(db, "leaderboards", k, "entries", uid), {
                score: increment(entryPts), displayName: uid, avatarUrl: "", border: "none", updatedAt: serverTimestamp(),
            }, { merge: true });
        }
        for (const id of challengeIds) b.update(doc(db, "challenges", id), { [`scores.${uid}`]: increment(pts) });
    }
    return b.commit();
}

console.log("users");
await t("create own user doc", () => assertSucceeds(setDoc(doc(A, "users", "alice"), newUser("Alice"))));
await t("can't create with points", () => assertFails(setDoc(doc(C, "users", "carol"), { ...newUser("Carol"), points: 999 })));
await t("can't create someone else's doc", () => assertFails(setDoc(doc(C, "users", "zed"), newUser("Zed"))));
await assertSucceeds(setDoc(doc(B, "users", "bob"), newUser("Bob")));
await assertSucceeds(setDoc(doc(C, "users", "carol"), newUser("Carol")));
await t("profile update", () => assertSucceeds(updateDoc(doc(A, "users", "alice"), { about: "hi", border: "gold", displayName: "Ally", displayNameLower: "ally" })));
await t("profile update with bad lower name", () => assertFails(updateDoc(doc(A, "users", "alice"), { displayName: "X", displayNameLower: "y" })));
await t("can't set own points", () => assertFails(updateDoc(doc(A, "users", "alice"), { points: 5000 })));
await t("can't edit others", () => assertFails(updateDoc(doc(B, "users", "alice"), { about: "hacked" })));
await t("old-style doc migration (profile fields only)", async () => {
    await env.withSecurityRulesDisabled(c => setDoc(doc(c.firestore(), "users", "olduser"), { points: 7, hitClicks: 2, totalClicks: 3, money: 0, displayName: "Old", avatarUrl: "" }));
    const O = env.authenticatedContext("olduser").firestore();
    await assertSucceeds(updateDoc(doc(O, "users", "olduser"), { displayName: "Old", displayNameLower: "old", border: "none", about: "", avatarUrl: "" }));
});

console.log("play");
await t("valid play batch (10 hits, 30 pts)", () => assertSucceeds(playBatch(A, "alice", 10, 30)));
await t("second write within 2s rejected", () => assertFails(playBatch(A, "alice", 1, 5)));
await sleep(2200);
await t("more than 5 pts per hit rejected", () => assertFails(playBatch(A, "alice", 2, 11)));
await t("inflated leaderboard entry rejected", () => assertFails(playBatch(A, "alice", 2, 10, { entryPts: 100 })));
await t("wrong period key rejected", () => assertFails(playBatch(A, "alice", 2, 10, { period: "d1999-1-1" })));
await t("too many hits rejected", () => assertFails(playBatch(A, "alice", 61, 61)));
await t("valid play after cooldown", () => assertSucceeds(playBatch(A, "alice", 4, 20)));
await t("can't write another user's entry", () => assertFails(setDoc(doc(B, "leaderboards", "all", "entries", "alice"), { score: 1, displayName: "", avatarUrl: "", border: "", updatedAt: serverTimestamp() })));
await sleep(2200);
await assertSucceeds(playBatch(B, "bob", 10, 30));
await t("leaderboard query", async () => {
    const s = await getDocs(query(collection(B, "leaderboards", "all", "entries"), orderBy("score", "desc"), limit(10)));
    if (s.docs[0].id !== "alice" || s.docs[0].data().score !== 50) throw new Error("unexpected order " + JSON.stringify(s.docs.map(x => [x.id, x.data().score])));
});
await t("search by name prefix", async () => {
    const s = await getDocs(query(collection(B, "users"), where("displayNameLower", ">=", "al"), where("displayNameLower", "<=", "al"), orderBy("displayNameLower"), limit(20)));
    if (s.size !== 1) throw new Error("expected 1, got " + s.size);
});
// alice: 50 pts, bob: 30 pts

console.log("red dot");
function redBatch(db, uid, hits, reds, pts) {
    const b = writeBatch(db);
    b.update(doc(db, "users", uid), {
        points: increment(pts), score: increment(pts), hitClicks: increment(hits), redHits: increment(reds),
        totalClicks: increment(hits + reds), lastPlayAt: serverTimestamp(),
    });
    for (const k of periods) b.set(doc(db, "leaderboards", k, "entries", uid), {
        score: increment(pts), displayName: uid, avatarUrl: "", border: "none", updatedAt: serverTimestamp(),
    }, { merge: true });
    return b.commit();
}
await sleep(2200);
await t("red dot penalty (-5, 1 red, 0 hits)", () => assertSucceeds(redBatch(A, "alice", 0, 1, -5)));
await sleep(2200);
await t("mixed: 2 hits (+6) and 1 red (-5) = +1", () => assertSucceeds(redBatch(A, "alice", 2, 1, 1)));
await sleep(2200);
await t("can't claim red dots add points", () => assertFails(redBatch(A, "alice", 0, 3, 10)));
await t("penalty bigger than 64 per red rejected", () => assertFails(redBatch(A, "alice", 0, 1, -65)));
await t("too many reds rejected", () => assertFails(redBatch(A, "alice", 0, 21, -100)));
await t("restore alice to 50", async () => {
    await sleep(2200);
    await assertSucceeds(playBatch(A, "alice", 2, 4));
    const p = (await getDoc(doc(A, "users", "alice"))).data().points;
    if (p !== 50) throw new Error("got " + p);
});

console.log("challenges");
function createChallenge(db, from, to, bet, id, { escrow = true, dur = 5 } = {}) {
    const b = writeBatch(db);
    b.set(doc(db, "challenges", id), {
        from, to, fromName: from, toName: to, participants: [from, to], bet, durationMinutes: dur,
        status: "pending", createdAt: serverTimestamp(), startAt: null,
        scores: { [from]: 0, [to]: 0 }, claimed: { [from]: false, [to]: false }, winner: null,
    });
    if (escrow) b.update(doc(db, "users", from), { points: increment(-bet), lastTx: id });
    return b.commit();
}
await t("bet >= opponent points rejected", () => assertFails(createChallenge(A, "alice", "bob", 30, "c0")));
await t("create without escrow rejected", () => assertFails(createChallenge(A, "alice", "bob", 10, "c0", { escrow: false })));
await t("escrow wrong amount rejected", async () => {
    const b = writeBatch(A);
    b.set(doc(A, "challenges", "c0"), {
        from: "alice", to: "bob", fromName: "a", toName: "b", participants: ["alice", "bob"], bet: 10, durationMinutes: 5,
        status: "pending", createdAt: serverTimestamp(), startAt: null,
        scores: { alice: 0, bob: 0 }, claimed: { alice: false, bob: false }, winner: null,
    });
    b.update(doc(A, "users", "alice"), { points: increment(-1), lastTx: "c0" });
    await assertFails(b.commit());
});
await t("create challenge with escrow (bet 10)", () => assertSucceeds(createChallenge(A, "alice", "bob", 10, "c1")));
await t("alice points now 40", async () => { const p = (await getDoc(doc(A, "users", "alice"))).data().points; if (p !== 40) throw new Error("got " + p); });
await t("anyone signed in can read (history)", () => assertSucceeds(getDoc(doc(C, "challenges", "c1"))));
await t("participant list query", async () => {
    const s = await getDocs(query(collection(B, "challenges"), where("participants", "array-contains", "bob"), orderBy("createdAt", "desc"), limit(50)));
    if (s.size !== 1) throw new Error("got " + s.size);
});
const accept = (db, uid, id, bet) => {
    const b = writeBatch(db);
    b.update(doc(db, "challenges", id), { status: "ready" });
    b.update(doc(db, "users", uid), { points: increment(-bet), lastTx: id });
    return b.commit();
};
await t("challenger can't accept own challenge", () => assertFails(accept(A, "alice", "c1", 10)));
await t("accept without escrow rejected", () => assertFails(updateDoc(doc(B, "challenges", "c1"), { status: "ready" })));
await t("can't accept straight to active", async () => {
    const b = writeBatch(B);
    b.update(doc(B, "challenges", "c1"), { status: "active", startAt: serverTimestamp() });
    b.update(doc(B, "users", "bob"), { points: increment(-10), lastTx: "c1" });
    await assertFails(b.commit());
});
await t("opponent accepts with escrow (ready)", () => assertSucceeds(accept(B, "bob", "c1", 10)));
const startIt = db => updateDoc(doc(db, "challenges", "c1"), { status: "active", startAt: serverTimestamp() });
await t("can't start while both offline", () => assertFails(startIt(A)));
await t("presence: write own", () => assertSucceeds(setDoc(doc(A, "presence", "alice"), { online: true, lastSeen: serverTimestamp() })));
await t("presence: can't write others", () => assertFails(setDoc(doc(A, "presence", "bob"), { online: true, lastSeen: serverTimestamp() })));
await t("presence: must use server time", () => assertFails(setDoc(doc(A, "presence", "alice"), { online: true, lastSeen: Timestamp.fromMillis(Date.now() + 1e9) })));
await t("can't start with one player online", () => assertFails(startIt(A)));
await t("can't start when other is marked offline", async () => {
    await setDoc(doc(B, "presence", "bob"), { online: false, lastSeen: serverTimestamp() });
    await assertFails(startIt(A));
});
await t("can't start when other's heartbeat is stale", async () => {
    await env.withSecurityRulesDisabled(c => setDoc(doc(c.firestore(), "presence", "bob"), { online: true, lastSeen: Timestamp.fromMillis(Date.now() - 120_000) }));
    await assertFails(startIt(A));
});
await t("starts when both online", async () => {
    await setDoc(doc(B, "presence", "bob"), { online: true, lastSeen: serverTimestamp() });
    await assertSucceeds(startIt(A));
});
await sleep(2200);
await t("challenge score via play batch", () => assertSucceeds(playBatch(A, "alice", 3, 15, { challengeIds: ["c1"] })));
await t("can't bump own challenge score directly", () => assertFails(updateDoc(doc(A, "challenges", "c1"), { "scores.alice": increment(100) })));
await t("can't bump opponent's challenge score", async () => {
    await sleep(2200);
    const b = writeBatch(A);
    b.update(doc(A, "users", "alice"), { points: increment(5), score: increment(5), hitClicks: increment(1), totalClicks: increment(1), lastPlayAt: serverTimestamp() });
    b.update(doc(A, "challenges", "c1"), { "scores.bob": increment(5) });
    await assertFails(b.commit());
});
await t("can't finish before end", () => assertFails(updateDoc(doc(A, "challenges", "c1"), { status: "finished", winner: "alice" })));
await t("can't claim active challenge", async () => {
    const b = writeBatch(A);
    b.update(doc(A, "challenges", "c1"), { "claimed.alice": true });
    b.update(doc(A, "users", "alice"), { points: increment(20), lastTx: "c1" });
    await assertFails(b.commit());
});

// Simulate time passing: move startAt 10 minutes into the past
await env.withSecurityRulesDisabled(c => updateDoc(doc(c.firestore(), "challenges", "c1"), { startAt: Timestamp.fromMillis(Date.now() - 10 * 60_000) }));
await t("can't score after end", async () => {
    await sleep(2200);
    await assertFails(playBatch(A, "alice", 1, 5, { challengeIds: ["c1"] }));
});
await t("wrong winner rejected", () => assertFails(updateDoc(doc(B, "challenges", "c1"), { status: "finished", winner: "bob" })));
await t("finish with correct winner", () => assertSucceeds(updateDoc(doc(B, "challenges", "c1"), { status: "finished", winner: "alice" })));
const claim = (db, uid, id, payout, extra = {}) => {
    const b = writeBatch(db);
    b.update(doc(db, "challenges", id), { [`claimed.${uid}`]: true });
    b.update(doc(db, "users", uid), { points: increment(payout), lastTx: id, ...extra });
    return b.commit();
};
await t("winner can't over-claim", () => assertFails(claim(A, "alice", "c1", 50)));
await t("loser can't claim winnings", () => assertFails(claim(B, "bob", "c1", 20)));
await t("winner claims 2x bet", () => assertSucceeds(claim(A, "alice", "c1", 20, { challengeWins: increment(1) })));
await t("winner can't claim twice", () => assertFails(claim(A, "alice", "c1", 20)));
await t("loser records loss", () => assertSucceeds(claim(B, "bob", "c1", 0, { challengeLosses: increment(1) })));
await t("balances: alice 40-0+15+20=75? (alice had 40, +15 play, +20)", async () => {
    const a = (await getDoc(doc(A, "users", "alice"))).data().points;
    const b = (await getDoc(doc(B, "users", "bob"))).data().points;
    if (a !== 75 || b !== 20) throw new Error(`alice ${a}, bob ${b}`);
});

console.log("decline / cancel refunds");
await t("create c2 (bet 5)", () => assertSucceeds(createChallenge(A, "alice", "bob", 5, "c2")));
await t("challenger can't decline", () => assertFails(updateDoc(doc(A, "challenges", "c2"), { status: "declined" })));
await t("opponent declines", () => assertSucceeds(updateDoc(doc(B, "challenges", "c2"), { status: "declined" })));
await t("opponent can't claim refund", () => assertFails(claim(B, "bob", "c2", 5)));
await t("challenger refund", () => assertSucceeds(claim(A, "alice", "c2", 5)));
await t("create c3 then cancel + refund", async () => {
    await assertSucceeds(createChallenge(A, "alice", "bob", 7, "c3"));
    await assertFails(updateDoc(doc(B, "challenges", "c3"), { status: "cancelled" }));
    await assertSucceeds(updateDoc(doc(A, "challenges", "c3"), { status: "cancelled" }));
    await assertSucceeds(claim(A, "alice", "c3", 7));
});
await t("friendly challenge with 0-point opponent", () => assertSucceeds(createChallenge(A, "alice", "carol", 0, "c4")));
await t("bet with 0-point opponent rejected", () => assertFails(createChallenge(A, "alice", "carol", 1, "c5")));

console.log("tie");
await env.withSecurityRulesDisabled(c => setDoc(doc(c.firestore(), "challenges", "c6"), {
    from: "alice", to: "bob", fromName: "a", toName: "b", participants: ["alice", "bob"], bet: 4, durationMinutes: 1,
    status: "active", createdAt: Timestamp.now(), startAt: Timestamp.fromMillis(Date.now() - 120_000),
    scores: { alice: 9, bob: 9 }, claimed: { alice: false, bob: false }, winner: null,
}));
await t("tie finish", () => assertSucceeds(updateDoc(doc(A, "challenges", "c6"), { status: "finished", winner: "tie" })));
await t("tie refund", () => assertSucceeds(claim(B, "bob", "c6", 4)));
await t("tie can't take double", () => assertFails(claim(A, "alice", "c6", 8)));

console.log("rewards / admin");
await env.withSecurityRulesDisabled(c => setDoc(doc(c.firestore(), "admins", "admin1"), {}));
await t("non-admin can't edit rewards", () => assertFails(setDoc(doc(A, "rewards", String(y)), { tiers: [] })));
await t("admin edits rewards", () => assertSucceeds(setDoc(doc(ADMIN, "rewards", String(y)), { tiers: [{ fromRank: 1, toRank: 1, title: "Crown", description: "" }] })));
await t("anyone reads rewards", () => assertSucceeds(getDoc(doc(C, "rewards", String(y)))));
await t("admin grants winnings", () => assertSucceeds(updateDoc(doc(ADMIN, "users", "alice"), { winnings: [{ year: y, rank: 1, title: "Crown" }] })));
await t("user can't grant self winnings", () => assertFails(updateDoc(doc(B, "users", "bob"), { winnings: [{ year: y, rank: 1, title: "Crown" }] })));
await t("can't make self admin", () => assertFails(setDoc(doc(A, "admins", "alice"), {})));

console.log("admin stats");
await t("admin edits stats", () => assertSucceeds(updateDoc(doc(ADMIN, "users", "bob"), { points: 0, score: 3, hitClicks: 1, totalClicks: 2 })));
await t("admin sets all-time entry", () => assertSucceeds(setDoc(doc(ADMIN, "leaderboards", "all", "entries", "bob"), { score: 3, displayName: "bob", avatarUrl: "", border: "none", updatedAt: serverTimestamp() }, { merge: true })));
await t("admin clears leaderboard entry", async () => {
    const { deleteDoc } = await import("firebase/firestore");
    await assertSucceeds(deleteDoc(doc(ADMIN, "leaderboards", periods[3], "entries", "bob")));
});
await t("non-admin can't edit others' stats", () => assertFails(updateDoc(doc(C, "users", "bob"), { points: 999 })));
await t("user can't set isAdmin on self", () => assertFails(updateDoc(doc(C, "users", "carol"), { isAdmin: true })));
await env.withSecurityRulesDisabled(c => updateDoc(doc(c.firestore(), "users", "carol"), { isAdmin: true }));
await t("isAdmin field on user doc grants admin", () => assertSucceeds(updateDoc(doc(C, "users", "bob"), { points: 7 })));

console.log("prestige");
const prestige = db => updateDoc(doc(db, "users", "carol"), { points: increment(-1000000000), prestige: increment(1), lastPrestigeAt: serverTimestamp() });
await env.withSecurityRulesDisabled(c => updateDoc(doc(c.firestore(), "users", "carol"), { points: 999999999, isAdmin: false }));
await t("can't prestige below 1B", () => assertFails(prestige(C)));
await env.withSecurityRulesDisabled(c => updateDoc(doc(c.firestore(), "users", "carol"), { points: 1000000042 }));
await t("prestige at 1B", () => assertSucceeds(prestige(C)));
await t("points reset (42 left), prestige 1", async () => {
    const d = (await getDoc(doc(C, "users", "carol"))).data();
    if (d.points !== 42 || d.prestige !== 1) throw new Error(JSON.stringify(d));
});
await env.withSecurityRulesDisabled(c => updateDoc(doc(c.firestore(), "users", "carol"), { points: 1000000000 }));
await t("can't gain 2 prestige at once", () => assertFails(updateDoc(doc(C, "users", "carol"), { points: increment(-1000000000), prestige: increment(2), lastPrestigeAt: serverTimestamp() })));
await t("can't prestige without losing points", () => assertFails(updateDoc(doc(C, "users", "carol"), { prestige: increment(1), lastPrestigeAt: serverTimestamp() })));
await t("can't set own prestige", () => assertFails(updateDoc(doc(B, "users", "bob"), { prestige: 99 })));

console.log("shop");
const { arrayUnion } = await import("firebase/firestore");
const S = env.authenticatedContext("shopper").firestore();
await env.withSecurityRulesDisabled(c => setDoc(doc(c.firestore(), "users", "shopper"), { ...newUser("Shopper"), points: 2000, createdAt: Timestamp.now() }));
const buyB = (id, price) => updateDoc(doc(S, "users", "shopper"), { points: increment(-price), ownedBorders: arrayUnion(id), lastPurchase: id });
await t("buy border at correct price", () => assertSucceeds(buyB("mono", 500)));
await t("can't buy border cheaper", () => assertFails(buyB("smoke", 1)));
await t("can't buy same border twice", () => assertFails(buyB("mono", 500)));
await t("can't afford border", () => assertFails(buyB("ocean", 5000)));
await t("can't add border for free", () => assertFails(updateDoc(doc(S, "users", "shopper"), { ownedBorders: arrayUnion("celestial"), lastPurchase: "celestial" })));
await t("equip owned shop border", () => assertSucceeds(updateDoc(doc(S, "users", "shopper"), { border: "mono" })));
await t("can't equip unowned shop border", () => assertFails(updateDoc(doc(S, "users", "shopper"), { border: "celestial" })));
await t("free border still equips", () => assertSucceeds(updateDoc(doc(S, "users", "shopper"), { border: "gold" })));
// 1500 left
const buyP = (id, price, val) => updateDoc(doc(S, "users", "shopper"), { points: increment(-price), [`powerups.${id}`]: val, lastPurchase: id });
await t("buy 2x for 300", () => assertSucceeds(buyP("double", 300, { start: serverTimestamp(), seconds: 60 })));
await t("can't buy powerup cheaper", () => assertFails(buyP("slow", 10, { start: serverTimestamp(), seconds: 60 })));
await t("can't buy 10 minutes for price of 1", () => assertFails(buyP("slow", 120, { start: serverTimestamp(), seconds: 600 })));
const cur = (await getDoc(doc(S, "users", "shopper"))).data().powerups.double;
await t("stack 2x (+60s)", () => assertSucceeds(buyP("double", 300, { start: cur.start, seconds: 120 })));
await t("can't stack +120s for one purchase", () => assertFails(buyP("double", 300, { start: cur.start, seconds: 240 })));
await t("can't backdate a fresh start", () => assertFails(buyP("big", 120, { start: Timestamp.fromMillis(Date.now() + 3600_000), seconds: 60 })));
await env.withSecurityRulesDisabled(c => updateDoc(doc(c.firestore(), "users", "shopper"), { "powerups.slow": { start: Timestamp.fromMillis(Date.now() - 600_000), seconds: 60 } }));
await t("can't extend an expired powerup", () => assertFails(buyP("slow", 120, { start: Timestamp.fromMillis(Date.now() - 600_000), seconds: 120 })));
await t("restart expired powerup", () => assertSucceeds(buyP("slow", 120, { start: serverTimestamp(), seconds: 60 })));
await sleep(2200);
await t("2x lets 10 pts per hit", () => assertSucceeds(playBatch(S, "shopper", 2, 20)));
await sleep(2200);
await t("2x still caps at 10 per hit", () => assertFails(playBatch(S, "shopper", 2, 21)));
await t("no 2x: 10 per hit rejected", async () => {
    await sleep(2200);
    await assertFails(playBatch(B, "bob", 2, 20));
});
await env.withSecurityRulesDisabled(c => updateDoc(doc(c.firestore(), "users", "shopper"), { "powerups.double": { start: Timestamp.fromMillis(Date.now() - 600_000), seconds: 60 } }));
await t("expired 2x: 10 per hit rejected", () => assertFails(playBatch(S, "shopper", 2, 20)));
// 780 left
await t("can't buy freeze cheaper", () => assertFails(buyP("freeze", 1, { start: serverTimestamp(), seconds: 60 })));
await t("buy 3x for 700", () => assertSucceeds(buyP("triple", 700, { start: serverTimestamp(), seconds: 60 })));
await sleep(2200);
await t("3x lets 15 pts per hit", () => assertSucceeds(playBatch(S, "shopper", 2, 30)));
await sleep(2200);
await t("3x still caps at 15 per hit", () => assertFails(playBatch(S, "shopper", 2, 31)));

console.log("cosmetics");
const K = env.authenticatedContext("kit").firestore();
await env.withSecurityRulesDisabled(c => setDoc(doc(c.firestore(), "users", "kit"), { ...newUser("Kit"), points: 200000, createdAt: Timestamp.now() }));
const buyI = (id, price) => updateDoc(doc(K, "users", "kit"), { points: increment(-price), ownedItems: arrayUnion(id), lastPurchase: id });
await t("buy cursor", () => assertSucceeds(buyI("cursor:ring", 1000)));
await t("wrong price rejected", () => assertFails(buyI("dot:silver", 1)));
await t("unknown item rejected", () => assertFails(buyI("dot:free", 0)));
await t("can't afford dot upload", () => assertFails(buyI("dot:upload", 300000)));
await t("equip owned cursor", () => assertSucceeds(updateDoc(doc(K, "users", "kit"), { "equipped.cursor": "cursor:ring" })));
await t("equip default always ok", () => assertSucceeds(updateDoc(doc(K, "users", "kit"), { "equipped.bg": "bg:default" })));
await t("can't equip unowned bg", () => assertFails(updateDoc(doc(K, "users", "kit"), { "equipped.bg": "bg:particles" })));
await t("can't equip item in wrong slot", () => assertFails(updateDoc(doc(K, "users", "kit"), { "equipped.dot": "cursor:ring" })));
await t("can't save design without designer", () => assertFails(updateDoc(doc(K, "users", "kit"), { "custom.dot": { fill: "#ffffff" } })));
await t("buy dot designer", () => assertSucceeds(buyI("dot:custom", 150000)));
await t("save design + wear", () => assertSucceeds(updateDoc(doc(K, "users", "kit"), { "custom.dot": { fill: "#ff00ff", pattern: "stripes" }, "equipped.dot": "dot:custom" })));
await t("can't set upload url without upload item", () => assertFails(updateDoc(doc(K, "users", "kit"), { "custom.bgUrl": "https://x/y.jpg" })));
await t("new icon for free rejected", () => assertFails(updateDoc(doc(K, "users", "kit"), { avatarIcon: "cat:#ffffff:#2e2e2e", avatarUrl: "" })));
await t("new icon for 10 points", () => assertSucceeds(updateDoc(doc(K, "users", "kit"), { avatarIcon: "cat:#ffffff:#2e2e2e", avatarUrl: "", points: increment(-10) })));
await t("icon for 5 points rejected", () => assertFails(updateDoc(doc(K, "users", "kit"), { avatarIcon: "dog:#ffffff:#2e2e2e", points: increment(-5) })));
await t("removing icon is free", async () => {
    await assertSucceeds(updateDoc(doc(K, "users", "kit"), { avatarIcon: "" }));
    await assertSucceeds(updateDoc(doc(K, "users", "kit"), { avatarIcon: "cat:#ffffff:#2e2e2e", points: increment(-10) }));
});
await t("profile icon too long rejected", () => assertFails(updateDoc(doc(K, "users", "kit"), { avatarIcon: "x".repeat(60) })));
await sleep(2200);
await t("leaderboard entry with avatarIcon", async () => {
    const b = writeBatch(K);
    b.update(doc(K, "users", "kit"), { points: increment(5), score: increment(5), hitClicks: increment(1), totalClicks: increment(1), lastPlayAt: serverTimestamp() });
    b.set(doc(K, "leaderboards", "all", "entries", "kit"), { score: increment(5), displayName: "Kit", avatarUrl: "", avatarIcon: "cat:#ffffff:#2e2e2e", border: "none", updatedAt: serverTimestamp() }, { merge: true });
    await assertSucceeds(b.commit());
});

console.log("banners");
await t("can't equip unowned banner", () => assertFails(updateDoc(doc(K, "users", "kit"), { "equipped.banner": "banner:galaxy" })));
await t("buy banner", () => assertSucceeds(buyI("banner:aurora", 10000)));
await t("banner wrong price rejected", () => assertFails(buyI("banner:galaxy", 100)));
await t("equip banner", () => assertSucceeds(updateDoc(doc(K, "users", "kit"), { "equipped.banner": "banner:aurora" })));
await t("can't set banner upload without item", () => assertFails(updateDoc(doc(K, "users", "kit"), { "custom.bannerUrl": "https://x/b.jpg" })));

console.log("admin leaderboards");
function boardBatch(db, uid, board) {
    const b = writeBatch(db);
    b.update(doc(db, "users", uid), { points: increment(5), score: increment(5), hitClicks: increment(1), totalClicks: increment(1), lastPlayAt: serverTimestamp() });
    b.set(doc(db, board, "all", "entries", uid), { score: increment(5), displayName: uid, avatarUrl: "", border: "none", updatedAt: serverTimestamp() }, { merge: true });
    return b.commit();
}
await env.withSecurityRulesDisabled(c => setDoc(doc(c.firestore(), "users", "admin1"), { ...newUser("Boss"), createdAt: Timestamp.now() }));
await t("admin can't play onto player board", () => assertFails(boardBatch(ADMIN, "admin1", "leaderboards")));
await t("admin plays onto admin board", () => assertSucceeds(boardBatch(ADMIN, "admin1", "adminLeaderboards")));
await sleep(2200);
await t("player can't play onto admin board", () => assertFails(boardBatch(K, "kit", "adminLeaderboards")));
await t("players can't read admin board", () => assertFails(getDoc(doc(A, "adminLeaderboards", "all", "entries", "admin1"))));
await t("admins can read admin board", () => assertSucceeds(getDoc(doc(ADMIN, "adminLeaderboards", "all", "entries", "admin1"))));
await t("admin can clear own old player entry", async () => {
    await env.withSecurityRulesDisabled(c => setDoc(doc(c.firestore(), "leaderboards", "all", "entries", "admin1"), { score: 5 }));
    const { deleteDoc } = await import("firebase/firestore");
    await assertSucceeds(deleteDoc(doc(ADMIN, "leaderboards", "all", "entries", "admin1")));
});

console.log("streaks");
const T = env.authenticatedContext("streaker").firestore();
await env.withSecurityRulesDisabled(c => setDoc(doc(c.firestore(), "users", "streaker"), { ...newUser("Streaker"), createdAt: Timestamp.now() }));
function streakBatch(hits, misses, cur, best, entryBest, board = "streakBoards") {
    const b = writeBatch(T);
    const u = { points: increment(hits * 3), score: increment(hits * 3), hitClicks: increment(hits), totalClicks: increment(hits + misses), lastPlayAt: serverTimestamp(), curStreak: cur };
    if (best !== null) u.bestStreak = best;
    b.update(doc(T, "users", "streaker"), u);
    if (hits) b.set(doc(T, "leaderboards", "all", "entries", "streaker"), { score: increment(hits * 3), displayName: "S", avatarUrl: "", border: "none", updatedAt: serverTimestamp() }, { merge: true });
    if (entryBest !== null) b.set(doc(T, board, "all", "entries", "streaker"), { best: entryBest, displayName: "S", avatarUrl: "", avatarIcon: "", border: "none", updatedAt: serverTimestamp() });
    return b.commit();
}
await t("10 hits -> streak 10 + board entry", () => assertSucceeds(streakBatch(10, 0, 10, 10, 10)));
await sleep(2200);
await t("can't claim streak longer than hits", () => assertFails(streakBatch(5, 0, 15, 15, 15 + 1)));
await sleep(200);
await t("can't claim board best beyond cur+hits", () => assertFails(streakBatch(5, 0, 15, 15, 16)));
await t("continue streak 10 + 5 = 15", () => assertSucceeds(streakBatch(5, 0, 15, 15, 15)));
await sleep(2200);
await t("with a miss, cur can't exceed hits", () => assertFails(streakBatch(3, 1, 18, null, null)));
await t("with a miss, cur <= hits ok", async () => {
    await sleep(100);
    await assertSucceeds(streakBatch(3, 1, 2, null, null));
});
await sleep(2200);
await t("board best can't go down", () => assertFails(streakBatch(4, 0, 6, null, 6)));
await sleep(200);
await t("bestStreak can't go down", () => assertFails(streakBatch(4, 0, 6, 6, null)));
await t("non-admin can't write admin streak board", async () => {
    await sleep(2200);
    await assertFails(streakBatch(1, 0, 3, null, 30, "adminStreakBoards"));
});
await t("can't write streak entry without playing", () => assertFails(setDoc(doc(T, "streakBoards", "all", "entries", "streaker"), { best: 99, displayName: "S", avatarUrl: "", border: "none", updatedAt: serverTimestamp() })));
await t("streak board query", async () => {
    const q = await getDocs(query(collection(T, "streakBoards", "all", "entries"), orderBy("best", "desc"), limit(10)));
    if (q.docs[0]?.data().best !== 15) throw new Error("got " + JSON.stringify(q.docs.map(d => d.data().best)));
});

console.log("streak multiplier");
const M = env.authenticatedContext("multi").firestore();
await env.withSecurityRulesDisabled(c => setDoc(doc(c.firestore(), "users", "multi"), { ...newUser("Multi"), createdAt: Timestamp.now() }));
function multBatch(hits, pts, cur) {
    const b = writeBatch(M);
    b.update(doc(M, "users", "multi"), { points: increment(pts), score: increment(pts), hitClicks: increment(hits), totalClicks: increment(hits), lastPlayAt: serverTimestamp(), curStreak: cur });
    b.set(doc(M, "leaderboards", "all", "entries", "multi"), { score: increment(pts), displayName: "M", avatarUrl: "", border: "none", updatedAt: serverTimestamp() }, { merge: true });
    return b.commit();
}
await t("no streak: 10 pts per hit rejected", () => assertFails(multBatch(5, 50, 5)));
await env.withSecurityRulesDisabled(c => updateDoc(doc(c.firestore(), "users", "multi"), { curStreak: 5, lastPlayAt: Timestamp.fromMillis(Date.now() - 10_000) }));
await t("streak 5 + 10 hits reaches 15: 2x allowed", () => assertSucceeds(multBatch(10, 100, 15)));
await sleep(2200);
await t("but not 3x", () => assertFails(multBatch(10, 150, 25)));
await env.withSecurityRulesDisabled(c => updateDoc(doc(c.firestore(), "users", "multi"), { curStreak: 45, lastPlayAt: Timestamp.fromMillis(Date.now() - 10_000) }));
await t("streak 45 + 10 hits reaches 55: 3x allowed", () => assertSucceeds(multBatch(10, 150, 55)));
await sleep(2200);
await t("but not 4x", () => assertFails(multBatch(10, 200, 65)));
await env.withSecurityRulesDisabled(c => updateDoc(doc(c.firestore(), "users", "multi"), { curStreak: 95, lastPlayAt: Timestamp.fromMillis(Date.now() - 10_000) }));
await t("streak 95 + 10 hits reaches 100: 4x allowed", () => assertSucceeds(multBatch(10, 200, 105)));
await sleep(2200);
await t("but not 5x", () => assertFails(multBatch(10, 250, 115)));
await env.withSecurityRulesDisabled(c => updateDoc(doc(c.firestore(), "users", "multi"), { curStreak: 495, lastPlayAt: Timestamp.fromMillis(Date.now() - 10_000) }));
await t("streak 500 reachable: 5x allowed (25/hit)", () => assertSucceeds(multBatch(10, 250, 505)));
await sleep(2200);
await t("5x + 2x not without power-up", () => assertFails(multBatch(10, 500, 515)));

console.log("miss penalty");
const P = env.authenticatedContext("misser").firestore();
await env.withSecurityRulesDisabled(c => setDoc(doc(c.firestore(), "users", "misser"), { ...newUser("Misser"), points: 100, score: 100, createdAt: Timestamp.now() }));
function missBatch(misses, pts) {
    const b = writeBatch(P);
    b.update(doc(P, "users", "misser"), { points: increment(pts), score: increment(pts), totalClicks: increment(misses), lastPlayAt: serverTimestamp() });
    if (pts) b.set(doc(P, "leaderboards", "all", "entries", "misser"), { score: increment(pts), displayName: "M", avatarUrl: "", border: "none", updatedAt: serverTimestamp() }, { merge: true });
    return b.commit();
}
await t("5 misses -> -1 allowed", () => assertSucceeds(missBatch(5, -1)));
await sleep(2200);
await t("can't lose more than 1 per miss", () => assertFails(missBatch(2, -3)));
await t("25 misses -> -5 allowed", async () => { await sleep(100); await assertSucceeds(missBatch(25, -5)); });
await sleep(2200);
await t("misses can't add points", () => assertFails(missBatch(10, 1)));

console.log("red escalation + negative points");
const R = env.authenticatedContext("redrun").firestore();
await env.withSecurityRulesDisabled(c => setDoc(doc(c.firestore(), "users", "redrun"), { ...newUser("RedRun"), points: 3, score: 3, createdAt: Timestamp.now() }));
function redRunBatch(reds, pts) {
    const b = writeBatch(R);
    b.update(doc(R, "users", "redrun"), { points: increment(pts), score: increment(pts), redHits: increment(reds), totalClicks: increment(reds), lastPlayAt: serverTimestamp() });
    b.set(doc(R, "leaderboards", "all", "entries", "redrun"), { score: increment(pts), displayName: "R", avatarUrl: "", border: "none", updatedAt: serverTimestamp() }, { merge: true });
    return b.commit();
}
await t("7 reds in a row: 1+2+4+8+16+32+64 = -127, goes negative", () => assertSucceeds(redRunBatch(7, -127)));
await t("balance is negative", async () => {
    const pts = (await getDoc(doc(R, "users", "redrun"))).data().points;
    if (pts !== -124) throw new Error("got " + pts);
});
await sleep(2200);
await t("more than 64 for one red rejected", () => assertFails(redRunBatch(1, -65)));
await t("exactly 64 for one red ok", async () => { await sleep(100); await assertSucceeds(redRunBatch(1, -64)); });

console.log("abort ready challenge");
await env.withSecurityRulesDisabled(c => setDoc(doc(c.firestore(), "challenges", "c9"), {
    from: "alice", to: "bob", fromName: "a", toName: "b", participants: ["alice", "bob"], bet: 3, durationMinutes: 5,
    status: "ready", createdAt: Timestamp.now(), startAt: null,
    scores: { alice: 0, bob: 0 }, claimed: { alice: false, bob: false }, winner: null,
}));
await t("non-participant can't abort", () => assertFails(updateDoc(doc(C, "challenges", "c9"), { status: "aborted" })));
await t("participant aborts ready challenge", () => assertSucceeds(updateDoc(doc(B, "challenges", "c9"), { status: "aborted" })));
await t("both get refunds after abort", async () => {
    await sleep(100);
    await assertSucceeds(claim(A, "alice", "c9", 3));
    await assertSucceeds(claim(B, "bob", "c9", 3));
});
await t("challenge longer than 5 min rejected", () => assertFails(createChallenge(A, "alice", "bob", 0, "c10", { dur: 6 })));
await t("5 min challenge ok", () => assertSucceeds(createChallenge(A, "alice", "bob", 0, "c11", { dur: 5 })));

console.log("friends");
const F = env.authenticatedContext("fa").firestore();
const G = env.authenticatedContext("fb").firestore();
const H = env.authenticatedContext("fc").firestore();
for (const u of ["fa", "fb", "fc"]) await env.withSecurityRulesDisabled(c => setDoc(doc(c.firestore(), "users", u), { ...newUser(u), createdAt: Timestamp.now() }));
const freq = (db, from, to, extra = {}) => setDoc(doc(db, "friendships", [from, to].sort().join("_")), {
    members: [from, to].sort(), from, to, fromName: from, toName: to, status: "pending",
    createdAt: serverTimestamp(), respondedAt: null, ...extra,
});
await t("can't send request as someone else", () => assertFails(freq(F, "fb", "fc")));
await t("can't use unsorted id", () => assertFails(setDoc(doc(F, "friendships", "fb_fa"), {
    members: ["fa", "fb"], from: "fa", to: "fb", fromName: "a", toName: "b", status: "pending", createdAt: serverTimestamp(), respondedAt: null })));
await t("can't send already accepted", () => assertFails(freq(F, "fa", "fb", { status: "accepted" })));
await t("send friend request", () => assertSucceeds(freq(F, "fa", "fb")));
await t("sender can't accept own request", () => assertFails(updateDoc(doc(F, "friendships", "fa_fb"), { status: "accepted", respondedAt: serverTimestamp() })));
await t("outsider can't accept", () => assertFails(updateDoc(doc(H, "friendships", "fa_fb"), { status: "accepted", respondedAt: serverTimestamp() })));
await t("receiver declines", () => assertSucceeds(updateDoc(doc(G, "friendships", "fa_fb"), { status: "declined", respondedAt: serverTimestamp() })));
await t("declined sender must wait to ask again", () => assertFails(updateDoc(doc(F, "friendships", "fa_fb"), {
    from: "fa", to: "fb", fromName: "a", toName: "b", status: "pending", createdAt: serverTimestamp(), respondedAt: null })));
await t("the other player can ask right away", () => assertSucceeds(updateDoc(doc(G, "friendships", "fa_fb"), {
    from: "fb", to: "fa", fromName: "b", toName: "a", status: "pending", createdAt: serverTimestamp(), respondedAt: null })));
await t("accept", () => assertSucceeds(updateDoc(doc(F, "friendships", "fa_fb"), { status: "accepted", respondedAt: serverTimestamp() })));
await t("count friends query", async () => {
    const { getCountFromServer } = await import("firebase/firestore");
    const n = (await getCountFromServer(query(collection(H, "friendships"), where("members", "array-contains", "fa"), where("status", "==", "accepted")))).data().count;
    if (n !== 1) throw new Error("got " + n);
});

console.log("pings");
const ping = (db, from, to, count, windowStart) => setDoc(doc(db, "pings", `${from}_${to}`), {
    from, to, fromName: from, count, windowStart, lastAt: serverTimestamp(),
});
const pingMore = (db, from, to, count) => updateDoc(doc(db, "pings", `${from}_${to}`), { count, lastAt: serverTimestamp() });
await t("can't ping a non-friend", () => assertFails(ping(F, "fa", "fc", 1, serverTimestamp())));
await t("ping a friend", () => assertSucceeds(ping(F, "fa", "fb", 1, serverTimestamp())));
await t("can't ping again within 2s", () => assertFails(pingMore(F, "fa", "fb", 2)));
await t("can't skip the count", async () => { await sleep(2100); await assertFails(pingMore(F, "fa", "fb", 5)); });
await t("ping 2..5 in the same minute", async () => {
    for (let n = 2; n <= 5; n++) { await sleep(2100); await assertSucceeds(pingMore(F, "fa", "fb", n)); }
});
await t("6th ping is a timeout", async () => { await sleep(2100); await assertFails(pingMore(F, "fa", "fb", 6)); });
await t("can't start a new window during the timeout", () => assertFails(ping(F, "fa", "fb", 1, serverTimestamp())));
await t("after the timeout a new window works", async () => {
    await env.withSecurityRulesDisabled(c => updateDoc(doc(c.firestore(), "pings", "fa_fb"), {
        windowStart: Timestamp.fromMillis(Date.now() - 301_000), lastAt: Timestamp.fromMillis(Date.now() - 250_000) }));
    await assertSucceeds(ping(F, "fa", "fb", 1, serverTimestamp()));
});
await t("receiver lists pings to them", async () => {
    const s = await getDocs(query(collection(G, "pings"), where("to", "==", "fb")));
    if (s.size !== 1) throw new Error("got " + s.size);
});
await t("outsider can't read pings", () => assertFails(getDoc(doc(H, "pings", "fa_fb"))));
await t("sender can read missing own ping doc", () => assertSucceeds(getDoc(doc(G, "pings", "fb_fa"))));

console.log("follow");
await t("follow friends", () => assertSucceeds(updateDoc(doc(F, "users", "fa"), { following: ["fb"] })));
await t("can't follow more than 5", () => assertFails(updateDoc(doc(F, "users", "fa"), { following: ["1", "2", "3", "4", "5", "6"] })));
await t("can't follow self", () => assertFails(updateDoc(doc(F, "users", "fa"), { following: ["fa"] })));

console.log("accuracy");
const AC = env.authenticatedContext("acc").firestore();
await env.withSecurityRulesDisabled(c => setDoc(doc(c.firestore(), "users", "acc"), { ...newUser("Acc"), hitClicks: 90, totalClicks: 95, createdAt: Timestamp.now() }));
const accBatch = (hits, clicks, accuracy) => {
    const b = writeBatch(AC);
    const u = { points: increment(hits), score: increment(hits), hitClicks: increment(hits), totalClicks: increment(clicks), lastPlayAt: serverTimestamp() };
    if (accuracy !== undefined) u.accuracy = accuracy;
    b.update(doc(AC, "users", "acc"), u);
    if (hits) for (const k of periods) b.set(doc(AC, "leaderboards", k, "entries", "acc"), { score: increment(hits), displayName: "A", avatarUrl: "", border: "none", updatedAt: serverTimestamp() }, { merge: true });
    return b.commit();
};
await t("under 100 clicks accuracy stays 0", () => assertSucceeds(accBatch(2, 2, 0)));
await t("wrong accuracy rejected", async () => { await sleep(2100); await assertFails(accBatch(5, 6, 10000)); });
// 97 + 5 hits = 102 hits? no: 92 hits / 97 clicks -> +5 hits +6 clicks = 97/103
await t("correct accuracy accepted (97/103 = 9417)", () => assertSucceeds(accBatch(5, 6, Math.trunc(97 * 10000 / 103))));
await t("missing accuracy rejected once over 100 clicks", async () => { await sleep(2100); await assertFails(accBatch(1, 1)); });

console.log("extra dot power-up");
await env.withSecurityRulesDisabled(c => updateDoc(doc(c.firestore(), "users", "acc"), { points: 1000 }));
await t("buy extra dot slot", () => assertSucceeds(updateDoc(doc(AC, "users", "acc"), {
    points: increment(-200), "powerups.multi1": { start: serverTimestamp(), seconds: 60 }, lastPurchase: "multi1" })));
await t("wrong price rejected", () => assertFails(updateDoc(doc(AC, "users", "acc"), {
    points: increment(-100), "powerups.multi2": { start: serverTimestamp(), seconds: 60 }, lastPurchase: "multi2" })));
await t("no 5th extra slot", () => assertFails(updateDoc(doc(AC, "users", "acc"), {
    points: increment(-200), "powerups.multi5": { start: serverTimestamp(), seconds: 60 }, lastPurchase: "multi5" })));


console.log("golden dot");
const GD = env.authenticatedContext("gold").firestore();
await env.withSecurityRulesDisabled(c => setDoc(doc(c.firestore(), "users", "gold"), { ...newUser("Gold"), createdAt: Timestamp.now() }));
function goldBatch(hits, golds, pts, { lastGoldAt = true } = {}) {
    const b = writeBatch(GD);
    const u = { points: increment(pts), score: increment(pts), hitClicks: increment(hits), totalClicks: increment(hits), lastPlayAt: serverTimestamp() };
    if (golds) u.goldHits = increment(golds);
    if (lastGoldAt && golds) u.lastGoldAt = serverTimestamp();
    b.update(doc(GD, "users", "gold"), u);
    for (const k of periods) b.set(doc(GD, "leaderboards", k, "entries", "gold"), { score: increment(pts), displayName: "G", avatarUrl: "", border: "none", updatedAt: serverTimestamp() }, { merge: true });
    return b.commit();
}
await t("golden dot worth 1000 accepted", () => assertSucceeds(goldBatch(1, 1, 1000)));
await sleep(2200);
await t("second golden dot within a minute rejected", () => assertFails(goldBatch(1, 1, 500)));
await t("1000 points without a golden dot rejected", () => assertFails(goldBatch(1, 0, 1000)));
await env.withSecurityRulesDisabled(c => updateDoc(doc(c.firestore(), "users", "gold"), { lastGoldAt: Timestamp.fromMillis(Date.now() - 61_000), lastPlayAt: Timestamp.fromMillis(Date.now() - 10_000) }));
await t("two golden dots in one write rejected", () => assertFails(goldBatch(2, 2, 2000)));
await t("golden dot over 1000 rejected", () => assertFails(goldBatch(1, 1, 1001)));
await t("golden dot without lastGoldAt rejected", () => assertFails(goldBatch(1, 1, 800, { lastGoldAt: false })));
await t("golden dot + white hits accepted", () => assertSucceeds(goldBatch(5, 1, 1000 + 4 * 5)));
await sleep(2200);
await t("can't bump lastGoldAt without a golden dot", () => assertFails(updateDoc(doc(GD, "users", "gold"), {
    points: increment(1), score: increment(1), hitClicks: increment(1), totalClicks: increment(1), lastPlayAt: serverTimestamp(), lastGoldAt: serverTimestamp() })));

console.log("missions");
const MS = env.authenticatedContext("miss1").firestore();
await env.withSecurityRulesDisabled(c => setDoc(doc(c.firestore(), "users", "miss1"), { ...newUser("Mi"), points: 50, createdAt: Timestamp.now() }));
// missions follow Eastern time: the rules accept the day by EST (UTC-5) or EDT (UTC-4)
const dayN = Math.trunc((Date.now() - 18000000) / 86400000);
const weekN = Math.floor((dayN + 3) / 7);
function claimM(mission, reward, { claimReward = reward, cid = `miss1_${mission}` } = {}) {
    const b = writeBatch(MS);
    b.set(doc(MS, "missionClaims", cid), { uid: "miss1", mission, reward: claimReward, at: serverTimestamp() });
    b.update(doc(MS, "users", "miss1"), { points: increment(reward), lastMission: mission });
    return b.commit();
}
await t("claim daily slot 0 (100)", () => assertSucceeds(claimM(`d${dayN}-0`, 100)));
await t("claim same mission twice rejected", () => assertFails(claimM(`d${dayN}-0`, 100)));
await t("claim weekly slot 2 (5000)", () => assertSucceeds(claimM(`w${weekN}-2`, 5000)));
await t("wrong reward rejected", () => assertFails(claimM(`d${dayN}-1`, 500)));
await t("tomorrow's mission (2 days by EST) rejected", () => assertFails(claimM(`d${dayN + 2}-1`, 250)));
await t("yesterday's mission rejected", () => assertFails(claimM(`d${dayN - 1}-1`, 250)));
await t("last week's mission rejected", () => assertFails(claimM(`w${weekN - 1}-0`, 1000)));
await t("slot 3 rejected", () => assertFails(claimM(`d${dayN}-3`, 100)));
await t("claim doc for someone else rejected", () => assertFails(claimM(`d${dayN}-2`, 500, { cid: `alice_d${dayN}-2` })));
await t("points without a claim doc rejected", () => assertFails(updateDoc(doc(MS, "users", "miss1"), { points: increment(250), lastMission: `d${dayN}-1` })));
await t("claim daily slot 1 (250)", () => assertSucceeds(claimM(`d${dayN}-1`, 250)));
await t("read own claim", () => assertSucceeds(getDoc(doc(MS, "missionClaims", `miss1_d${dayN}-0`))));
await t("can't read others' claims", () => assertFails(getDoc(doc(A, "missionClaims", `miss1_d${dayN}-0`))));
await t("save mission progress", () => assertSucceeds(setDoc(doc(MS, "missionProgress", "miss1"), { progress: { [`d${dayN}-2`]: 40 }, claimed: [], updatedAt: serverTimestamp() })));
await t("can't write others' progress", () => assertFails(setDoc(doc(A, "missionProgress", "miss1"), { progress: {}, claimed: [], updatedAt: serverTimestamp() })));

console.log("arcade");
const AR = env.authenticatedContext("arc").firestore();
await env.withSecurityRulesDisabled(c => setDoc(doc(c.firestore(), "users", "arc"), { ...newUser("Arc"), points: 1000, createdAt: Timestamp.now() }));
function startRun(id, game, bet, { pay = bet, prevLost = null } = {}) {
    const b = writeBatch(AR);
    b.set(doc(AR, "arcadeRuns", id), { uid: "arc", game, bet, status: "playing", startAt: serverTimestamp(), endAt: null, hits: 0 });
    if (prevLost) b.update(doc(AR, "arcadeRuns", prevLost), { status: "lost", endAt: serverTimestamp(), hits: 0 });
    b.update(doc(AR, "users", "arc"), { points: increment(-pay), lastArcade: id });
    return b.commit();
}
function winRun(id, payout, hits) {
    const b = writeBatch(AR);
    b.update(doc(AR, "arcadeRuns", id), { status: "won", endAt: serverTimestamp(), hits });
    b.update(doc(AR, "users", "arc"), { points: increment(payout), lastArcade: id, arcadeWins: increment(1) });
    return b.commit();
}
const backdate = (id, secs) => env.withSecurityRulesDisabled(c => updateDoc(doc(c.firestore(), "arcadeRuns", id), { startAt: Timestamp.fromMillis(Date.now() - secs * 1000) }));
await t("start run (bet 100)", () => assertSucceeds(startRun("r1", "rush", 100)));
await t("second run while one is playing rejected", () => assertFails(startRun("r2", "rush", 100)));
await t("bet not paid rejected", () => assertFails(startRun("r3", "rush", 100, { pay: 0 })));
await t("win too fast rejected", () => assertFails(winRun("r1", 200, 10)));
await backdate("r1", 10);
await t("win without enough hits rejected", () => assertFails(winRun("r1", 200, 9)));
await t("win with wrong payout rejected", () => assertFails(winRun("r1", 500, 10)));
await t("win rush pays 2x", () => assertSucceeds(winRun("r1", 200, 10)));
await t("can't win the same run twice", () => assertFails(winRun("r1", 200, 10)));
await t("start nightmare (bet 50)", () => assertSucceeds(startRun("r4", "nightmare", 50)));
await backdate("r4", 60);
await t("win after the time limit rejected", () => assertFails(winRun("r4", 300, 20)));
await t("lose is always allowed", () => assertSucceeds(updateDoc(doc(AR, "arcadeRuns", "r4"), { status: "lost", endAt: serverTimestamp(), hits: 3 })));
await t("bet above max rejected", () => assertFails(startRun("r5", "rush", 6000)));
await t("bet below min rejected", () => assertFails(startRun("r5", "rush", 5)));
await t("unknown game rejected", () => assertFails(startRun("r5", "bogus", 50)));
await t("bet more than balance rejected", () => assertFails(startRun("r5", "rush", 5000)));
await t("start chaos (bet 100)", () => assertSucceeds(startRun("r6", "chaos", 100)));
await t("abandoned run closed as lost in the same batch", () => assertSucceeds(startRun("r7", "rush", 10, { prevLost: "r6" })));
await t("can't read others' runs", () => assertFails(getDoc(doc(A, "arcadeRuns", "r7"))));
await t("list own runs", () => assertSucceeds(getDocs(query(collection(AR, "arcadeRuns"), where("uid", "==", "arc"), orderBy("startAt", "desc"), limit(5)))));
await t("can't pay yourself via arcade without a run", () => assertFails(updateDoc(doc(AR, "users", "arc"), { points: increment(500), arcadeWins: increment(1) })));

await env.cleanup();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
