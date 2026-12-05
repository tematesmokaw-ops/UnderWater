-- ATLAS continuous research agent tables
create table if not exists public.atlas_news_events (
  id bigint generated always as identity primary key,
  content_hash text not null unique,
  source text not null,
  title text not null,
  url text not null,
  published_at timestamptz,
  ingested_at timestamptz not null default now(),
  asset_id text references public.atlas_assets(asset_id) on delete set null,
  category text not null default 'unclassified',
  sentiment text not null default 'unknown',
  relevance_score numeric(5,2) not null default 0,
  evidence jsonb not null default '{}'::jsonb
);
create index if not exists atlas_news_asset_time_idx on public.atlas_news_events(asset_id,published_at desc);
create index if not exists atlas_news_time_idx on public.atlas_news_events(published_at desc);
alter table public.atlas_news_events enable row level security;

create table if not exists public.atlas_decision_briefs (
  id bigint generated always as identity primary key,
  asset_id text not null references public.atlas_assets(asset_id) on delete cascade,
  as_of timestamptz not null,
  regime text not null,
  verdict text not null,
  market_score numeric(6,2) not null default 0,
  relative_return_24h numeric(10,4),
  btc_return_24h numeric(10,4),
  eth_return_24h numeric(10,4),
  asset_return_24h numeric(10,4),
  volume_24h_usd numeric(24,2),
  spread_bps numeric(12,4),
  reasons jsonb not null default '[]'::jsonb,
  catalysts jsonb not null default '[]'::jsonb,
  missing_evidence jsonb not null default '[]'::jsonb,
  confidence text not null default 'low',
  execution_mode text not null default 'PAPER_ONLY',
  created_at timestamptz not null default now(),
  unique(asset_id,as_of)
);
create index if not exists atlas_decision_asset_time_idx on public.atlas_decision_briefs(asset_id,as_of desc);
alter table public.atlas_decision_briefs enable row level security;

create table if not exists public.atlas_agent_runs (
  id bigint generated always as identity primary key,
  started_at timestamptz not null,
  finished_at timestamptz,
  status text not null check(status in ('running','success','partial','failed')),
  assets_seen integer not null default 0,
  quotes_written integer not null default 0,
  briefs_written integer not null default 0,
  news_written integer not null default 0,
  errors jsonb not null default '[]'::jsonb,
  metadata jsonb not null default '{}'::jsonb
);
create index if not exists atlas_agent_runs_time_idx on public.atlas_agent_runs(started_at desc);
alter table public.atlas_agent_runs enable row level security;
