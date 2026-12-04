-- ATLAS research schema. Applied to Supabase project vkxubwabajzclshugdfn.
create table public.atlas_assets (
  asset_id text primary key, name text not null, symbol text not null unique,
  category text not null, thesis text not null,
  research_tier text not null check (research_tier in ('tier_1','tier_2','tier_3')),
  identity_status text not null default 'unverified' check (identity_status in ('unverified','verified','blocked')),
  identity_gate boolean not null default false, chain text, contract_address text, official_url text,
  identity_verified_at timestamptz, enabled boolean not null default true,
  metadata jsonb not null default '{}'::jsonb, created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table public.atlas_observations (
  id bigint generated always as identity primary key,
  asset_id text references public.atlas_assets(asset_id),
  source text not null, metric text not null, observed_at timestamptz not null,
  retrieved_at timestamptz not null default now(), value double precision not null,
  unit text not null default '', source_url text, methodology text,
  coverage jsonb not null default '{}'::jsonb,
  quality_grade text not null default 'ungraded' check (quality_grade in ('ungraded','high','medium','low','rejected')),
  stale_after_seconds integer check (stale_after_seconds is null or stale_after_seconds > 0),
  is_derived boolean not null default false, derivation_version text,
  payload jsonb not null default '{}'::jsonb, created_at timestamptz not null default now(),
  constraint atlas_observations_unique unique nulls not distinct (asset_id,source,metric,observed_at)
);
create index atlas_observations_time_idx on public.atlas_observations(observed_at desc);
create index atlas_observations_asset_metric_time_idx on public.atlas_observations(asset_id,metric,observed_at desc);
create index atlas_observations_source_time_idx on public.atlas_observations(source,observed_at desc);
create table public.atlas_alerts (
  id bigint generated always as identity primary key, dedupe_key text not null unique,
  rule_id text not null, rule_version text not null, asset_id text references public.atlas_assets(asset_id),
  severity text not null check (severity in ('info','watch','warning','critical')),
  title text not null, message text not null, observed_value jsonb not null default '{}'::jsonb,
  sources jsonb not null default '[]'::jsonb, quality_notes jsonb not null default '[]'::jsonb,
  triggered_at timestamptz not null default now(), acknowledged_at timestamptz,
  status text not null default 'open' check (status in ('open','acknowledged','resolved','suppressed'))
);
create index atlas_alerts_status_time_idx on public.atlas_alerts(status,triggered_at desc);
create index atlas_alerts_asset_time_idx on public.atlas_alerts(asset_id,triggered_at desc);
create table public.atlas_provider_runs (
  id bigint generated always as identity primary key, provider text not null, job_name text not null,
  started_at timestamptz not null default now(), finished_at timestamptz,
  status text not null check (status in ('running','success','partial','failed','rate_limited','skipped')),
  requests_made integer not null default 0 check (requests_made >= 0),
  rows_written integer not null default 0 check (rows_written >= 0),
  http_429_count integer not null default 0 check (http_429_count >= 0),
  retry_count integer not null default 0 check (retry_count >= 0),
  error_summary text, metadata jsonb not null default '{}'::jsonb
);
create index atlas_provider_runs_provider_time_idx on public.atlas_provider_runs(provider,started_at desc);
alter table public.atlas_assets enable row level security;
alter table public.atlas_observations enable row level security;
alter table public.atlas_alerts enable row level security;
alter table public.atlas_provider_runs enable row level security;
revoke all on public.atlas_assets,public.atlas_observations,public.atlas_alerts,public.atlas_provider_runs from anon,authenticated;
grant select,insert,update,delete on public.atlas_assets,public.atlas_observations,public.atlas_alerts,public.atlas_provider_runs to service_role;
grant usage,select on all sequences in schema public to service_role;
