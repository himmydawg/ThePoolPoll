import type { Game, League, LeagueId, Picks, PlayerKind, PlayerScore, Side, Standing } from './types';
import { LEAGUE_IDS } from './types';

export const emptyByLeague = (): Record<LeagueId, number> => ({ nfl: 0, nba: 0, mlb: 0, nhl: 0 });

/** A league's picks lock at its first game. The database enforces the same rule. */
export const isLocked = (league: League, now: number) => now >= Date.parse(league.opensAt);

/** One point per correct pick on a finished game. Blank picks score zero. */
export function scorePicks(picks: Picks, games: Game[]): Record<LeagueId, number> {
  const by = emptyByLeague();
  for (const g of games) if (g.winner && picks[g.id] === g.winner) by[g.league]++;
  return by;
}

export function gradedCounts(games: Game[]): Record<LeagueId, number> {
  const by = emptyByLeague();
  for (const g of games) if (g.winner) by[g.league]++;
  return by;
}

/** Sorts players by points (overall or for one league) and gives tied players the same rank. */
export function rank(rows: PlayerScore[], filter: LeagueId | 'all'): Standing[] {
  const total = (r: PlayerScore) => (filter === 'all' ? LEAGUE_IDS.reduce((s, k) => s + r.byLeague[k], 0) : r.byLeague[filter]);
  const order: Record<PlayerKind, number> = { you: 0, player: 1, sample: 2 };
  const sorted = rows
    .map((r) => ({ ...r, total: total(r), rank: 0 }))
    .sort((a, b) => b.total - a.total || order[a.kind] - order[b.kind] || a.handle.localeCompare(b.handle));
  sorted.forEach((r, i) => {
    r.rank = i > 0 && r.total === sorted[i - 1].total ? sorted[i - 1].rank : i + 1;
  });
  return sorted;
}

export type BulkKind = 'home' | 'pool' | 'favorite' | 'clear';

/** Returns only the picks that change. A null value removes the pick. */
export function bulkChanges(
  kind: BulkKind,
  games: Game[],
  picks: Picks,
  opts: { splits?: Record<string, number>; favoriteTeamId?: string | null } = {},
): Record<string, Side | null> {
  const out: Record<string, Side | null> = {};
  for (const g of games) {
    const cur = picks[g.id] ?? null;
    let next: Side | null = cur;
    if (kind === 'home' && !cur) next = 'H';
    if (kind === 'pool' && !cur) next = (opts.splits?.[g.id] ?? 0.5) >= 0.5 ? 'H' : 'A';
    if (kind === 'favorite' && opts.favoriteTeamId) {
      if (g.home === opts.favoriteTeamId) next = 'H';
      else if (g.away === opts.favoriteTeamId) next = 'A';
    }
    if (kind === 'clear') next = null;
    if (next !== cur) out[g.id] = next;
  }
  return out;
}
