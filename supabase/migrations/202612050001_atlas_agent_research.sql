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

-- Keep the agent endpoint non-public: only service_role can validate the Vault secret.
create or replace function public.atlas_validate_agent_secret(candidate text)
returns boolean language sql security definer set search_path = pg_catalog
as $$
  select coalesce(candidate is not null and candidate = (
    select decrypted_secret from vault.decrypted_secrets
    where name = 'atlas_agent_secret' limit 1
  ), false);
$$;
revoke all on function public.atlas_validate_agent_secret(text) from public, anon, authenticated;
grant execute on function public.atlas_validate_agent_secret(text) to service_role;

grant select on public.atlas_decision_briefs, public.atlas_news_events, public.atlas_agent_runs, public.atlas_alerts to anon;
drop policy if exists "public_read_atlas_decision_briefs" on public.atlas_decision_briefs;
create policy "public_read_atlas_decision_briefs" on public.atlas_decision_briefs for select to anon using (true);
drop policy if exists "public_read_atlas_news_events" on public.atlas_news_events;
create policy "public_read_atlas_news_events" on public.atlas_news_events for select to anon using (true);
drop policy if exists "public_read_atlas_agent_runs" on public.atlas_agent_runs;
create policy "public_read_atlas_agent_runs" on public.atlas_agent_runs for select to anon using (true);
drop policy if exists "public_read_atlas_alerts" on public.atlas_alerts;
create policy "public_read_atlas_alerts" on public.atlas_alerts for select to anon using (true);

create extension if not exists pg_net with schema extensions;
select cron.schedule(
  'atlas-agent-loop-5m',
  '*/5 * * * *',
  $job$
    select net.http_post(
      url := 'https://vkxubwabajzclshugdfn.supabase.co/functions/v1/atlas-agent-loop',
      headers := jsonb_build_object(
        'Content-Type','application/json',
        'x-atlas-secret',(select decrypted_secret from vault.decrypted_secrets where name='atlas_agent_secret' limit 1)
      ),
      body := jsonb_build_object('trigger','supabase-cron','requested_at',now()),
      timeout_milliseconds := 10000
    );
  $job$
);

select cron.schedule(
  'atlas-research-retention-90d',
  '45 4 * * *',
  $job$
    with old_news as (
      delete from public.atlas_news_events where coalesce(published_at,ingested_at) < now() - interval '90 days' returning 1
    ), old_briefs as (
      delete from public.atlas_decision_briefs where as_of < now() - interval '90 days' returning 1
    ), old_runs as (
      delete from public.atlas_agent_runs where started_at < now() - interval '30 days' returning 1
    )
    select (select count(*) from old_news) as news_deleted,
           (select count(*) from old_briefs) as briefs_deleted,
           (select count(*) from old_runs) as runs_deleted;
  $job$
);
