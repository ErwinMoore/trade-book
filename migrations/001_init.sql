create table app_meta (
  stage text not null,
  key text not null,
  value text not null,
  primary key (stage, key)
);

create table fills (
  id text primary key,
  stage text not null,
  external_id text not null,
  broker text not null,
  account_key text not null default '',
  account_type text not null,
  symbol text not null,
  side text not null,
  quantity double precision not null,
  price double precision not null,
  fee double precision not null default 0,
  filled_at timestamptz not null,
  sample boolean not null default false,
  unique (stage, external_id)
);

create table trades (
  id text primary key,
  stage text not null,
  round_trip_key text not null,
  broker text not null,
  account_key text not null default '',
  account_type text not null,
  symbol text not null,
  side text not null,
  status text not null,
  quantity double precision not null,
  open_quantity double precision not null default 0,
  average_entry double precision not null,
  average_exit double precision,
  fees double precision not null default 0,
  net_pnl double precision,
  planned_stop double precision,
  setup text,
  notes text not null default '',
  opened_at timestamptz not null,
  closed_at timestamptz,
  legs jsonb not null default '[]'::jsonb,
  sample boolean not null default false,
  source text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (stage, round_trip_key)
);

create table trade_mistakes (
  trade_id text not null references trades (id) on delete cascade,
  tag text not null,
  primary key (trade_id, tag)
);

create table screenshots (
  id text primary key,
  stage text not null,
  trade_id text not null references trades (id) on delete cascade,
  content_type text not null,
  byte_size integer not null,
  bytes bytea not null,
  created_at timestamptz not null default now()
);

create table scorecards (
  stage text not null,
  week_ending text not null,
  discipline integer not null,
  risk_control integer not null,
  consistency integer not null,
  patience integer not null,
  coachability integer not null,
  skill integer not null,
  kind text not null,
  updated_at timestamptz not null default now(),
  primary key (stage, week_ending)
);

create table daily_checks (
  stage text not null,
  trading_day text not null,
  stop_after_fill boolean,
  no_chasing boolean,
  waited_for_new_high boolean,
  stopped_after_two boolean,
  position_half_account boolean,
  sample boolean not null default false,
  updated_at timestamptz not null default now(),
  primary key (stage, trading_day)
);

create index trades_stage_opened_idx on trades (stage, opened_at desc);
create index fills_stage_symbol_idx on fills (stage, symbol, filled_at);
create index screenshots_trade_idx on screenshots (trade_id);
