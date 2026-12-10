// Hits the real feeds. Run with: LIVE_FEEDS=1 npx vitest run src/lib/providers/real.live.test.ts
import { describe, expect, it } from 'vitest';
import { makeRealProvider } from './real';

describe.skipIf(!process.env.LIVE_FEEDS)('real feeds', () => {
  it('loads every league with full schedules, teams and logos', { timeout: 120_000 }, async () => {
    const { leagues, teams, games } = await makeRealProvider().load(new Date());
    const count = (id: string) => games.filter((g) => g.league_id === id).length;
    const teamCount = (id: string) => teams.filter((t) => t.league_id === id).length;
    console.log(leagues, { nfl: count('nfl'), nba: count('nba'), mlb: count('mlb'), nhl: count('nhl') });
    expect(count('nfl')).toBe(272);
    expect(count('nba')).toBeGreaterThanOrEqual(1225);
    expect(count('mlb')).toBeGreaterThanOrEqual(2420);
    expect(count('nhl')).toBeGreaterThanOrEqual(1300);
    expect([teamCount('nfl'), teamCount('nba'), teamCount('mlb'), teamCount('nhl')]).toEqual([32, 30, 30, 32]);
    const ids = new Set(teams.map((t) => t.id));
    for (const g of games) {
      expect(ids.has(g.home_team_id) && ids.has(g.away_team_id)).toBe(true);
      if (g.status === 'final') expect(g.home_score).not.toBeNull();
    }
    expect(new Set(games.map((g) => g.id)).size).toBe(games.length);
    expect(teams.every((t) => t.logo_url?.startsWith('https://'))).toBe(true);
  });
});
