/**
 * Real schedules, results and team logos.
 * - NFL, NBA, NHL: ESPN's public scoreboard feed, fetched a month at a time (it returns at most 1,000 games per call).
 * - MLB: MLB's public Stats API, which has the full 2,430-game schedule in one call.
 *
 * Neither feed is a licensed commercial data product. Before a public launch, check each provider's terms
 * (and the leagues' rules on logo use) or switch to a licensed feed; only this file needs to change.
 */
import { TEAMS } from '../teams';
import type { LeagueId } from '../types';
import type { GameRow, LeagueRow, ScheduleProvider, TeamRow } from './types';

type Fetch = typeof fetch;

export interface Seasons {
  nfl: number; // season year, e.g. 2026 for the 2026 season (ends Jan 2027)
  nba: number; // ending year, e.g. 2027 for 2026-27
  nhl: number; // ending year
  mlb: number; // year
}

/** The season each league is in now, or the next one once it's over. */
export function currentSeasons(now: Date): Seasons {
  const y = now.getUTCFullYear();
  const m = now.getUTCMonth() + 1;
  return {
    nfl: m >= 3 ? y : y - 1,
    nba: m >= 7 ? y + 1 : y,
    nhl: m >= 7 ? y + 1 : y,
    mlb: m >= 11 ? y + 1 : y,
  };
}

/** Overrides from the SEASONS env var, e.g. "nfl:2027,nba:2028". */
export function seasonsFromEnv(now: Date, env = process.env.SEASONS): Seasons {
  const s = currentSeasons(now);
  for (const part of (env ?? '').split(',')) {
    const [k, v] = part.split(':').map((x) => x.trim());
    if (k in s && /^\d{4}$/.test(v)) s[k as keyof Seasons] = Number(v);
  }
  return s;
}

const hex = (c: string | undefined, fallback: string) => (c && /^[0-9a-fA-F]{6}$/.test(c) ? `#${c.toUpperCase()}` : fallback);
const httpsOnly = (u: unknown) => (typeof u === 'string' && u.startsWith('https://') ? u : null);

async function getJson(f: Fetch, url: string): Promise<unknown> {
  const res = await f(url, { headers: { accept: 'application/json' } });
  if (!res.ok) throw new Error(`${new URL(url).host} answered ${res.status}`);
  return res.json();
}

// ---------- ESPN (NFL, NBA, NHL) ----------

interface EspnTeam {
  id: string;
  abbreviation: string;
  name?: string;
  shortDisplayName?: string;
  color?: string;
  alternateColor?: string;
  logo?: string;
}
interface EspnEvent {
  id: string;
  date: string;
  season: { year: number; type: number };
  status: { type: { name: string; completed: boolean } };
  competitions: { competitors: { homeAway: 'home' | 'away'; score?: string; team: EspnTeam }[] }[];
}

const ESPN_PATH: Record<'nfl' | 'nba' | 'nhl', string> = { nfl: 'football/nfl', nba: 'basketball/nba', nhl: 'hockey/nhl' };

/** Calendar months a season can touch, as YYYYMM. */
function seasonMonths(league: 'nfl' | 'nba' | 'nhl', season: number): string[] {
  const [y0, m0, y1, m1] = league === 'nfl' ? [season, 8, season + 1, 1] : [season - 1, 9, season, 5];
  const out: string[] = [];
  for (let y = y0, m = m0; y < y1 || (y === y1 && m <= m1); m === 12 ? (y++, (m = 1)) : m++) out.push(`${y}${String(m).padStart(2, '0')}`);
  return out;
}

const ESPN_STATUS: Record<string, GameRow['status']> = {
  STATUS_FINAL: 'final',
  STATUS_POSTPONED: 'postponed',
  STATUS_CANCELED: 'canceled',
  STATUS_CANCELLED: 'canceled',
  STATUS_IN_PROGRESS: 'in_progress',
  STATUS_HALFTIME: 'in_progress',
  STATUS_END_PERIOD: 'in_progress',
};

export async function loadEspnLeague(f: Fetch, league: 'nfl' | 'nba' | 'nhl', season: number) {
  const events = new Map<string, EspnEvent>();
  for (const month of seasonMonths(league, season)) {
    const url = `https://site.api.espn.com/apis/site/v2/sports/${ESPN_PATH[league]}/scoreboard?dates=${month}&seasontype=2&limit=1000`;
    const data = (await getJson(f, url)) as { events?: EspnEvent[] };
    for (const e of data.events ?? []) if (e.season?.year === season && e.season?.type === 2) events.set(e.id, e);
  }
  const teams = new Map<string, TeamRow>();
  const games: GameRow[] = [];
  for (const e of events.values()) {
    const comp = e.competitions?.[0];
    const home = comp?.competitors.find((c) => c.homeAway === 'home');
    const away = comp?.competitors.find((c) => c.homeAway === 'away');
    if (!home || !away) continue;
    for (const c of [home, away]) {
      const t = c.team;
      const id = `${league}:${t.abbreviation}`;
      if (!teams.has(id)) {
        teams.set(id, {
          id,
          league_id: league,
          abbr: t.abbreviation,
          name: t.name ?? t.shortDisplayName ?? t.abbreviation,
          color1: hex(t.color, '#333333'),
          color2: hex(t.alternateColor, '#BBBBBB'),
          logo_url: httpsOnly(t.logo),
        });
      }
    }
    const status = ESPN_STATUS[e.status.type.name] ?? (e.status.type.completed ? 'final' : 'scheduled');
    const final = status === 'final';
    games.push({
      id: `${league}-${e.id}`,
      league_id: league,
      starts_at: new Date(e.date).toISOString(),
      home_team_id: `${league}:${home.team.abbreviation}`,
      away_team_id: `${league}:${away.team.abbreviation}`,
      status,
      home_score: final ? Number(home.score) : null,
      away_score: final ? Number(away.score) : null,
    });
  }
  return { teams: [...teams.values()], games };
}

// ---------- MLB Stats API ----------

interface MlbGame {
  gamePk: number;
  gameDate: string;
  status: { abstractGameState: string; detailedState: string };
  teams: Record<'home' | 'away', { score?: number; team: { id: number; abbreviation?: string; teamName?: string; name: string } }>;
}

/** MLB abbreviations that differ from the ones in our colour table. */
const MLB_ALIAS: Record<string, string> = { AZ: 'ARI' };

export async function loadMlb(f: Fetch, season: number) {
  const url = `https://statsapi.mlb.com/api/v1/schedule?sportId=1&season=${season}&gameType=R&startDate=${season}-02-01&endDate=${season}-11-30&hydrate=team`;
  const data = (await getJson(f, url)) as { dates?: { games: MlbGame[] }[] };
  const byPk = new Map<number, MlbGame>();
  for (const d of data.dates ?? [])
    for (const g of d.games) {
      // A postponed game shows up again on its makeup date with the same id; keep the makeup.
      const prev = byPk.get(g.gamePk);
      if (!prev || prev.status.detailedState === 'Postponed') byPk.set(g.gamePk, g);
    }
  const colours = Object.fromEntries(TEAMS.filter((t) => t.league === 'mlb').map((t) => [t.abbr, t]));
  const teams = new Map<string, TeamRow>();
  const games: GameRow[] = [];
  for (const g of byPk.values()) {
    for (const side of ['home', 'away'] as const) {
      const t = g.teams[side].team;
      const abbr = t.abbreviation ?? String(t.id);
      const id = `mlb:${abbr}`;
      const c = colours[MLB_ALIAS[abbr] ?? abbr];
      if (!teams.has(id))
        teams.set(id, {
          id,
          league_id: 'mlb',
          abbr,
          name: t.teamName ?? t.name,
          color1: c?.color1 ?? '#333333',
          color2: c?.color2 ?? '#BBBBBB',
          logo_url: `https://www.mlbstatic.com/team-logos/${t.id}.svg`,
        });
    }
    const ds = g.status.detailedState;
    const status: GameRow['status'] =
      ds === 'Postponed' ? 'postponed' : ds === 'Cancelled' ? 'canceled' : g.status.abstractGameState === 'Final' ? 'final' : g.status.abstractGameState === 'Live' ? 'in_progress' : 'scheduled';
    const final = status === 'final';
    games.push({
      id: `mlb-${g.gamePk}`,
      league_id: 'mlb',
      starts_at: new Date(g.gameDate).toISOString(),
      home_team_id: `mlb:${g.teams.home.team.abbreviation ?? g.teams.home.team.id}`,
      away_team_id: `mlb:${g.teams.away.team.abbreviation ?? g.teams.away.team.id}`,
      status,
      home_score: final ? (g.teams.home.score ?? null) : null,
      away_score: final ? (g.teams.away.score ?? null) : null,
    });
  }
  return { teams: [...teams.values()], games };
}

// ---------- Provider ----------

const NAMES: Record<LeagueId, [string, string]> = {
  nfl: ['NFL', 'opening kickoff'],
  nba: ['NBA', 'opening tip-off'],
  mlb: ['MLB', 'first pitch'],
  nhl: ['NHL', 'opening puck drop'],
};

const seasonLabel = (league: LeagueId, s: number) => (league === 'nba' || league === 'nhl' ? `${s - 1}-${String(s).slice(2)}` : String(s));

export function makeRealProvider(f: Fetch = fetch): ScheduleProvider {
  return {
    name: 'real',
    async load(now) {
      const seasons = seasonsFromEnv(now);
      const parts = await Promise.all([
        loadEspnLeague(f, 'nfl', seasons.nfl).then((r) => ({ league: 'nfl' as const, ...r })),
        loadEspnLeague(f, 'nba', seasons.nba).then((r) => ({ league: 'nba' as const, ...r })),
        loadMlb(f, seasons.mlb).then((r) => ({ league: 'mlb' as const, ...r })),
        loadEspnLeague(f, 'nhl', seasons.nhl).then((r) => ({ league: 'nhl' as const, ...r })),
      ]);
      const leagues: LeagueRow[] = [];
      for (const p of parts) {
        if (!p.games.length) throw new Error(`No ${NAMES[p.league][0]} games found for the ${seasonLabel(p.league, seasons[p.league])} season.`);
        const opens = p.games.reduce((min, g) => (g.starts_at < min ? g.starts_at : min), p.games[0].starts_at);
        leagues.push({ id: p.league, name: NAMES[p.league][0], season: seasonLabel(p.league, seasons[p.league]), start_word: NAMES[p.league][1], opens_at: opens });
      }
      return { leagues, teams: parts.flatMap((p) => p.teams), games: parts.flatMap((p) => p.games) };
    },
  };
}
