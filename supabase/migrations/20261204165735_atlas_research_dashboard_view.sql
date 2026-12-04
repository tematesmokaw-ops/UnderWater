create or replace view public.atlas_research_dashboard with (security_invoker=true) as
select a.asset_id,a.name,a.symbol,a.category,a.thesis,a.research_tier,a.identity_status,a.identity_gate,
a.chain,a.contract_address,a.official_url,coalesce(o.metrics,'[]'::jsonb) latest_metrics,
coalesce(al.alerts,'[]'::jsonb) open_alerts
from public.atlas_assets a
left join lateral (
 select jsonb_agg(x.obj order by x.observed_at desc) metrics from (
  select jsonb_build_object('metric',q.metric,'source',q.source,'value',q.value,'unit',q.unit,
   'observed_at',q.observed_at,'retrieved_at',q.retrieved_at,'quality_grade',q.quality_grade,
   'source_url',q.source_url,'methodology',q.methodology,'coverage',q.coverage) obj,q.observed_at
  from public.atlas_observations q where q.asset_id=a.asset_id order by q.observed_at desc limit 25
 ) x
) o on true
left join lateral (
 select jsonb_agg(jsonb_build_object('id',z.id,'rule_id',z.rule_id,'severity',z.severity,'title',z.title,
  'message',z.message,'triggered_at',z.triggered_at,'status',z.status) order by z.triggered_at desc) alerts
 from (select id,rule_id,severity,title,message,triggered_at,status from public.atlas_alerts
  where asset_id=a.asset_id and status='open' order by triggered_at desc limit 10) z
) al on true;
revoke all on public.atlas_research_dashboard from anon,authenticated;
grant select on public.atlas_research_dashboard to service_role;
