create or replace function public.atlas_guard_token_economic_event_identity()
returns trigger language plpgsql set search_path=public as $$
declare
  mechanism_asset text;
  mechanism_directness text;
  mechanism_holder_cashflow boolean;
  mechanism_holder_cashflow_url text;
  asset_identity_status text;
  asset_identity_gate boolean;
begin
  select asset_id,directness,holder_cashflow,holder_cashflow_evidence_url
    into mechanism_asset,mechanism_directness,mechanism_holder_cashflow,mechanism_holder_cashflow_url
    from public.atlas_token_economic_mechanisms where mechanism_id=new.mechanism_id;
  if mechanism_asset is null or mechanism_asset <> new.asset_id then
    raise exception 'Token economic event asset does not match its mechanism';
  end if;
  if mechanism_directness <> 'direct_token_mechanism' then
    raise exception 'Context-only mechanisms cannot receive token economic events';
  end if;
  select identity_status,identity_gate into asset_identity_status,asset_identity_gate
    from public.atlas_assets where asset_id=new.asset_id;
  if asset_identity_status <> 'verified' or asset_identity_gate is distinct from false then
    raise exception 'Token economic events require verified, ungated asset identity';
  end if;
  if new.event_type='fee_distribution' and
     (mechanism_holder_cashflow is distinct from true or mechanism_holder_cashflow_url is null) then
    raise exception 'Holder distribution events require direct holder-cashflow evidence and source URL';
  end if;
  return new;
end;
$$;
drop trigger if exists atlas_token_economic_event_identity_guard on public.atlas_token_economic_events;
create trigger atlas_token_economic_event_identity_guard
before insert or update on public.atlas_token_economic_events
for each row execute function public.atlas_guard_token_economic_event_identity();
