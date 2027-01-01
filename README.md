# BuildMyBetslip

Player prop research (Props.Cash-style) + a projection simulator (Unabated-style) for **NFL, NBA and CFB**.

Upload your projections → each prop gets a simulated distribution, **fair odds**, and **edge** at every sportsbook and prediction market.

## Run locally

```bash
npm install
npm run dev     # http://localhost:3000
npm test        # math / simulator acceptance tests
```

## What's here

| Area | Where |
|---|---|
| Card view (prop table, L10 chart, hit rates, DVP, matchup grade, proj/fair/edge) | `src/components/CardView.tsx`, `PropTable.tsx` |
| Player detail (game chart w/ filters, sim histogram, matchup, odds table, line history, Kelly) | `src/components/player/` |
| Grid view (Unabated-style odds screen, edge shading, alts, flashing updates, CSV/XLSX export) | `src/components/GridView.tsx` |
| Projection upload (CSV/XLSX, column mapping + templates, fuzzy matching + review, blends, overrides) | `src/components/projections/`, `src/lib/projections.ts` |
| Simulator (Normal / Gamma / Poisson / Neg. Binomial; Monte Carlo w/ correlation for combos; push handling) | `src/lib/sim.ts`, `src/lib/dist.ts` |
| Odds math (fair odds, no-vig, Unabated edge formula, Kelly) | `src/lib/odds.ts` |
| Market + stat definitions | `src/lib/markets.ts` |
| Data provider interface + mock provider | `src/lib/data/` |
| Database schema (not applied yet) | `supabase/migrations/0001_init.sql` |

## Data

All data is **mock** right now (`DATA_PROVIDER=mock`): fictional players on real team abbreviations, generated game logs, and odds from 12 books/exchanges that drift every minute so you can see live updates. A real provider implements `DataProvider` in `src/lib/data/provider.ts`:

- `getSlate(sport)` — teams, games, players, game logs, DVP
- `getOdds(sport)` — props with per-book lines/prices (polled every 60s by the client)
- `getLineHistory(sport, propId, book)` — snapshots for line-movement charts

User state (projection sets, watchlist, settings, overrides) is stored in the browser for now; the Supabase schema is ready for accounts.

## Login

Two ways, chosen by whether `SUPABASE_URL` is set:

- **Supabase (`SUPABASE_URL` set):** invite-only. People set and reset their own password by email. Code: `src/lib/supabaseAuth.ts`, `src/lib/auth.ts`.
- **List (not set):** `email:password` pairs in `AUTH_USERS`. Removing `SUPABASE_URL` goes back to this.

`EDGE_USERS`, `REFRESH_USERS` and `OWNER_USERS` work the same with both.

### Supabase setup

1. Create a project in its own organization. No tables are needed.
2. **Authentication > Sign In / Providers:** turn off "Allow new users to sign up". Keep Email on. Set the minimum password length to 10.
3. **Authentication > URL Configuration:** set Site URL to the site's address (`https://www.buildmybetslip.com`).
4. **Authentication > Emails:** connect an SMTP sender, then paste `supabase/templates/invite.html` into "Invite user" and `supabase/templates/recovery.html` into "Reset password". The links must be these, not Supabase's default ones.
5. **Authentication > Rate Limits:** turn on IP address forwarding.
6. In Vercel, add `SUPABASE_URL`, `SUPABASE_SECRET_KEY` (an `sb_secret_...` key) and `AUTH_SECRET` (`openssl rand -hex 32`), then redeploy.

**Move the current list over:** `scripts/invite-users.mjs` shows the emails in `AUTH_USERS`, and invites them with `--send`. Do this after step 4, once the site with these pages is live.

**Add someone:** Authentication > Users > Invite user. **Remove someone:** delete or ban them there; they are signed out within 30 minutes. If Supabase is down, people already signed in stay in, but nobody new can sign in.

## Fair odds & edge

- Fair odds from probability `p`: `p ≥ .5 → −100·p/(1−p)`, else `100·(1−p)/p`
- Edge (Unabated): `P(fair) × decimal payout at book − 1` — e.g. book +170 vs fair +138 = **+13.45%**
- On whole-number lines the push probability is computed and excluded before converting to fair odds.
- Fair source can be **My Projections**, **Sharp No-Vig** (avg of selected sharp books at the same line), or a weighted **Blend** (Settings).

## Live data (The Odds API + ESPN)

Set `ODDS_API_KEY` (Vercel → Settings → Environment Variables) and the site switches from mock data to live data automatically (`DATA_PROVIDER=mock|oddsapi` overrides).

- **Odds:** player props (main + alt lines) from DraftKings, FanDuel, BetMGM, Caesars, BetRivers, Fanatics, theScore, Hard Rock, Kalshi and Polymarket US via The Odds API, including add-to-betslip links. Requesting exactly these 10 books counts as one region, so a full NBA slate costs roughly 20–25 credits per game.
- **Caching:** every game is pulled every `ODDS_TTL_MIN` minutes (default 60) while someone has the site open (NFL: only on days with a game, otherwise every 12 hours and never on Tuesdays; it lists games a week ahead, and those more than 36 hours away keep their lines for 12 hours), then every 5 minutes from 4 hours before its start and every 2 minutes in the last hour. Under 250,000 credits left, it slows to every 15 minutes near game time. All servers share one saved copy (`src/lib/data/oddsCache.ts`). A pull costs about 42 credits per NBA game and 48 per NFL game. **Refresh now** works at most once per 5 minutes.
- **Rosters, headshots, records, game logs:** ESPN's public site API (no key), cached for hours.
- **Defense vs position (NBA, NFL):** built from ESPN box scores (`src/lib/data/defense.ts`, `nflDefense.ts`) and added each time the slate is read. NFL = a position's total against a defense ÷ that defense's games.
- **Past NFL lines:** each finished game's prices from five minutes before kickoff, one Blob file per game (`src/lib/data/nflLines.ts`). `/api/lines/run` adds new games daily, about 130 credits each; `scripts/backfill-nfl-lines.ts` fills in many at once.
- Not yet wired for live data: line-movement history (needs the historical endpoint, 10× credits) and CFB defense vs position.
