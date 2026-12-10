import type { Game, League, Picks, PlayerScore, Profile, Side, Team } from '../types';

export interface Backend {
  mode: 'demo' | 'live';
  ready: boolean;
  error: string | null;
  /** Current time. In demo mode the person can move it with the demo clock. */
  now: number;
  setNow?: (t: number) => void;
  /** Demo clock range and shortcuts. */
  clock?: { min: number; max: number; presets: [string, number][] };
  /** Where demo mode's season came from. */
  source?: 'real' | 'sample';
  leagues: League[];
  teams: Record<string, Team>;
  /** Sorted by start time. */
  games: Game[];
  /** Signed-in user, or null. Demo mode always has a local user. */
  user: { id: string; email?: string } | null;
  profile: Profile | null;
  picks: Picks;
  /** gameId -> share of the pool that picked the home team (0..1). */
  splits: Record<string, number>;
  /** Everyone's points, unranked. */
  scores: PlayerScore[];
  setPicks: (changes: Record<string, Side | null>) => Promise<void>;
  saveProfile: (p: Profile) => Promise<void>;
  signIn: (email: string) => Promise<void>;
  signOut: () => Promise<void>;
  refresh: () => void;
}
