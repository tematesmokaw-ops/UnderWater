
alter table public.atlas_token_economic_mechanisms
 add column if not exists holder_cashflow_evidence_url text;
do $$
begin
 if not exists (select 1 from pg_constraint where conname='atlas_token_mechanism_cashflow_evidence_required') then
  alter table public.atlas_token_economic_mechanisms
   add constraint atlas_token_mechanism_cashflow_evidence_required
   check (holder_cashflow = false or (holder_cashflow_evidence_url is not null and directness='direct_token_mechanism'));
 end if;
end $$;

create or replace function public.atlas_guard_token_mechanism_identity()
returns trigger language plpgsql set search_path = public, pg_temp as $$
declare v_status text; v_gate boolean;
begin
 select identity_status, identity_gate into v_status, v_gate from public.atlas_assets where asset_id = new.asset_id;
 if not found then raise exception 'Token mechanism asset does not exist: %', new.asset_id; end if;
 if new.directness = 'direct_token_mechanism' and (v_status <> 'verified' or v_gate is true) then
  raise exception 'Direct token mechanism requires verified, ungated asset identity: %', new.asset_id;
 end if;
 if new.holder_cashflow and (new.holder_cashflow_evidence_url is null or new.directness <> 'direct_token_mechanism') then
  raise exception 'Holder cashflow claims require direct token linkage and an evidence URL';
 end if;
 return new;
end $$;
drop trigger if exists atlas_token_mechanism_identity_guard on public.atlas_token_economic_mechanisms;
create trigger atlas_token_mechanism_identity_guard before insert or update on public.atlas_token_economic_mechanisms
for each row execute function public.atlas_guard_token_mechanism_identity();

create or replace function public.atlas_guard_token_economic_observation_identity()
returns trigger language plpgsql set search_path = public, pg_temp as $$
declare v_asset text; v_directness text; v_status text; v_gate boolean;
begin
 select asset_id, directness into v_asset, v_directness from public.atlas_token_economic_mechanisms where mechanism_id = new.mechanism_id;
 if not found then raise exception 'Token economic mechanism not found: %', new.mechanism_id; end if;
 if new.asset_id <> v_asset then raise exception 'Observation asset_id must match its mechanism asset_id'; end if;
 select identity_status, identity_gate into v_status, v_gate from public.atlas_assets where asset_id = new.asset_id;
 if v_status <> 'verified' or v_gate is true then raise exception 'Token economic observations require verified, ungated asset identity: %', new.asset_id; end if;
 if v_directness <> 'direct_token_mechanism' then raise exception 'Token economic observations require direct token mechanism linkage: %', new.mechanism_id; end if;
 return new;
end $$;
drop trigger if exists atlas_token_economic_observation_identity_guard on public.atlas_token_economic_observations;
create trigger atlas_token_economic_observation_identity_guard before insert or update on public.atlas_token_economic_observations
for each row execute function public.atlas_guard_token_economic_observation_identity();

create or replace function public.atlas_downgrade_token_mechanisms_on_identity_change()
returns trigger language plpgsql set search_path = public, pg_temp as $$
begin
 if (new.identity_status <> 'verified' or new.identity_gate is true)
    and (old.identity_status is distinct from new.identity_status or old.identity_gate is distinct from new.identity_gate) then
  update public.atlas_token_economic_mechanisms
  set directness='protocol_context_only', mechanism_status='unknown', enabled=false, updated_at=now()
  where asset_id=new.asset_id and directness='direct_token_mechanism';
 end if;
 return new;
end $$;
drop trigger if exists atlas_asset_identity_downgrade_token_mechanisms on public.atlas_assets;
create trigger atlas_asset_identity_downgrade_token_mechanisms after update of identity_status, identity_gate on public.atlas_assets
for each row execute function public.atlas_downgrade_token_mechanisms_on_identity_change();
