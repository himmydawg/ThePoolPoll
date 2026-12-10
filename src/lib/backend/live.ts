'use client';
/**
 * Live mode: Supabase holds leagues, teams, games, profiles and picks.
 * Row-level security in supabase/migrations enforces the lock, so a pick can't be changed after its league starts,
 * whatever the client does.
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { SupabaseClient, User } from '@supabase/supabase-js';
import { createClient } from '../supabase/client';
import type { Game, League, LeagueId, Picks, PlayerScore, Profile, Side, Team } from '../types';
import type { Backend } from './types';

const PAGE = 1000;

/** PostgREST returns at most 1,000 rows per request, so page through. */
async function fetchAll<T>(run: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await run(from, from + PAGE - 1);
    if (error) throw new Error(error.message);
    out.push(...(data ?? []));
    if (!data || data.length < PAGE) return out;
  }
}

interface Row {
  [k: string]: unknown;
}

export function useLiveBackend(): Backend {
  // This hook only runs in the browser (the app is loaded with ssr: false), so the client and clock can start here.
  const [db] = useState<SupabaseClient>(() => createClient());
  const [now, setNow] = useState(() => Date.now());
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [leagues, setLeagues] = useState<League[]>([]);
  const [teams, setTeams] = useState<Record<string, Team>>({});
  const [games, setGames] = useState<Game[]>([]);
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [picks, setPicksState] = useState<Picks>({});
  const [splits, setSplits] = useState<Record<string, number>>({});
  const [scores, setScores] = useState<PlayerScore[]>([]);
  const [tick, setTick] = useState(0);

  // Clock: real time, refreshed every 30 seconds so locks and results appear without a reload.
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    db.auth.getUser().then(({ data }) => setUser(data.user ?? null));
    const { data: sub } = db.auth.onAuthStateChange((_e, session) => setUser(session?.user ?? null));
    return () => sub.subscription.unsubscribe();
  }, [db]);

  // Public data: leagues, teams, games, pool splits and the leaderboard.
  useEffect(() => {
    let off = false;
    (async () => {
      try {
        const [lg, tm, gm, sp, lb] = await Promise.all([
          db.from('leagues').select('id,name,season,opens_at,start_word'),
          fetchAll<Row>((a, b) => db.from('teams').select('id,league_id,abbr,name,color1,color2,logo_url').order('id').range(a, b)),
          fetchAll<Row>((a, b) => db.from('games').select('id,league_id,starts_at,home_team_id,away_team_id,winner').order('starts_at').order('id').range(a, b)),
          fetchAll<Row>((a, b) => db.rpc('pick_splits').order('game_id').range(a, b)),
          fetchAll<Row>((a, b) => db.rpc('leaderboard').order('user_id').range(a, b)),
        ]);
        if (lg.error) throw new Error(lg.error.message);
        if (off) return;
        setLeagues(
          (lg.data ?? [])
            .map((r) => ({ id: r.id as LeagueId, name: r.name, season: r.season, opensAt: r.opens_at, startWord: r.start_word }))
            .sort((a, b) => ['nfl', 'nba', 'mlb', 'nhl'].indexOf(a.id) - ['nfl', 'nba', 'mlb', 'nhl'].indexOf(b.id)),
        );
        setTeams(
          Object.fromEntries(
            tm.map((r) => [
              r.id,
              { id: r.id, league: r.league_id, abbr: r.abbr, name: r.name, color1: r.color1, color2: r.color2, logoUrl: r.logo_url ?? null } as Team,
            ]),
          ),
        );
        setGames(
          gm.map((r) => ({
            id: r.id as string,
            league: r.league_id as LeagueId,
            startsAt: r.starts_at as string,
            home: r.home_team_id as string,
            away: r.away_team_id as string,
            winner: (r.winner as Side | null) ?? null,
          })),
        );
        setSplits(Object.fromEntries(sp.map((r) => [r.game_id as string, Number(r.home_share)])));
        setScores(
          lb.map((r) => ({
            userId: r.user_id as string,
            handle: String(r.handle ?? 'Player'),
            kind: 'player' as const,
            byLeague: { nfl: Number(r.nfl), nba: Number(r.nba), mlb: Number(r.mlb), nhl: Number(r.nhl) },
          })),
        );
        setReady(true);
      } catch (e) {
        if (!off) setError(e instanceof Error ? e.message : String(e));
      }
    })();
    return () => {
      off = true;
    };
  }, [db, tick]);

  // The signed-in person's profile and picks.
  useEffect(() => {
    if (!user) return;
    let off = false;
    (async () => {
      const { data: p } = await db.from('profiles').select('handle,favorite_team_id').eq('id', user.id).maybeSingle();
      const rows = await fetchAll<Row>((a, b) => db.from('picks').select('game_id,pick').eq('user_id', user.id).order('game_id').range(a, b));
      if (off) return;
      setProfile(p ? { handle: p.handle, favoriteTeamId: p.favorite_team_id } : null);
      setPicksState(Object.fromEntries(rows.map((r) => [r.game_id as string, r.pick as Side])));
    })().catch((e) => !off && setError(String(e?.message ?? e)));
    return () => {
      off = true;
    };
  }, [db, user, tick]);

  const setPicks = useCallback(
    async (changes: Record<string, Side | null>) => {
      if (!user) throw new Error('Sign in to make picks.');
      const before = picks;
      // Optimistic update; roll back if the database refuses (for example, the league has locked).
      setPicksState((cur) => {
        const next = { ...cur };
        for (const [id, v] of Object.entries(changes)) {
          if (v) next[id] = v;
          else delete next[id];
        }
        return next;
      });
      const up = Object.entries(changes)
        .filter(([, v]) => v)
        .map(([game_id, pick]) => ({ user_id: user.id, game_id, pick }));
      const del = Object.entries(changes)
        .filter(([, v]) => !v)
        .map(([id]) => id);
      try {
        for (let i = 0; i < up.length; i += 500) {
          const { error: e } = await db.from('picks').upsert(up.slice(i, i + 500));
          if (e) throw new Error(e.message);
        }
        for (let i = 0; i < del.length; i += 200) {
          const { error: e } = await db.from('picks').delete().eq('user_id', user.id).in('game_id', del.slice(i, i + 200));
          if (e) throw new Error(e.message);
        }
      } catch (e) {
        setPicksState(before);
        throw e;
      }
    },
    [db, user, picks],
  );

  const saveProfile = useCallback(
    async (p: Profile) => {
      if (!user) throw new Error('Sign in first.');
      const { error: e } = await db.from('profiles').upsert({ id: user.id, handle: p.handle, favorite_team_id: p.favoriteTeamId });
      if (e) throw new Error(e.code === '23505' ? 'That player name is taken.' : e.message);
      setProfile(p);
      setTick((t) => t + 1);
    },
    [db, user],
  );

  const signIn = useCallback(
    async (email: string) => {
      const { error: e } = await db.auth.signInWithOtp({ email, options: { emailRedirectTo: window.location.origin } });
      if (e) throw new Error(e.message);
    },
    [db],
  );

  const signOut = useCallback(async () => {
    await db.auth.signOut();
  }, [db]);

  const scoresWithYou = useMemo(() => scores.map((s) => (user && s.userId === user.id ? { ...s, kind: 'you' as const } : s)), [scores, user]);

  return {
    mode: 'live',
    ready,
    error,
    now,
    leagues,
    teams,
    games,
    user: user ? { id: user.id, email: user.email } : null,
    profile: user ? profile : null,
    picks: user ? picks : {},
    splits,
    scores: scoresWithYou,
    setPicks,
    saveProfile,
    signIn,
    signOut,
    refresh: () => setTick((t) => t + 1),
  };
}
