# Clicky

Click the dot as it moves, shrinks and grows. Smaller dot = more points (1–5), in five equal steps
of how big the dot looks (its area) at the moment you tap.
Red dots also appear (up to 5 at once). Clicking one costs 1 point, and the cost doubles for each red dot
clicked in a row (1, 2, 4 … up to 64) until you hit a white dot. Points can go negative. Each disappears on its own after a random 4–30 seconds. Now and then a red dot briefly
disguises itself as your white dot — but it always keeps its red glow.

**Misses**: every 5 misses in a row costs 1 point, up to 5 points (25 misses). Hitting the white
dot resets the count.

**Streaks**: hits in a row without a miss or red dot. Longer streaks multiply points until the
streak breaks: 10+ = 2×, 50+ = 3×, 100+ = 4×, 500+ = 5× (`src/lib/streak.ts`, mirrored
in `streakMult()` in `firestore.rules`). There's a separate "Longest streak" leaderboard.

**Golden dot**: rarely (about every 2–3 minutes of play, never within a minute of the last one) a
fast golden dot appears for 30 seconds. Catching it is worth 100–1,000 points: smaller = more.

**Main menu**: `/` is a menu of big buttons for every page; the header has Home and Play buttons
(plus your points and notifications). The classic game is at `/play`.

**Passing players**: on the game page, when you're close to the next player on today's or the
all-time points leaderboard (within 10% of your score, at least 150 points) it shows how many points
you need to pass them, and plays a fanfare when you do.

**Play area size**: Settings can shrink the play area (width and height separately; minimum 80% on phones, 65% on tablets, 50% on larger screens).
Saved on the device; used by the game and the arcade.

**Missions** (`/missions`): 3 daily and 3 weekly missions (easy / medium / hard) picked from pools in
`src/lib/missions.ts`. Daily rewards 100 / 250 / 500, weekly 1,000 / 2,500 / 5,000. Daily missions reset at
12 AM Eastern (New York time, EST/EDT) and weekly ones at 12 AM Eastern on Monday. The arcade's
target colours change at the same time.

**Arcade** (`/arcade`): solo challenges you bet on (10–5,000 points). Tap the target colour X times
before the timer runs out while lots of other coloured dots fly around; wrong colours cost 2 seconds.
A win pays bet × the game's multiplier (2× to 6×). Games are in `src/lib/arcade.ts`, mirrored in
`arcadeGames()` in `firestore.rules`.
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
| `challenges/{id}` | Head-to-head duels with an optional bet (max 5 minutes) |
| `rewards/{year}` | Prizes per leaderboard (`boards.points`, `boards.streak`, …) and when each was paid out (`granted`) |
| `presence/{uid}` | `{ online, lastSeen }` heartbeat every ~30s while the app is open |
| `friendships/{a_b}` | One doc per pair of players (uids sorted): pending / accepted / declined |
| `pings/{from_to}` | Last ping from one friend to another (rate-limited) |
| `missionProgress/{uid}` | The player's mission progress for the current day/week |
| `missionClaims/{uid}_{mission}` | One per collected mission (mission ids like `d20423-1`, `w2918-0`) |
| `arcadeRuns/{id}` | One arcade game: bet, game, `playing` / `won` / `lost` |
| `admins/{uid}` | Marks a user as admin (console only) |

- **Scoring**: clicks are batched and written every ~3s. Firestore rules cap each write
  (≤60 hits, ≤5 points per hit, one write per 2s), and leaderboard / challenge scores
  can only grow by exactly what the user's own doc grew in the same batch.
- **Leaderboards** cover lifetime click score for all time, this year, month and day (UTC).
  Challenge bets don't affect leaderboards — they only move the `points` balance.
- **Leaderboards**: points and longest streak (all time / year / month / day), plus all-time duel
  wins, accuracy (100+ clicks) and prestige. The admin leaderboards can only be read by admins.
- **Challenges**: the challenger picks a duration (1–5 minutes) and a bet. Bets must be less than both
  players' points (0 = friendly). The bet is held in escrow when sending; the opponent's bet is held
  when they accept. The timer only starts once **both players are online** (the rules check
  `presence`); until then either player can call it off and both are refunded. When time runs out
  the winner gets both bets, a tie refunds both, and declined/cancelled challenges refund the
  challenger. Settlement happens automatically in the app. Full history: `/history/{uid}`.
- **Friends**: send / accept / decline requests from profiles. Friends can ping each other (5 pings a
  minute, then a 5 minute timeout, enforced in the rules) and follow up to 5 friends' live stats on
  the game page.
- **Notifications**: friend requests and answers, new challenges, a duel starting (opponent came
  online), duel results, pings and rewards show as toasts at the top (with a sound) and in the bell.
- **Rewards**: every leaderboard has its own prizes. The top 50 on each board also get 1,000 points.
  Rewards for a year are paid out automatically the first time an admin opens the app after the
  year ends (admins can also pay out manually from the Rewards page).
- **Prestige**: reaching 1,000,000,000 points automatically resets points (minus exactly 1B) and
  adds a prestige level, shown top-right and on the profile. The rules only allow it at 1B+.
- **Banners**: profile banners (patterns, animated, or upload your own) bought in the shop.
- **Borders**: free ones unlock at lifetime score thresholds; shop borders are bought with points
  (`src/lib/borders.ts`).
- **Shop power-ups** (`src/lib/shop.ts`): Shield (no red dots) 80, Slow-mo 120, Big dot 120,
  Extra dot 200, 2× points 300. Each purchase lasts 1 minute and stacks. Each Extra dot adds one more
  white dot for its own minute, up to 5 white dots (stored as `powerups.multi1`–`multi4`).
- **Cosmetics** (`src/lib/cosmetics.ts`): cursors, white dots, red dots and arena backgrounds, each
  with a "designer" and/or "upload your own" top tier. Red dots always keep a red glow.
- **Profile icons**: pick an icon + colors in the shop; changing to a new icon costs 10 points.
- **Admins** play on separate `adminLeaderboards` and are never granted yearly rewards.
  **Prices are also in `firestore.rules`** (`shopBorders()` / `powerupPrices()`) — change both together.

Since there are no Cloud Functions, the rules make cheating hard but not impossible —
a determined user could still script "perfect" clicks within the rate limits.

## Tests and deployment

- `npm test`: lint, typecheck, and the Firestore rules tests (`tests/firestore.rules.test.mjs`, run against the local emulator; needs Java).
- `npm run deploy`: builds and deploys hosting plus Firestore rules and indexes.

GitHub Actions (`.github/workflows/deploy.yml`) runs `npm test` on every push and pull request to `main`. If the tests pass on a push to `main`, it runs `npm run deploy`. It needs these repository secrets:

- `FIREBASE_SERVICE_ACCOUNT`: a service account key (JSON) for the Firebase project, with the Firebase Hosting Admin and Firebase Rules Admin roles (plus Cloud Datastore Index Admin for indexes).
- `VITE_API_KEY`: the same value as in `.env.local`.
