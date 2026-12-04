-- Compatibility for the existing weekly collector, plus DB-only retention/heartbeat.
create unique index if not exists atlas_observations_legacy_source_metric_time_uidx
on public.atlas_observations(source,metric,observed_at);
create extension if not exists pg_cron with schema pg_catalog;
do $body$
begin
 if not exists(select 1 from cron.job where jobname='atlas-retention-90d') then
  perform cron.schedule('atlas-retention-90d','15 4 * * *',
   $job$delete from public.atlas_observations where observed_at < now() - interval '90 days'$job$);
 end if;
 if not exists(select 1 from cron.job where jobname='atlas-db-heartbeat') then
  perform cron.schedule('atlas-db-heartbeat','0 4 * * *',
   $job$insert into public.atlas_observations(source,metric,observed_at,value,unit,payload)
   values ('ATLAS','db_heartbeat',date_trunc('day',now()),1,'ok','{"purpose":"database keepalive; no external API calls"}'::jsonb)
   on conflict (source,metric,observed_at) do nothing$job$);
 end if;
end
$body$;
