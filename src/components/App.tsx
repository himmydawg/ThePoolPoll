'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useBackend, type Backend } from '@/lib/backend';
import { bulkChanges, gradedCounts, isLocked, rank, type BulkKind } from '@/lib/scoring';
import { dayNumber, etDay, fmtDate, fmtTime } from '@/lib/time';
import type { Game, LeagueId, Picks, Side } from '@/lib/types';
import { LEAGUE_IDS } from '@/lib/types';
import { TeamMark, isLight } from './TeamMark';
import { SportIcon } from './SportIcon';

type View = 'picks' | 'board' | 'rules';
const num = (n: number) => n.toLocaleString('en-US');

export default function App() {
  const b = useBackend();
  const [view, setView] = useState<View>('picks');
  const [toast, setToast] = useState<{ msg: string; undo?: Picks } | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const say = (msg: string, undo?: Picks) => {
    setToast({ msg, undo });
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 5000);
  };

  if (b.error) return <Shell b={b}><p className="status locked">Couldn’t load the pool: {b.error}</p></Shell>;
  if (!b.ready) return <Shell b={b}><p className="note">Loading the pool…</p></Shell>;
  if (!b.leagues.length || !b.games.length)
    return <Shell b={b}><p className="status locked">No season is loaded yet. Run the schedule sync described in the README.</p></Shell>;

  const undo = async () => {
    if (!toast?.undo) return;
    const prev = toast.undo;
    const changes: Record<string, Side | null> = {};
    for (const id of new Set([...Object.keys(prev), ...Object.keys(b.picks)])) if (prev[id] !== b.picks[id]) changes[id] = prev[id] ?? null;
    setToast(null);
    await b.setPicks(changes).catch((e) => say(e.message));
  };

  return (
    <Shell b={b}>
      <nav className="tabs">
        {(
          [
            ['picks', 'My picks'],
            ['board', 'Leaderboard'],
            ['rules', 'Rules'],
          ] as [View, string][]
        ).map(([v, l]) => (
          <button key={v} className={view === v ? 'on' : ''} onClick={() => setView(v)}>
            {l}
          </button>
        ))}
      </nav>
      {view === 'picks' && <PickSheet b={b} say={say} />}
      {view === 'board' && <Leaderboard b={b} />}
      {view === 'rules' && <Rules b={b} />}
      {toast && (
        <div className="toast" role="status">
          <span>{toast.msg}</span>
          {toast.undo && <button onClick={undo}>Undo</button>}
        </div>
      )}
    </Shell>
  );
}

function Shell({ b, children }: { b: Backend; children: React.ReactNode }) {
  return (
    <>
      <header className="top band">
        <div className="wrap">
          <div className="brand">
            <h1>
              The Poll <span>Pool</span>
            </h1>
            <p>Pick the winner of every regular-season game before opening day. One pool, everyone in it.</p>
          </div>
          {b.ready && <MeBox b={b} />}
        </div>
      </header>
      {b.ready && b.setNow && <DemoClock b={b} />}
      <main className="band">
        <div className="wrap">{children}</div>
      </main>
      <footer className="band">
        <div className="wrap">
          {b.mode === 'demo'
            ? 'Demo mode: sample schedules, simulated results and 30 sample players. Connect Supabase to run the real pool.'
            : 'Free to play. Team badges show until official logos load from the data feed.'}
        </div>
      </footer>
    </>
  );
}

function MeBox({ b }: { b: Backend }) {
  const [editing, setEditing] = useState(false);
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [handle, setHandle] = useState(b.profile?.handle ?? '');
  const [fav, setFav] = useState(b.profile?.favoriteTeamId ?? '');

  if (!b.user) {
    return (
      <form
        className="join"
        onSubmit={async (e) => {
          e.preventDefault();
          setErr(null);
          try {
            await b.signIn(email.trim());
            setSent(true);
          } catch (x) {
            setErr((x as Error).message);
          }
        }}
      >
        <label htmlFor="email">{sent ? 'Check your email for a sign-in link' : 'Sign in to join the pool, it’s free'}</label>
        <input id="email" type="email" required placeholder="you@example.com" value={email} onChange={(e) => setEmail(e.target.value)} />
        <button className="btn pri">{sent ? 'Resend link' : 'Email me a link'}</button>
        {err && <small className="err">{err}</small>}
      </form>
    );
  }

  if (!b.profile || editing) {
    return (
      <form
        className="join"
        onSubmit={async (e) => {
          e.preventDefault();
          setErr(null);
          try {
            await b.saveProfile({ handle: handle.trim().slice(0, 20), favoriteTeamId: fav || null });
            setEditing(false);
          } catch (x) {
            setErr((x as Error).message);
          }
        }}
      >
        <label htmlFor="handle">{editing ? 'Edit your entry' : 'Join the pool, it’s free'}</label>
        <input id="handle" required minLength={2} maxLength={20} placeholder="Player name" value={handle} onChange={(e) => setHandle(e.target.value)} />
        <select id="fav" aria-label="Favourite team" value={fav} onChange={(e) => setFav(e.target.value)}>
          <option value="">Favourite team (optional)</option>
          {b.leagues.map((l) => (
            <optgroup key={l.id} label={l.name}>
              {Object.values(b.teams)
                .filter((t) => t.league === l.id)
                .map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.abbr} {t.name}
                  </option>
                ))}
            </optgroup>
          ))}
        </select>
        <button className="btn pri">{editing ? 'Save' : 'Join'}</button>
        {err && <small className="err">{err}</small>}
      </form>
    );
  }

  const st = rank(b.scores, 'all');
  const me = st.find((r) => r.kind === 'you');
  const graded = Object.values(gradedCounts(b.games)).reduce((s, n) => s + n, 0);
  const made = Object.keys(b.picks).length;
  return (
    <div className="me">
      <div className="stat">
        <small>Player</small>
        <b>{b.profile.handle}</b>
        <br />
        <button onClick={() => setEditing(true)}>Edit entry</button>
        {b.mode === 'live' && (
          <button onClick={() => b.signOut()} style={{ marginLeft: 10 }}>
            Sign out
          </button>
        )}
      </div>
      <div className="stat">
        <small>Picks made</small>
        <b>{num(made)}</b>
        <small>of {num(b.games.length)}</small>
      </div>
      <div className="stat">
        <small>{graded ? 'Pool rank' : 'Correct'}</small>
        <b>{graded && me ? `#${me.rank}` : '0'}</b>
        <small>{graded ? `of ${st.length}` : 'no games yet'}</small>
      </div>
    </div>
  );
}

function DemoClock({ b }: { b: Backend }) {
  const min = dayNumber('2027-03-01') * 864e5 + 17 * 36e5;
  const max = dayNumber('2028-04-20') * 864e5 + 17 * 36e5;
  const presets: [string, string][] = [
    ['Preseason', '2027-03-01'],
    ['Jul 4', '2027-07-04'],
    ['Dec 1', '2027-12-01'],
    ['Season over', '2028-04-20'],
  ];
  return (
    <div className="clock band">
      <div className="wrap">
        <small>Demo clock</small>
        <strong>{fmtDate(b.now, { year: 'numeric' })}</strong>
        <input
          type="range"
          aria-label="Demo clock date"
          min={min}
          max={max}
          step={864e5}
          value={b.now}
          onChange={(e) => b.setNow?.(Number(e.target.value))}
        />
        <div className="pre">
          {presets.map(([l, d]) => (
            <button key={l} onClick={() => b.setNow?.(dayNumber(d) * 864e5 + 17 * 36e5)}>
              {l}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

function useWeeks(b: Backend) {
  return useMemo(() => {
    const opens: Record<string, number> = {};
    for (const l of b.leagues) opens[l.id] = etDay(l.opensAt);
    const week: Record<string, number> = {};
    const count: Record<string, number> = {};
    for (const g of b.games) {
      const w = Math.max(1, Math.floor((etDay(g.startsAt) - opens[g.league]) / 7) + 1);
      week[g.id] = w;
      count[g.league] = Math.max(count[g.league] ?? 0, w);
    }
    return { week, count };
  }, [b.games, b.leagues]);
}

function PickSheet({ b, say }: { b: Backend; say: (m: string, undo?: Picks) => void }) {
  const [lg, setLg] = useState<LeagueId>(b.leagues[0]?.id ?? 'nfl');
  const [wkBy, setWkBy] = useState<Record<string, number>>({});
  const { week, count } = useWeeks(b);
  const weeksRef = useRef<HTMLDivElement>(null);
  const league = b.leagues.find((l) => l.id === lg)!;
  const lgGames = useMemo(() => b.games.filter((g) => g.league === lg), [b.games, lg]);
  const wk = wkBy[lg] ?? 1;
  const locked = isLocked(league, b.now);
  const made = lgGames.filter((g) => b.picks[g.id]).length;
  const fav = b.profile?.favoriteTeamId?.startsWith(lg + ':') ? b.profile.favoriteTeamId : null;

  useEffect(() => {
    const el = weeksRef.current?.querySelector<HTMLElement>('.on');
    if (el && weeksRef.current) weeksRef.current.scrollLeft = el.offsetLeft - weeksRef.current.offsetLeft - 40;
  }, [lg, wk]);

  const needsJoin = !b.user || !b.profile;
  const apply = async (changes: Record<string, Side | null>, msg?: string) => {
    if (needsJoin) return say(b.user ? 'Join the pool first: pick a player name above.' : 'Sign in above to make picks.');
    const n = Object.keys(changes).length;
    const before = b.picks;
    try {
      await b.setPicks(changes);
      if (msg) say(`${num(n)} ${league.name} pick${n === 1 ? '' : 's'} changed`, before);
    } catch (e) {
      say((e as Error).message);
    }
  };
  const bulk = (kind: BulkKind) => {
    const games = kind === 'clear' ? lgGames.filter((g) => week[g.id] === wk) : lgGames;
    apply(bulkChanges(kind, games, b.picks, { splits: b.splits, favoriteTeamId: fav }), 'bulk');
  };

  const days = Math.ceil((Date.parse(league.opensAt) - b.now) / 864e5);
  const weekGames = lgGames.filter((g) => week[g.id] === wk);
  const byDay: [string, Game[]][] = [];
  for (const g of weekGames) {
    const key = fmtDate(g.startsAt);
    if (byDay.length && byDay[byDay.length - 1][0] === key) byDay[byDay.length - 1][1].push(g);
    else byDay.push([key, [g]]);
  }

  return (
    <>
      <div className="lgs">
        {b.leagues.map((l) => {
          const lgs = b.games.filter((g) => g.league === l.id);
          const m = lgs.filter((g) => b.picks[g.id]).length;
          return (
            <button key={l.id} className={`lt ${l.id === lg ? 'on' : ''}`} onClick={() => setLg(l.id)}>
              <b>
                <SportIcon league={l.id} />
                {l.name}
              </b>
              <small>
                {isLocked(l, b.now) ? 'Locked' : 'Open'} · {num(m)} of {num(lgs.length)}
              </small>
              <i style={{ width: `${lgs.length ? (m / lgs.length) * 100 : 0}%` }} />
            </button>
          );
        })}
      </div>

      {locked ? (
        <div className="status locked">
          <p>
            <b>{league.name} picks are locked.</b> They locked at the {league.startWord} on {fmtDate(league.opensAt)}. You picked {num(made)} of{' '}
            {num(lgGames.length)} games, and unpicked games score zero.
          </p>
        </div>
      ) : (
        <div className="status">
          <p>
            <b>
              {num(lgGames.length - made)} {league.name} games left to pick.
            </b>{' '}
            Picks lock at the {league.startWord}, {fmtDate(league.opensAt, { year: 'numeric' })} at {fmtTime(league.opensAt)} ET,{' '}
            {days <= 1 ? 'within a day' : `in ${days} days`}.
          </p>
        </div>
      )}

      {!locked && (
        <div className="tools">
          <button className="btn" onClick={() => bulk('home')}>
            Fill blanks with home teams
          </button>
          <button className="btn" onClick={() => bulk('pool')}>
            Fill blanks with the pool’s favourite
          </button>
          {fav && (
            <button className="btn" onClick={() => bulk('favorite')}>
              Back {b.teams[fav]?.abbr} in every game
            </button>
          )}
          <button className="btn" onClick={() => bulk('clear')}>
            Clear week {wk}
          </button>
        </div>
      )}

      <div className="weeks" ref={weeksRef}>
        {Array.from({ length: count[lg] ?? 0 }, (_, i) => i + 1).map((w) => {
          const gs = lgGames.filter((g) => week[g.id] === w);
          if (!gs.length) return null;
          const full = gs.every((g) => b.picks[g.id]);
          const past = Date.parse(gs[gs.length - 1].startsAt) < b.now;
          return (
            <button
              key={w}
              className={`${w === wk ? 'on' : ''} ${full ? 'full' : ''} ${past ? 'past' : ''}`}
              onClick={() => setWkBy({ ...wkBy, [lg]: w })}
              aria-label={`Week ${w}${full ? ', all picked' : ''}`}
            >
              <b>{w}</b>
              {fmtDate(gs[0].startsAt, { weekday: undefined })}
            </button>
          );
        })}
      </div>
      <p className="note">
        Week {wk} of {count[lg]}. Times are Eastern. The percentages show how the rest of the pool picked each game.
      </p>

      {byDay.map(([day, gs]) => (
        <section key={day}>
          <div className="day">
            <span>{day}</span>
            <span>
              {gs.length} game{gs.length > 1 ? 's' : ''}
            </span>
          </div>
          {gs.map((g) => (
            <GameRow key={g.id} g={g} b={b} locked={locked} fav={fav} onPick={(s) => apply({ [g.id]: b.picks[g.id] === s ? null : s })} />
          ))}
        </section>
      ))}
    </>
  );
}

function GameRow({ g, b, locked, fav, onPick }: { g: Game; b: Backend; locked: boolean; fav: string | null; onPick: (s: Side) => void }) {
  const my = b.picks[g.id];
  const hp = Math.round((b.splits[g.id] ?? 0.5) * 100);
  const home = b.teams[g.home];
  const away = b.teams[g.away];
  const btn = (side: Side) => {
    const t = side === 'H' ? home : away;
    let c = 'tm';
    if (g.winner) {
      if (g.winner === side) c += ' win';
      else if (my !== side) c += ' lose';
      if (my === side) c += g.winner === side ? ' ok' : ' bad';
    } else if (my === side) c += ' pk';
    return (
      <button
        className={c}
        style={{ '--c1': t.color1, '--c2': t.color2, '--ct': isLight(t.color1) ? '#111' : '#fff' } as React.CSSProperties}
        disabled={locked}
        aria-pressed={my === side}
        aria-label={`${t.name} (${side === 'H' ? 'home' : 'away'})`}
        onClick={() => onPick(side)}
      >
        <TeamMark team={t} />
        <span className="tn">
          <b>{t.name}</b>
          <span>
            {t.abbr} · {side === 'H' ? 'Home' : 'Away'}
          </span>
        </span>
        <i className="mk" />
      </button>
    );
  };
  return (
    <div className={`game ${fav && (g.home === fav || g.away === fav) ? 'fav' : ''}`}>
      {btn('A')}
      <div className="mid">
        <b>{fmtTime(g.startsAt)}</b>
        <span className="at">@</span>
        <span>
          {100 - hp}% · {hp}%
        </span>
        <div className="bar" style={{ '--ac': away.color1, '--hc': home.color1 } as React.CSSProperties} title="Share of the pool picking each team">
          <i style={{ width: `${hp}%` }} />
        </div>
      </div>
      {btn('H')}
    </div>
  );
}

function Leaderboard({ b }: { b: Backend }) {
  const [f, setF] = useState<LeagueId | 'all'>('all');
  const gc = gradedCounts(b.games);
  const g = f === 'all' ? LEAGUE_IDS.reduce((s, k) => s + gc[k], 0) : gc[f];
  const rows = rank(b.scores, f);
  const me = rows.find((r) => r.kind === 'you');
  const pct = (t: number) => (g ? `${((t / g) * 100).toFixed(1)}%` : '–');
  const next = b.leagues.filter((l) => !isLocked(l, b.now)).sort((x, y) => x.opensAt.localeCompare(y.opensAt))[0];

  return (
    <>
      {g && me ? (
        <div className="card">
          <div>
            <small>Your rank</small>
            <span className="big">#{me.rank}</span>
          </div>
          <div>
            <small>Correct picks</small>
            <b>
              {num(me.total)} of {num(g)}
            </b>
          </div>
          <div>
            <small>Accuracy</small>
            <b>{pct(me.total)}</b>
          </div>
          <div>
            <small>Players</small>
            <b>{rows.length}</b>
          </div>
        </div>
      ) : (
        <div className="card">
          <div>
            <small>{g ? 'Join the pool to get a rank' : 'No games played yet'}</small>
            <b>{g ? 'Sign in and make your picks.' : `Scoring starts ${next ? `at the ${next.startWord}, ${fmtDate(next.opensAt)}` : 'when the season starts'}.`}</b>
            {b.mode === 'demo' && !g && <small>Move the demo clock forward to see the standings fill in.</small>}
          </div>
        </div>
      )}
      <div className="chips">
        {(['all', ...LEAGUE_IDS] as const).map((x) => (
          <button key={x} className={x === f ? 'on' : ''} onClick={() => setF(x)}>
            {x === 'all' ? 'All leagues' : b.leagues.find((l) => l.id === x)?.name}
          </button>
        ))}
      </div>
      <div className="scroll">
        <table>
          <thead>
            <tr>
              <th>#</th>
              <th>Player</th>
              <th>Correct</th>
              <th>Pct</th>
              {f === 'all' && b.leagues.map((l) => <th key={l.id}>{l.name}</th>)}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.userId} className={r.kind === 'you' ? 'you' : ''}>
                <td>{r.rank}</td>
                <td>
                  {r.handle}
                  {r.kind !== 'player' && <span className="tag">{r.kind === 'you' ? 'you' : 'sample'}</span>}
                </td>
                <td>{num(r.total)}</td>
                <td>{pct(r.total)}</td>
                {f === 'all' && b.leagues.map((l) => <td key={l.id}>{num(r.byLeague[l.id])}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="note">Ties share a rank.</p>
    </>
  );
}

function Rules({ b }: { b: Backend }) {
  const per = b.leagues.map((l) => `${l.name} ${num(b.games.filter((g) => g.league === l.id).length)}`).join(', ');
  return (
    <div className="rules">
      <h2>How the pool works</h2>
      <ol>
        <li>One free entry per person. No money changes hands.</li>
        <li>
          Before each league’s season starts, pick the winner of every regular-season game: {per}. That is {num(b.games.length)} picks in all.
        </li>
        <li>Each league locks at its first game of the season. After that, picks can’t change.</li>
        <li>Every correct pick is worth one point. Games you leave blank score zero. Postponed or cancelled games don’t count.</li>
        <li>One leaderboard ranks everyone in the pool, overall and for each league. Players with the same score share a rank.</li>
        <li>Other players’ picks stay hidden until their league locks. Before then you only see the pool’s overall split.</li>
      </ol>
      <h3>Shortcuts for big schedules</h3>
      <p>
        Nobody wants to tap 2,430 baseball games one by one, so each league has fill tools: home teams, the pool’s favourite, or your team in every
        game. Fill the blanks, then change the games you feel strongly about.
      </p>
    </div>
  );
}
