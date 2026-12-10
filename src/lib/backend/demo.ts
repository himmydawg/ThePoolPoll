'use client';
/**
 * Demo mode: runs with no database. Sample season, thirty sample players, picks saved in this browser,
 * and a demo clock so you can watch picks lock and results come in.
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { revealWinner, sampleSeason, samplePlayers } from '../sample';
import { scorePicks } from '../scoring';
import { dayNumber } from '../time';
import type { Game, Picks, PlayerScore, Profile, Side, Team } from '../types';
import type { Backend } from './types';

const KEY = 'pollpool.demo.v1';
interface Saved {
  profile: Profile | null;
  picks: Picks;
  now: number;
}

const DEFAULT_NOW = dayNumber('2027-03-01') * 864e5 + 17 * 36e5;

function load(): Saved {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (s && typeof s === 'object') return { profile: s.profile ?? null, picks: s.picks ?? {}, now: Number(s.now) || DEFAULT_NOW };
  } catch {}
  return { profile: null, picks: {}, now: DEFAULT_NOW };
}

export function useDemoBackend(): Backend {
  const season = sampleSeason();
  // Runs only in the browser (the app is loaded with ssr: false), so localStorage is available here.
  const [state, setState] = useState<Saved | null>(load);

  useEffect(() => {
    if (!state) return;
    try {
      localStorage.setItem(KEY, JSON.stringify(state));
    } catch {}
  }, [state]);

  const now = state?.now ?? DEFAULT_NOW;
  const games: Game[] = useMemo(
    () =>
      season.games.map((g) => ({ id: g.id, league: g.league, startsAt: g.startsAt, home: g.home, away: g.away, winner: revealWinner(g, now) })),
    [season, now],
  );
  const teams = useMemo(() => Object.fromEntries(season.teams.map((t) => [t.id, t])) as Record<string, Team>, [season]);

  const splits = useMemo(() => {
    const ps = samplePlayers();
    const out: Record<string, number> = {};
    for (const g of season.games) out[g.id] = ps.filter((p) => p.picks[g.id] === 'H').length / ps.length;
    return out;
  }, [season]);

  const scores: PlayerScore[] = useMemo(() => {
    if (!state) return [];
    const you: PlayerScore = { userId: 'local', handle: state.profile?.handle || 'You', kind: 'you', byLeague: scorePicks(state.picks, games) };
    return [you, ...samplePlayers().map((p) => ({ userId: p.id, handle: p.handle, kind: 'sample' as const, byLeague: scorePicks(p.picks, games) }))];
  }, [state, games]);

  const setPicks = useCallback(async (changes: Record<string, Side | null>) => {
    setState((s) => {
      if (!s) return s;
      const picks = { ...s.picks };
      for (const [id, v] of Object.entries(changes)) {
        if (v) picks[id] = v;
        else delete picks[id];
      }
      return { ...s, picks };
    });
  }, []);

  return {
    mode: 'demo',
    ready: !!state,
    error: null,
    now,
    setNow: (t) => setState((s) => (s ? { ...s, now: t } : s)),
    leagues: season.leagues,
    teams,
    games,
    user: { id: 'local' },
    profile: state?.profile ?? null,
    picks: state?.picks ?? {},
    splits,
    scores,
    setPicks,
    saveProfile: async (p) => setState((s) => (s ? { ...s, profile: p } : s)),
    signIn: async () => {},
    signOut: async () => setState((s) => (s ? { ...s, profile: null } : s)),
    refresh: () => {},
  };
}
