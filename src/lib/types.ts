export type LeagueId = 'nfl' | 'nba' | 'mlb' | 'nhl';
export const LEAGUE_IDS: LeagueId[] = ['nfl', 'nba', 'mlb', 'nhl'];

/** H = home team wins, A = away team wins. */
export type Side = 'H' | 'A';

export interface League {
  id: LeagueId;
  name: string;
  season: string;
  /** Picks for the whole league lock at this instant (the first game of the season). ISO string. */
  opensAt: string;
  /** "opening kickoff", "first pitch"… used in copy. */
  startWord: string;
}

export interface Team {
  id: string; // `${league}:${abbr}`
  league: LeagueId;
  abbr: string;
  name: string;
  color1: string;
  color2: string;
  /** Official logo URL from a licensed data feed. Null shows the colour badge. */
  logoUrl: string | null;
}

export interface Game {
  id: string;
  league: LeagueId;
  startsAt: string; // ISO
  home: string; // team id
  away: string; // team id
  /** Known only once the game is final. */
  winner: Side | null;
}

/** gameId -> side */
export type Picks = Record<string, Side>;

export interface Profile {
  handle: string;
  favoriteTeamId: string | null;
}

export type PlayerKind = 'you' | 'player' | 'sample';

export interface PlayerScore {
  userId: string;
  handle: string;
  kind: PlayerKind;
  byLeague: Record<LeagueId, number>;
}

export interface Standing extends PlayerScore {
  rank: number;
  total: number;
}
