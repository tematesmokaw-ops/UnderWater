-- ATLAS market intelligence store: 90-day rolling retention
create table if not exists public.atlas_observations (
  id bigint generated always as identity primary key,
  source text not null,
  metric text not null,
  observed_at timestamptz not null,
  value double precision not null,
  unit text not null default '',
  payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  constraint atlas_observations_source_metric_time_key unique(source,metric,observed_at)
);
create index if not exists atlas_observations_time_idx on public.atlas_observations(observed_at desc);
create index if not exists atlas_observations_metric_time_idx on public.atlas_observations(metric,observed_at desc);
alter table public.atlas_observations enable row level security;
revoke all on public.atlas_observations from anon, authenticated;
grant select,insert,update,delete on public.atlas_observations to service_role;
grant usage,select on sequence public.atlas_observations_id_seq to service_role;

-- Supabase scheduled cleanup. Requires pg_cron enabled in the project.
create extension if not exists pg_cron with schema pg_catalog;
grant usage on schema cron to postgres;
grant all privileges on all tables in schema cron to postgres;
select cron.schedule(
  'atlas-retention-90d',
  '15 4 * * *',
  $$delete from public.atlas_observations where observed_at < now() - interval '90 days'$$
);

-- Small daily database-only heartbeat to reduce the chance of a Free project
-- being considered inactive. It does not call any upstream API.
select cron.schedule(
  'atlas-db-heartbeat',
  '0 4 * * *',
  $$insert into public.atlas_observations(source,metric,observed_at,value,unit,payload)
    values ('ATLAS','db_heartbeat',date_trunc('day',now()),1,'ok','{"purpose":"database keepalive; no external API calls"}'::jsonb)
    on conflict (source,metric,observed_at) do nothing$$
);
