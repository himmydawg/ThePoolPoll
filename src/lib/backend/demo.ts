'use client';
/**
 * Demo mode: runs with no database. It loads the real season (schedules, results and logos) from /api/season,
 * falling back to the generated sample season if the feeds can't be reached. Thirty sample players fill the pool,
 * picks are saved in this browser, and a demo clock lets you rewind to before a season and replay it.
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { GameRow, LeagueRow, TeamRow } from '../providers/types';
import { GAME_LENGTH_MS, sampleSeason, samplePlayers } from '../sample';
import { scorePicks } from '../scoring';
import type { Game, League, Picks, PlayerScore, Profile, Side, Team } from '../types';
import { LEAGUE_IDS } from '../types';
import type { Backend } from './types';

const KEY = 'pollpool.demo.v2';
interface Saved {
  profile: Profile | null;
  picks: Picks;
  /** null = follow real time */
  now: number | null;
}

/** A game with its final result, revealed only once the demo clock passes the end of the game. */
interface DemoGame extends Omit<Game, 'winner'> {
  result: Side | null;
}
interface Season {
  source: 'real' | 'sample';
  leagues: League[];
  teams: Team[];
  games: DemoGame[];
}

function load(): Saved {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (s && typeof s === 'object') return { profile: s.profile ?? null, picks: s.picks ?? {}, now: typeof s.now === 'number' ? s.now : null };
  } catch {}
  return { profile: null, picks: {}, now: null };
}

function fromSample(): Season {
  const s = sampleSeason();
  return {
    source: 'sample',
    leagues: s.leagues,
    teams: s.teams,
    games: s.games.map((g) => ({ id: g.id, league: g.league, startsAt: g.startsAt, home: g.home, away: g.away, result: g.result })),
  };
}

function fromFeed(d: { leagues: LeagueRow[]; teams: TeamRow[]; games: GameRow[] }): Season {
  const order = (id: string) => LEAGUE_IDS.indexOf(id as League['id']);
  return {
    source: 'real',
    leagues: d.leagues
      .map((l) => ({ id: l.id, name: l.name, season: l.season, opensAt: l.opens_at, startWord: l.start_word }))
      .sort((a, b) => order(a.id) - order(b.id)),
    teams: d.teams.map((t) => ({ id: t.id, league: t.league_id, abbr: t.abbr, name: t.name, color1: t.color1, color2: t.color2, logoUrl: t.logo_url })),
    games: d.games
      .map((g) => ({
        id: g.id,
        league: g.league_id,
        startsAt: g.starts_at,
        home: g.home_team_id,
        away: g.away_team_id,
        result:
          g.status === 'final' && g.home_score != null && g.away_score != null && g.home_score !== g.away_score
            ? ((g.home_score > g.away_score ? 'H' : 'A') as Side)
            : null,
      }))
      .sort((a, b) => a.startsAt.localeCompare(b.startsAt) || a.id.localeCompare(b.id)),
  };
}

export function useDemoBackend(): Backend {
  // Runs only in the browser (the app is loaded with ssr: false), so localStorage and the clock are available here.
  const [state, setState] = useState<Saved>(load);
  const [season, setSeason] = useState<Season | null>(null);
  const [realNow, setRealNow] = useState(() => Date.now());

  useEffect(() => {
    let off = false;
    fetch('/api/season')
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((d) => !off && setSeason(fromFeed(d)))
      .catch(() => !off && setSeason(fromSample()));
    const t = setInterval(() => setRealNow(Date.now()), 60_000);
    return () => {
      off = true;
      clearInterval(t);
    };
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(KEY, JSON.stringify(state));
    } catch {}
  }, [state]);

  const first = season ? Math.min(...season.leagues.map((l) => Date.parse(l.opensAt))) : 0;
  const last = season?.games.length ? Date.parse(season.games[season.games.length - 1].startsAt) + GAME_LENGTH_MS : 0;
  const before = first - 30 * 864e5;
  // The sample season is in the future, so its clock starts before its first game rather than today.
  const now = state.now ?? (season?.source === 'sample' ? before : realNow);

  const games: Game[] = useMemo(
    () =>
      (season?.games ?? []).map((g) => ({
        id: g.id,
        league: g.league,
        startsAt: g.startsAt,
        home: g.home,
        away: g.away,
        winner: g.result && Date.parse(g.startsAt) + GAME_LENGTH_MS <= now ? g.result : null,
      })),
    [season, now],
  );
  const teams = useMemo(() => Object.fromEntries((season?.teams ?? []).map((t) => [t.id, t])) as Record<string, Team>, [season]);
  const players = useMemo(() => (season ? samplePlayers(season.source === 'sample' ? sampleSeason().games : season.games) : []), [season]);

  const splits = useMemo(() => {
    const out: Record<string, number> = {};
    if (!season || !players.length) return out;
    for (const g of season.games) out[g.id] = players.filter((p) => p.picks[g.id] === 'H').length / players.length;
    return out;
  }, [season, players]);

  const scores: PlayerScore[] = useMemo(() => {
    const you: PlayerScore = { userId: 'local', handle: state.profile?.handle || 'You', kind: 'you', byLeague: scorePicks(state.picks, games) };
    return [you, ...players.map((p) => ({ userId: p.id, handle: p.handle, kind: 'sample' as const, byLeague: scorePicks(p.picks, games) }))];
  }, [state, games, players]);

  const setPicks = useCallback(async (changes: Record<string, Side | null>) => {
    setState((s) => {
      const picks = { ...s.picks };
      for (const [id, v] of Object.entries(changes)) {
        if (v) picks[id] = v;
        else delete picks[id];
      }
      return { ...s, picks };
    });
  }, []);

  const presets: [string, number][] = [['Before the season', before]];
  if (season?.source === 'real') presets.push(['Today', realNow]);
  presets.push(['Season over', last]);

  return {
    mode: 'demo',
    source: season?.source,
    ready: !!season,
    error: null,
    now,
    setNow: (t) => setState((s) => ({ ...s, now: t })),
    clock: season ? { min: before, max: Math.max(last, realNow), presets } : undefined,
    leagues: season?.leagues ?? [],
    teams,
    games,
    user: { id: 'local' },
    profile: state.profile,
    picks: state.picks,
    splits,
    scores,
    setPicks,
    saveProfile: async (p) => setState((s) => ({ ...s, profile: p })),
    signIn: async () => {},
    signOut: async () => setState((s) => ({ ...s, profile: null })),
    refresh: () => {},
  };
}
