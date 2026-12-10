import type { LeagueId } from '@/lib/types';

export function SportIcon({ league }: { league: LeagueId }) {
  switch (league) {
    case 'nfl':
      return (
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <ellipse cx="12" cy="12" rx="10" ry="6.2" transform="rotate(-35 12 12)" fill="#8a4b22" />
          <path d="M8.5 15.5l7-7M10 11.5l2.5 2.5M11.5 10l2.5 2.5M13 8.5l2.5 2.5" stroke="#fff" strokeWidth="1.2" strokeLinecap="round" />
        </svg>
      );
    case 'nba':
      return (
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <circle cx="12" cy="12" r="10" fill="#e8742a" />
          <path d="M2 12h20M12 2v20M5 5c4 3 4 11 0 14M19 5c-4 3-4 11 0 14" stroke="#3a1a08" strokeWidth="1.2" fill="none" />
        </svg>
      );
    case 'mlb':
      return (
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <circle cx="12" cy="12" r="10" fill="#f4f1ea" />
          <path d="M6 4.5c3 4 3 11 0 15M18 4.5c-3 4-3 11 0 15" stroke="#d22" strokeWidth="1.3" fill="none" strokeDasharray="1.6 1.2" />
        </svg>
      );
    case 'nhl':
      return (
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <ellipse cx="12" cy="15" rx="9.5" ry="4" fill="#000" />
          <rect x="2.5" y="10" width="19" height="5" fill="#111" />
          <ellipse cx="12" cy="10" rx="9.5" ry="4" fill="#2b2f36" />
        </svg>
      );
  }
}
