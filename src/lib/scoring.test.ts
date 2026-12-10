import { describe, expect, it } from 'vitest';
import { revealWinner, sampleSeason, samplePlayers } from './sample';
import { bulkChanges, gradedCounts, isLocked, rank, scorePicks } from './scoring';
import { etToIso, isUsDst } from './time';
import type { Game, PlayerScore } from './types';

const g = (id: string, winner: Game['winner'], league: Game['league'] = 'nfl'): Game => ({
  id, league, startsAt: '2027-09-10T00:00:00Z', home: `${league}:H${id}`, away: `${league}:A${id}`, winner,
});

describe('scoring', () => {
  it('gives one point per correct pick and nothing for blanks or unfinished games', () => {
    const games = [g('1', 'H'), g('2', 'A'), g('3', null), g('4', 'H', 'nba')];
    const by = scorePicks({ '1': 'H', '2': 'H', '3': 'H', '4': 'H' }, games);
    expect(by).toEqual({ nfl: 1, nba: 1, mlb: 0, nhl: 0 });
    expect(gradedCounts(games)).toEqual({ nfl: 2, nba: 1, mlb: 0, nhl: 0 });
  });

  it('ranks ties together', () => {
    const p = (userId: string, nfl: number): PlayerScore => ({ userId, handle: userId, kind: 'player', byLeague: { nfl, nba: 0, mlb: 0, nhl: 0 } });
    const r = rank([p('a', 3), p('b', 5), p('c', 3), p('d', 1)], 'all');
    expect(r.map((x) => [x.userId, x.rank])).toEqual([['b', 1], ['a', 2], ['c', 2], ['d', 4]]);
  });

  it('locks a league at its first game', () => {
    const league = { id: 'nfl' as const, name: 'NFL', season: '2027', startWord: 'kickoff', opensAt: '2027-09-10T00:15:00Z' };
    expect(isLocked(league, Date.parse('2027-09-10T00:14:59Z'))).toBe(false);
    expect(isLocked(league, Date.parse('2027-09-10T00:15:00Z'))).toBe(true);
  });

  it('bulk fills only blanks, except backing a favourite', () => {
    const games = [g('1', null), g('2', null)];
    expect(bulkChanges('home', games, { '1': 'A' })).toEqual({ '2': 'H' });
    expect(bulkChanges('favorite', games, { '1': 'H' }, { favoriteTeamId: 'nfl:A1' })).toEqual({ '1': 'A' });
    expect(bulkChanges('clear', games, { '1': 'H' })).toEqual({ '1': null });
  });
});

describe('sample season', () => {
  it('has a full regular season for each league', () => {
    const { games, leagues } = sampleSeason();
    const n = (id: string) => games.filter((x) => x.league === id).length;
    expect([n('nfl'), n('nba'), n('mlb'), n('nhl')]).toEqual([272, 1230, 2430, 1312]);
    for (const l of leagues) expect(l.opensAt).toBe(games.find((x) => x.league === l.id)!.startsAt);
    expect(new Set(games.map((x) => x.id)).size).toBe(games.length);
  });

  it('reveals results only after the game', () => {
    const first = sampleSeason().games[0];
    expect(revealWinner(first, Date.parse(first.startsAt))).toBeNull();
    expect(revealWinner(first, Date.parse(first.startsAt) + 4 * 36e5)).toBe(first.result);
  });

  it('gives sample players realistic accuracy', () => {
    const { games } = sampleSeason();
    for (const p of samplePlayers(games).slice(0, 5)) {
      const acc = games.filter((x) => p.picks[x.id] === x.result).length / games.length;
      expect(acc).toBeGreaterThan(0.48);
      expect(acc).toBeLessThan(0.66);
    }
  });
});

describe('time', () => {
  it('handles daylight saving for Eastern times', () => {
    expect(isUsDst(2027, 2, 13)).toBe(false);
    expect(isUsDst(2027, 2, 14)).toBe(true);
    expect(isUsDst(2027, 10, 7)).toBe(false);
    const day = Math.round(Date.UTC(2027, 8, 9) / 864e5);
    expect(etToIso(day, '8:15 PM')).toBe('2027-09-10T00:15:00.000Z');
  });
});
