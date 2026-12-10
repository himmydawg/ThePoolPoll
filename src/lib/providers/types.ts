import type { LeagueId } from '../types';

/** Rows in the shape of the database tables. A provider maps its feed into these. */
export interface LeagueRow {
  id: LeagueId;
  name: string;
  season: string;
  start_word: string;
  opens_at: string;
}

export interface TeamRow {
  id: string;
  league_id: LeagueId;
  abbr: string;
  name: string;
  color1: string;
  color2: string;
  logo_url: string | null;
}

export interface GameRow {
  id: string;
  league_id: LeagueId;
  starts_at: string;
  home_team_id: string;
  away_team_id: string;
  status: 'scheduled' | 'in_progress' | 'final' | 'postponed' | 'canceled';
  home_score: number | null;
  away_score: number | null;
}

export interface ScheduleProvider {
  name: string;
  /** Season schedule, teams (with logo URLs where licensed) and current results. */
  load(now: Date): Promise<{ leagues: LeagueRow[]; teams: TeamRow[]; games: GameRow[] }>;
}
