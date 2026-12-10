-- The Poll Pool: schema, row-level security and scoring functions.
-- The lock is enforced here, not in the browser: a pick can only be written while its league is still open.

create table public.leagues (
  id text primary key check (id in ('nfl', 'nba', 'mlb', 'nhl')),
  name text not null,
  season text not null,
  start_word text not null default 'first game',
  -- Every pick for the league locks at this instant (the first game of the season).
  opens_at timestamptz not null
);

create table public.teams (
  id text primary key, -- 'nfl:DAL'
  league_id text not null references public.leagues (id),
  abbr text not null,
  name text not null,
  color1 text not null check (color1 ~ '^#[0-9A-Fa-f]{6}$'),
  color2 text not null check (color2 ~ '^#[0-9A-Fa-f]{6}$'),
  -- Official logo from a licensed data feed. Null shows the colour badge.
  logo_url text check (logo_url is null or logo_url like 'https://%'),
  unique (league_id, abbr)
);

create table public.games (
  id text primary key, -- the data provider's game id
  league_id text not null references public.leagues (id),
  starts_at timestamptz not null,
  home_team_id text not null references public.teams (id),
  away_team_id text not null references public.teams (id),
  status text not null default 'scheduled' check (status in ('scheduled', 'in_progress', 'final', 'postponed', 'canceled')),
  home_score int,
  away_score int,
  -- H or A once the game is final. Postponed, cancelled and tied games stay null and score for nobody.
  winner text generated always as (
    case
      when status = 'final' and home_score > away_score then 'H'
      when status = 'final' and away_score > home_score then 'A'
    end
  ) stored,
  check (home_team_id <> away_team_id)
);
create index games_league_start on public.games (league_id, starts_at);

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  handle text not null check (char_length(handle) between 2 and 20),
  favorite_team_id text references public.teams (id),
  created_at timestamptz not null default now()
);
create unique index profiles_handle_ci on public.profiles (lower(handle));

create table public.picks (
  user_id uuid not null references public.profiles (id) on delete cascade,
  game_id text not null references public.games (id) on delete cascade,
  pick text not null check (pick in ('H', 'A')),
  updated_at timestamptz not null default now(),
  primary key (user_id, game_id)
);
create index picks_game on public.picks (game_id);

create function public.touch_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end $$;
create trigger picks_touch before update on public.picks for each row execute function public.touch_updated_at();

-- True while the game's league has not started. Security definer so policies can read leagues cheaply.
create function public.game_is_open(p_game_id text) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((
    select now() < l.opens_at
    from public.games g join public.leagues l on l.id = g.league_id
    where g.id = p_game_id
  ), false)
$$;

alter table public.leagues enable row level security;
alter table public.teams enable row level security;
alter table public.games enable row level security;
alter table public.profiles enable row level security;
alter table public.picks enable row level security;

create policy "Schedules are public" on public.leagues for select to anon, authenticated using (true);
create policy "Teams are public" on public.teams for select to anon, authenticated using (true);
create policy "Games are public" on public.games for select to anon, authenticated using (true);
-- Leagues, teams and games are written only by the schedule sync, which uses the secret key and bypasses RLS.

create policy "Player names are public" on public.profiles for select to anon, authenticated using (true);
create policy "Create your own profile" on public.profiles for insert to authenticated with check (id = (select auth.uid()));
create policy "Edit your own profile" on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

-- You always see your own picks. Everyone else's become visible once their league locks, so nobody can copy.
create policy "Read picks" on public.picks for select to anon, authenticated
  using (user_id = (select auth.uid()) or not public.game_is_open(game_id));
create policy "Make picks before the lock" on public.picks for insert to authenticated
  with check (user_id = (select auth.uid()) and public.game_is_open(game_id));
create policy "Change picks before the lock" on public.picks for update to authenticated
  using (user_id = (select auth.uid()) and public.game_is_open(game_id))
  with check (user_id = (select auth.uid()) and public.game_is_open(game_id));
create policy "Remove picks before the lock" on public.picks for delete to authenticated
  using (user_id = (select auth.uid()) and public.game_is_open(game_id));

-- Leaderboard: correct picks per player and league. Security definer so it can count everyone's picks
-- while exposing only totals.
create function public.leaderboard()
returns table (user_id uuid, handle text, nfl bigint, nba bigint, mlb bigint, nhl bigint)
language sql stable security definer set search_path = '' as $$
  select p.id, p.handle,
    count(*) filter (where g.league_id = 'nfl' and pk.pick = g.winner),
    count(*) filter (where g.league_id = 'nba' and pk.pick = g.winner),
    count(*) filter (where g.league_id = 'mlb' and pk.pick = g.winner),
    count(*) filter (where g.league_id = 'nhl' and pk.pick = g.winner)
  from public.profiles p
  left join public.picks pk on pk.user_id = p.id
  left join public.games g on g.id = pk.game_id and g.winner is not null
  group by p.id, p.handle
$$;

-- Share of the pool picking the home team in each game. Totals only, never who picked what.
create function public.pick_splits()
returns table (game_id text, home_share real, picks bigint)
language sql stable security definer set search_path = '' as $$
  select game_id, avg((pick = 'H')::int)::real, count(*)
  from public.picks
  group by game_id
$$;

revoke execute on function public.game_is_open(text) from public;
grant execute on function public.game_is_open(text) to anon, authenticated;
