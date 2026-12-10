'use client';
import { useState } from 'react';
import type { Team } from '@/lib/types';

export const isLight = (hex: string) => {
  const n = parseInt(hex.slice(1), 16);
  return (0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255 > 0.5;
};

/** Shield in the team's colours with its abbreviation. Stands in until an official logo loads. */
export function TeamBadge({ team, size = 40 }: { team: Team; size?: number }) {
  const long = team.abbr.length > 2;
  return (
    <svg className="bdg" width={size} height={size * 1.1} viewBox="0 0 40 44" aria-hidden="true">
      <path d="M20 1.5 38 7.5v14c0 11-7.5 17.5-18 21C9.5 39 2 32.5 2 21.5v-14z" fill={team.color1} stroke={team.color2} strokeWidth="2.5" />
      <path d="M20 5 34 9.8v6.2H6V9.8z" fill="#ffffff" opacity=".12" />
      <text
        x="20"
        y={long ? 28 : 29}
        textAnchor="middle"
        fontSize={long ? 12.5 : 15}
        fontWeight="700"
        fill={isLight(team.color1) ? '#111' : '#fff'}
        fontFamily="var(--font-display), 'Arial Narrow', sans-serif"
      >
        {team.abbr}
      </text>
    </svg>
  );
}

/** The team's official logo when the data feed provides one, otherwise its colour badge. */
export function TeamMark({ team }: { team: Team }) {
  const [state, setState] = useState<'loading' | 'ok' | 'failed'>('loading');
  const url = team.logoUrl && /^https:\/\//.test(team.logoUrl) ? team.logoUrl : null;
  if (!url || state === 'failed') return <TeamBadge team={team} />;
  return (
    <span className={`lg ${state === 'ok' ? 'ok' : ''}`}>
      {/* eslint-disable-next-line @next/next/no-img-element -- logos come from the data feed's CDN */}
      <img src={url} alt="" width={44} height={44} onLoad={() => setState('ok')} onError={() => setState('failed')} />
      <TeamBadge team={team} />
    </span>
  );
}
