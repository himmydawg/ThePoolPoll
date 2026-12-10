/**
 * Deterministic sample season: realistic opening dates and game counts, made-up matchups and results.
 * Used by demo mode and by the "sample" schedule provider that seeds a fresh database.
 */
import { TEAMS } from './teams';
import { dayNumber, etToIso } from './time';
import type { Game, League, LeagueId, Picks, Side, Team } from './types';
import { LEAGUE_IDS } from './types';

export const h32 = (...n: number[]): number => {
  let h = 2166136261;
  for (const x of n) {
    h = Math.imul(h ^ x, 16777619);
    h ^= h >>> 13;
    h = Math.imul(h, 1540483477);
    h ^= h >>> 15;
  }
  return (h >>> 0) / 4294967296;
};

interface Spec {
  name: string;
  open: string;
  days: number;
  rounds: number;
  spread: number;
  homeEdge: number;
  startWord: string;
  times: string[];
}

const SPEC: Record<LeagueId, Spec> = {
  nfl: { name: 'NFL', open: '2027-09-09', days: 0, rounds: 17, spread: 1.0, homeEdge: 0.3, startWord: 'opening kickoff', times: ['1:00 PM', '1:00 PM', '1:00 PM', '4:05 PM', '4:25 PM'] },
  nba: { name: 'NBA', open: '2027-10-19', days: 179, rounds: 82, spread: 1.1, homeEdge: 0.25, startWord: 'opening tip-off', times: ['7:00 PM', '7:30 PM', '8:00 PM', '10:00 PM'] },
  mlb: { name: 'MLB', open: '2027-03-25', days: 185, rounds: 162, spread: 0.5, homeEdge: 0.12, startWord: 'first pitch', times: ['1:05 PM', '6:40 PM', '7:05 PM', '7:10 PM', '9:40 PM'] },
  nhl: { name: 'NHL', open: '2027-10-07', days: 190, rounds: 82, spread: 0.6, homeEdge: 0.15, startWord: 'opening puck drop', times: ['7:00 PM', '7:30 PM', '8:00 PM', '10:00 PM'] },
};

export interface SampleGame extends Omit<Game, 'winner'> {
  /** The simulated result. Reveal it only once the game has been played. */
  result: Side;
  /** Home team's edge, used to simulate how sample players pick. */
  edge: number;
}

export interface SampleSeason {
  leagues: League[];
  teams: Team[];
  games: SampleGame[];
}

let cached: SampleSeason | null = null;

export function sampleSeason(): SampleSeason {
  if (cached) return cached;
  const leagues: League[] = [];
  const games: SampleGame[] = [];
  LEAGUE_IDS.forEach((id, li) => {
    const S = SPEC[id];
    const seed = li * 1009 + 17;
    const teams = TEAMS.filter((t) => t.league === id);
    const strength = teams.map((_, t) => (h32(seed, t, 7) - 0.5) * S.spread * 2);
    const od = dayNumber(S.open);
    const lg: SampleGame[] = [];
    for (let r = 0; r < S.rounds; r++) {
      const idx = teams.map((_, t) => t);
      for (let i = idx.length - 1; i > 0; i--) {
        const j = Math.floor(h32(seed, r, i, 3) * (i + 1));
        [idx[i], idx[j]] = [idx[j], idx[i]];
      }
      const base = id === 'nfl' ? od + 7 * r : od + Math.floor((r * S.days) / S.rounds);
      const perRound = idx.length / 2;
      for (let g = 0; g < perRound; g++) {
        const h = idx[2 * g];
        const a = idx[2 * g + 1];
        const i = lg.length;
        const day = id === 'nfl' ? base + (g ? 3 : 0) : base;
        const time =
          id === 'nfl' && g === 0 ? '8:15 PM' : id === 'nfl' && g === perRound - 1 ? '8:20 PM' : S.times[Math.floor(h32(seed, i, 11) * S.times.length)];
        const edge = strength[h] - strength[a] + S.homeEdge;
        const p = 1 / (1 + Math.exp(-edge));
        lg.push({
          id: `${id}-2027-${String(i + 1).padStart(4, '0')}`,
          league: id,
          startsAt: etToIso(day, time),
          home: teams[h].id,
          away: teams[a].id,
          result: h32(seed, i, 99) < p ? 'H' : 'A',
          edge,
        });
      }
    }
    lg.sort((x, y) => x.startsAt.localeCompare(y.startsAt));
    leagues.push({ id, name: S.name, season: id === 'mlb' ? '2027' : '2027-28', opensAt: lg[0].startsAt, startWord: S.startWord });
    games.push(...lg);
  });
  cached = { leagues, teams: TEAMS, games };
  return cached;
}

/** Results are known about three hours after the start time. */
export const GAME_LENGTH_MS = 3 * 36e5;

export function revealWinner(g: SampleGame, now: number): Side | null {
  return Date.parse(g.startsAt) + GAME_LENGTH_MS <= now ? g.result : null;
}

const SAMPLE_NAMES =
  'BleacherBrain,SundayScaries,BoxScoreBetty,TheSixthMan,CurveballCarl,IcedOutIggy,GridironGwen,RallyCapRay,BuzzerBeaterBo,PowerPlayPat,FourthAndLong,DeepThreeDee,WalkOffWes,HatTrickHana,RedZoneRita,FastBreakFin,SeventhInning,SlapShotSam,TwoMinuteDrill,AndOneAlex,DingerDan,FiveHoleFaye,BlitzBianca,PickAndRollie,BullpenBen,BlueLineBree,HailMaryMo,BackdoorCut,SinkerSue,GlovesaveGus'.split(',');

export interface SamplePlayer {
  id: string;
  handle: string;
  picks: Picks;
}

const hashStr = (str: string) => {
  let h = 0;
  for (let i = 0; i < str.length; i++) h = Math.imul(h ^ str.charCodeAt(i), 2654435761);
  return h >>> 0;
};

/** Thirty simulated players of varying skill who picked every game in the list. */
export function samplePlayers(games: Pick<Game, 'id' | 'home' | 'away'>[] = sampleSeason().games): SamplePlayer[] {
  const strength = (team: string) => (h32(hashStr(team), 7) - 0.5) * 1.6;
  return SAMPLE_NAMES.map((handle, r) => {
    const skill = 0.2 + h32(r, 77) * 1.2;
    const picks: Picks = {};
    games.forEach((g, gi) => {
      const edge = 'edge' in g && typeof g.edge === 'number' ? g.edge : strength(g.home) - strength(g.away) + 0.2;
      const v = edge * skill + (h32(r, gi, 5) - 0.5) * 3.2;
      picks[g.id] = v > 0 ? 'H' : 'A';
    });
    return { id: `sample-${r}`, handle, picks };
  });
}
