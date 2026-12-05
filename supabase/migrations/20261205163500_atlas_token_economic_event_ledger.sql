create table if not exists public.atlas_token_economic_events (
  id bigint generated always as identity primary key,
  asset_id text not null references public.atlas_assets(asset_id) on delete cascade,
  mechanism_id text not null references public.atlas_token_economic_mechanisms(mechanism_id) on delete cascade,
  chain text not null,
  event_type text not null check (event_type in ('burn','mint','transfer','fee_distribution','staking_change')),
  tx_hash text not null,
  event_index integer not null default 0,
  block_height bigint,
  observed_at timestamptz not null,
  amount numeric not null check (amount >= 0),
  unit text not null,
  source text not null,
  source_url text not null,
  evidence_grade text not null default 'high' check (evidence_grade in ('high','medium','low')),
  methodology text not null,
  coverage jsonb not null default '{}'::jsonb,
  payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  unique(chain, tx_hash, event_index)
);
create index if not exists atlas_token_economic_events_asset_time_idx
  on public.atlas_token_economic_events(asset_id, observed_at desc);
create index if not exists atlas_token_economic_events_mechanism_time_idx
  on public.atlas_token_economic_events(mechanism_id, observed_at desc);
alter table public.atlas_token_economic_events enable row level security;
revoke all on public.atlas_token_economic_events from anon, authenticated;
grant select on public.atlas_token_economic_events to anon, authenticated;
grant all on public.atlas_token_economic_events to service_role;
drop policy if exists atlas_token_economic_events_public_read on public.atlas_token_economic_events;
create policy atlas_token_economic_events_public_read
  on public.atlas_token_economic_events for select to anon, authenticated using (true);

create table if not exists public.atlas_token_economic_sync_state (
  collector_key text primary key,
  asset_id text not null references public.atlas_assets(asset_id) on delete cascade,
  cursor_value text,
  last_block bigint,
  updated_at timestamptz not null default now(),
  metadata jsonb not null default '{}'::jsonb
);
alter table public.atlas_token_economic_sync_state enable row level security;
revoke all on public.atlas_token_economic_sync_state from anon, authenticated;
grant all on public.atlas_token_economic_sync_state to service_role;

update public.atlas_token_economic_observations
set metric='render_burn_multisig_ata_balance',
    methodology='Exact SPL token balance held by the Foundation-linked multi-sig associated token account. This is custody inventory / balance at the multi-sig ATA, not a verified amount permanently burned and not a reconstruction of all Render burn pipelines.',
    coverage=coverage || jsonb_build_object('account_role','foundation_multisig_ata_for_burn','burn_total_interpretation','not_a_burn_total')
where asset_id='render' and metric='render_burn_account_balance';

update public.atlas_token_economic_mechanisms
set metadata=metadata || jsonb_build_object('burn_account_semantics','Foundation support distinguishes the Render burn address from the multi-sig ATA for burn; the ATA balance is not itself a cumulative burn total.')
where mechanism_id='render-bme-buy-burn';
