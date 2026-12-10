# The Poll Pool

A free-to-play, season-long pick'em pool for the NFL, NBA, MLB and NHL. Before each league's season starts, every player picks the winner of every regular-season game (5,244 picks in all). Each league locks at its first game, every correct pick is worth one point, and one shared leaderboard ranks everyone.

## Run it

```bash
npm install
npm run dev
```

With no environment variables set, the app runs in **demo mode**: a sample season, 30 sample players, picks saved in your browser, and a demo clock to move through the season and watch picks lock and results come in.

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

   With `SCHEDULE_PROVIDER=sample` this loads the sample season. Results fill in as games finish in real time.

## How the rules are enforced

The database enforces the rules, not the browser (see the migration):

- **Lock:** row-level security only lets a player insert, change or delete a pick while `now()` is before their league's `opens_at`.
- **No copying:** other players' picks can't be read until their league locks. Before that, only the pool's overall split is visible (`pick_splits()`).
- **Scoring:** `games.winner` is derived from the final score. Postponed, cancelled and tied games score for nobody. `leaderboard()` returns each player's correct picks per league.

## Schedules, results and logos

`src/lib/providers` has a `ScheduleProvider` interface. The `sample` provider seeds the sample season. For launch, wire `licensedProvider` to a licensed sports data feed for official schedules, live results and team logos, then set `SCHEDULE_PROVIDER=licensed`. Each team has a `logo_url`. When it's set, the matchup shows the official logo. Until it loads, the team's colour badge shows instead.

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
