-- PropSim schema (not yet applied). Mirrors src/lib/types.ts.
create table teams (
  id text primary key,
  sport text not null check (sport in ('NBA','NFL','CFB')),
  abbr text not null,
  name text not null,
  color text,
  logo_url text,
  conference text,
  record text
);

create table players (
  id text primary key,
  sport text not null,
  team_id text references teams(id),
  name text not null,
  pos text,
  headshot_url text,
  external_ids jsonb default '{}'::jsonb -- ids in odds/stats providers
);
create index on players (sport, team_id);

create table games (
  id text primary key,
  sport text not null,
  home_id text references teams(id),
  away_id text references teams(id),
  start_time timestamptz not null,
  spread numeric,
  total numeric,
  status text default 'pregame'
);
create index on games (sport, start_time);

create table game_logs (
  player_id text references players(id),
  game_date date not null,
  season int not null,
  opp_id text references teams(id),
  home boolean,
  minutes numeric,
  stats jsonb not null,
  without_ids text[] default '{}',
  primary key (player_id, game_date)
);

create table markets (
  key text primary key,
  sport text[] not null,
  label text not null
);

create table props (
  id text primary key, -- player:market:line
  player_id text references players(id),
  game_id text references games(id),
  market text references markets(key),
  line numeric not null,
  alt boolean default false
);

create table odds_snapshots (
  prop_id text references props(id),
  book text not null,
  taken_at timestamptz not null default now(),
  line numeric not null,
  over_price int,
  under_price int,
  liquidity numeric,
  primary key (prop_id, book, taken_at)
);
create index on odds_snapshots (prop_id, book, taken_at desc);

create table dvp (
  team_id text references teams(id),
  pos text not null,
  stat text not null,
  rank int not null,
  allowed numeric,
  primary key (team_id, pos, stat)
);

-- per-user data
create table projection_sets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  sport text not null,
  name text not null,
  blend jsonb, -- [{set_id, weight}]
  created_at timestamptz default now()
);

create table projections (
  set_id uuid references projection_sets(id) on delete cascade,
  player_id text references players(id),
  uploaded_name text,
  uploaded_team text,
  stat text not null,
  mean numeric not null,
  sd numeric,
  primary key (set_id, player_id, stat)
);

create table user_settings (
  user_id uuid primary key references auth.users(id) on delete cascade,
  settings jsonb not null default '{}'::jsonb,
  watchlist text[] default '{}',
  overrides jsonb default '{}'::jsonb,
  mapping_templates jsonb default '[]'::jsonb
);

alter table projection_sets enable row level security;
alter table projections enable row level security;
alter table user_settings enable row level security;
create policy "own sets" on projection_sets for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "own projections" on projections for all using (exists (select 1 from projection_sets s where s.id = set_id and s.user_id = auth.uid()));
create policy "own settings" on user_settings for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
