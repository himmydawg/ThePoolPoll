# The Poll Pool

A free-to-play, season-long pick'em pool for the NFL, NBA, MLB and NHL. Before each league's season starts, every player picks the winner of every regular-season game (5,244 picks in all). Each league locks at its first game, every correct pick is worth one point, and one shared leaderboard ranks everyone.

## Run it

```bash
npm install
npm run dev
```

With no environment variables set, the app runs in **demo mode**. It loads the real schedules, results and team logos (from `/api/season`, cached for an hour), fills the pool with 30 sample players, saves your picks in your browser, and gives you a demo clock: rewind to before a season, make picks, then jump to today to see how you'd have done. If the feeds can't be reached, it falls back to a generated sample season.

To put demo mode on the web, import the repo into Vercel. It needs no environment variables.

## Connect the real pool (Supabase)

1. Create a Supabase project.
2. Run `supabase/migrations/20261210000000_init.sql` in the SQL editor, or with `supabase db push`.
3. In **Authentication → URL configuration**, add your site URL (and `http://localhost:3000` for local work) to the redirect URLs. Email magic links are used to sign in.
4. Copy `.env.example` to `.env.local` and fill in:
   - `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (Project settings → API keys)
   - `SUPABASE_SECRET_KEY` (server only, used by the schedule sync)
   - `CRON_SECRET` (any long random string)
5. Load the schedule:

   ```bash
   curl -X POST -H "Authorization: Bearer $CRON_SECRET" http://localhost:3000/api/sync
   ```

   By default this loads the **real** schedules, results and team logos for each league's current season (or the next one once it ends). Set `SCHEDULE_PROVIDER=sample` to load the sample season instead. Use a fresh database when you switch between them, because team and game ids differ.

## How the rules are enforced

The database enforces the rules, not the browser (see the migration):

- **Lock:** row-level security only lets a player insert, change or delete a pick while `now()` is before their league's `opens_at`.
- **No copying:** other players' picks can't be read until their league locks. Before that, only the pool's overall split is visible (`pick_splits()`).
- **Scoring:** `games.winner` is derived from the final score. Postponed, cancelled and tied games score for nobody. `leaderboard()` returns each player's correct picks per league.

## Schedules, results and logos

`src/lib/providers` has a `ScheduleProvider` interface:

- `real` (default): NFL, NBA and NHL from ESPN's public scoreboard feed, and MLB from MLB's public Stats API. It loads full regular-season schedules, final scores, team colours and logo URLs. Each league's lock time is its first regular-season game.
- `sample`: the generated sample season.
- `licensed`: a stub to fill in with a commercial data provider.

The public feeds aren't licensed data products. Before a public launch, check their terms and the leagues' rules on logo use, or move to a licensed feed (only `real.ts` / `licensedProvider` change). When a team's `logo_url` loads, the matchup shows the logo. Otherwise it shows the team's colour badge.

To check the feeds from your machine, run `LIVE_FEEDS=1 npx vitest run src/lib/providers/real.live.test.ts`.

`vercel.json` runs the sync once a day on Vercel (Hobby plan limit). Run it more often on a paid plan or another scheduler once live results matter.

## Scripts

- `npm run dev` / `npm run build` / `npm start`
- `npm test`: scoring, ranking, lock and sample-season tests (Vitest)
- `npm run lint`, `npm run typecheck`

## Layout

- `src/components/App.tsx`: pick sheet, leaderboard and rules
- `src/lib/backend`: `demo` (browser only) and `live` (Supabase) backends behind one interface
- `src/lib/scoring.ts`: scoring, ranking and bulk-fill logic
- `src/lib/sample.ts`: deterministic sample season and sample players
- `src/app/api/sync/route.ts`: pulls schedules and results into the database
- `supabase/migrations`: schema, security policies and scoring functions
