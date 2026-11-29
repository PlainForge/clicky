# Clicky

Click the dot as it moves, shrinks and grows. Smaller dot = more points (1–5).
Red dots also appear (up to 5 at once) — clicking one costs 5 points. Each disappears on its own after a random 4–30 seconds.
Built with React, Vite and Firebase (Auth, Firestore, Storage).

## Running locally

```bash
npm install
# .env needs VITE_API_KEY=<your Firebase web API key>
npm run dev
```

## Firebase setup

1. **Authentication** → enable the **Email/Password** and **Google** sign-in providers.
2. **Deploy rules and indexes** (the app won't work with the default deny-all rules):

   ```bash
   firebase deploy --only firestore:rules,firestore:indexes,storage
   ```

3. **Storage** must be enabled for profile picture uploads.
4. **Admins**: in the Firestore console, either
   - open `users/{userId}` and add a field `isAdmin` (type boolean) = `true`, or
   - create a document at `admins/{userId}` (any content, e.g. `{}`).

   The user ID is shown on every profile page. Admins get an "Administrator" badge on their
   profile and can edit/grant yearly rewards, edit any profile, and edit or reset any player's
   points, lifetime score, accuracy and leaderboard entries. To remove an admin, delete that
   field or document.

## How it works

| Collection | Purpose |
| --- | --- |
| `users/{uid}` | Profile (name, picture, border, about), `points` balance, lifetime `score`, stats, `winnings` |
| `leaderboards/{period}/entries/{uid}` | Score per period. Period keys are UTC: `all`, `y2026`, `m2026-11`, `d2026-11-29` |
| `challenges/{id}` | Head-to-head duels with an optional bet |
| `rewards/{year}` | Reward tiers for the yearly leaderboard (admin-editable) |
| `admins/{uid}` | Marks a user as admin (console only) |

- **Scoring**: clicks are batched and written every ~3s. Firestore rules cap each write
  (≤60 hits, ≤5 points per hit, one write per 2s), and leaderboard / challenge scores
  can only grow by exactly what the user's own doc grew in the same batch.
- **Leaderboards** cover lifetime click score for all time, this year, month and day (UTC).
  Challenge bets don't affect leaderboards — they only move the `points` balance.
- **Challenges**: the challenger picks a duration and a bet. Bets must be less than both players'
  points (0 = friendly). The bet is held in escrow when sending; the opponent's bet is held when
  they accept, which starts the timer. When time runs out the winner gets both bets, a tie refunds
  both, and declined/cancelled challenges refund the challenger. Settlement happens automatically
  in the app.
- **Prestige**: reaching 1,000,000,000 points automatically resets points (minus exactly 1B) and
  adds a prestige level, shown top-right and on the profile. The rules only allow it at 1B+.
- **Banners**: profile banners (patterns, animated, or upload your own) bought in the shop.
- **Borders**: free ones unlock at lifetime score thresholds; shop borders are bought with points
  (`src/lib/borders.ts`).
- **Shop power-ups** (`src/lib/shop.ts`): Shield (no red dots) 80, Slow-mo 120, Big dot 120,
  2× points 300. Each purchase lasts 1 minute and stacks.
- **Cosmetics** (`src/lib/cosmetics.ts`): cursors, white dots, red dots and arena backgrounds, each
  with a "designer" and/or "upload your own" top tier. Red dots always keep a red glow.
- **Profile icons**: pick an icon + colors in the shop; changing to a new icon costs 10 points.
- **Admins** play on separate `adminLeaderboards` and are never granted yearly rewards.
  **Prices are also in `firestore.rules`** (`shopBorders()` / `powerupPrices()`) — change both together.

Since there are no Cloud Functions, the rules make cheating hard but not impossible —
a determined user could still script "perfect" clicks within the rate limits.
