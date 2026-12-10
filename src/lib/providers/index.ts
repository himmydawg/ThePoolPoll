import { GAME_LENGTH_MS, h32, sampleSeason } from '../sample';
import { makeRealProvider } from './real';
import type { GameRow, ScheduleProvider } from './types';

/** Seeds a database with the sample season. Results appear for games that have finished in real time. */
export const sampleProvider: ScheduleProvider = {
  name: 'sample',
  async load(now) {
    const s = sampleSeason();
    return {
      leagues: s.leagues.map((l) => ({ id: l.id, name: l.name, season: l.season, start_word: l.startWord, opens_at: l.opensAt })),
      teams: s.teams.map((t) => ({ id: t.id, league_id: t.league, abbr: t.abbr, name: t.name, color1: t.color1, color2: t.color2, logo_url: t.logoUrl })),
      games: s.games.map((g, i): GameRow => {
        const done = Date.parse(g.startsAt) + GAME_LENGTH_MS <= now.getTime();
        const win = 2 + Math.floor(h32(i, 41) * 6);
        const lose = Math.floor(h32(i, 43) * win);
        return {
          id: g.id,
          league_id: g.league,
          starts_at: g.startsAt,
          home_team_id: g.home,
          away_team_id: g.away,
          status: done ? 'final' : 'scheduled',
          home_score: done ? (g.result === 'H' ? win : lose) : null,
          away_score: done ? (g.result === 'A' ? win : lose) : null,
        };
      }),
    };
  },
};

/**
 * Licensed feed: official schedules, live results and team logos.
 * Pick a provider (for example a sports data API that licenses league logos), map its responses into
 * LeagueRow / TeamRow / GameRow here, and set SCHEDULE_PROVIDER=licensed with its API key.
 */
export const licensedProvider: ScheduleProvider = {
  name: 'licensed',
  async load() {
    if (!process.env.SPORTS_DATA_API_KEY) throw new Error('SPORTS_DATA_API_KEY is not set.');
    throw new Error('The licensed provider is not wired up yet. Map your feed in src/lib/providers/index.ts.');
  },
};

/** SCHEDULE_PROVIDER: "real" (default, public league feeds), "sample" or "licensed". */
export function getProvider(): ScheduleProvider {
  const p = process.env.SCHEDULE_PROVIDER ?? 'real';
  if (p === 'sample') return sampleProvider;
  if (p === 'licensed') return licensedProvider;
  return makeRealProvider();
}
