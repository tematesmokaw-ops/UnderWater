create table if not exists public.atlas_protocol_registry (
  protocol_id text primary key,
  protocol_name text not null,
  defillama_slug text not null unique,
  official_url text,
  watchlist_asset_id text references public.atlas_assets(asset_id) on delete set null,
  chain_scope text,
  token_linkage_status text not null default 'not_established'
    check (token_linkage_status in ('not_established','indirect','direct_mechanism')),
  relationship_note text not null,
  linkage_evidence_url text,
  enabled boolean not null default true,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.atlas_protocol_observations (
  id bigint generated always as identity primary key,
  protocol_id text not null references public.atlas_protocol_registry(protocol_id) on delete cascade,
  metric text not null,
  observed_at timestamptz not null,
  period_start timestamptz,
  period_end timestamptz,
  window_label text,
  value numeric not null,
  unit text not null,
  source text not null default 'DeFiLlama',
  source_url text not null,
  methodology_url text,
  methodology text not null,
  quality_grade text not null default 'medium' check (quality_grade in ('high','medium','low','unrated')),
  stale_after_seconds integer not null default 172800 check (stale_after_seconds > 0),
  evidence_scope text not null default 'protocol_level' check (evidence_scope in ('protocol_level','token_specific')),
  token_asset_id text references public.atlas_assets(asset_id) on delete set null,
  token_linkage_status text not null default 'not_established' check (token_linkage_status in ('not_established','indirect','direct_mechanism')),
  coverage jsonb not null default '{}'::jsonb,
  payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  unique(protocol_id, metric, observed_at),
  check (period_end is null or period_start is null or period_end >= period_start),
  check (
    (evidence_scope = 'protocol_level' and token_asset_id is null and token_linkage_status in ('not_established','indirect'))
    or
    (evidence_scope = 'token_specific' and token_asset_id is not null and token_linkage_status = 'direct_mechanism' and methodology_url is not null)
  )
);

create index if not exists atlas_protocol_registry_asset_idx on public.atlas_protocol_registry(watchlist_asset_id) where enabled;
create index if not exists atlas_protocol_observations_history_idx on public.atlas_protocol_observations(protocol_id, metric, observed_at desc);
create index if not exists atlas_protocol_observations_time_idx on public.atlas_protocol_observations(observed_at desc);

alter table public.atlas_protocol_registry enable row level security;
alter table public.atlas_protocol_observations enable row level security;
grant select on public.atlas_protocol_registry, public.atlas_protocol_observations to anon, authenticated;
grant all on public.atlas_protocol_registry, public.atlas_protocol_observations to service_role;
drop policy if exists atlas_protocol_registry_public_read on public.atlas_protocol_registry;
create policy atlas_protocol_registry_public_read on public.atlas_protocol_registry for select to anon, authenticated using (enabled = true);
drop policy if exists atlas_protocol_observations_public_read on public.atlas_protocol_observations;
create policy atlas_protocol_observations_public_read on public.atlas_protocol_observations for select to anon, authenticated using (true);

insert into public.atlas_protocol_registry
(protocol_id,protocol_name,defillama_slug,official_url,watchlist_asset_id,chain_scope,token_linkage_status,relationship_note,metadata)
values
('chainlink','Chainlink','chainlink','https://chain.link','link','Multi-chain','not_established','Project-wide Chainlink fees and revenue are protocol context only. They are not LINK-holder revenue or proof of value capture. No direct LINK capture mechanism is asserted by this mapping.','{"collector":"DeFiLlama","mapping_version":1}'::jsonb),
('near-protocol','NEAR Protocol','near-protocol','https://near.org','near','NEAR Mainnet and associated products','not_established','Aggregated NEAR ecosystem metrics may include NEAR Intents, Near Perps and other product surfaces. They are not automatically attributable to NEAR token holders.','{"collector":"DeFiLlama","mapping_version":1}'::jsonb),
('render-network-bme','Render Network BME','render-network-bme','https://rendernetwork.com','render','Solana Mainnet RENDER BME','not_established','Project-level service fees and BME activity are protocol context. Only independently verified on-chain RENDER burns or token-specific mechanics may be attributed to RENDER; gross project fees are not token-holder revenue.','{"collector":"DeFiLlama","mapping_version":1,"legacy_ethereum_rndr_excluded":true}'::jsonb),
('venice','Venice','venice','https://venice.ai','vvv','Base Mainnet','not_established','DeFiLlama Venice project metrics are protocol context. On-chain buy-and-burn, off-chain subscriptions, API revenue and DIEM credit economics must remain distinct; no gross-fee-to-VVV attribution is made.','{"collector":"DeFiLlama","mapping_version":1}'::jsonb),
('ondo-finance','Ondo Finance','ondo-finance','https://ondo.finance','ondo','Multi-chain RWA products','not_established','Parent-protocol metrics aggregate multiple RWA products and chains. Gross fees are not ONDO token-holder revenue or evidence of token value capture.','{"collector":"DeFiLlama","mapping_version":1}'::jsonb)
on conflict (protocol_id) do update set
 protocol_name=excluded.protocol_name,defillama_slug=excluded.defillama_slug,official_url=excluded.official_url,
 watchlist_asset_id=excluded.watchlist_asset_id,chain_scope=excluded.chain_scope,
 token_linkage_status=excluded.token_linkage_status,relationship_note=excluded.relationship_note,
 metadata=excluded.metadata,updated_at=now();

update public.atlas_observations
set quality_grade='low',
    methodology=coalesce(methodology,'') || ' LEGACY ATTRIBUTION WARNING: protocol-level DeFiLlama metric previously stored under a watchlist asset ID. Do not treat as token-specific evidence or token-holder value capture; excluded from current token scoring.',
    payload=coalesce(payload,'{}'::jsonb) || '{"legacy_protocol_attribution":"protocol_context_only_not_token_evidence","excluded_from_token_scoring":true}'::jsonb
where source='DefiLlama' and metric like 'protocol_%';

update public.atlas_assets
set name='Artificial Superintelligence Alliance',chain='Ethereum',contract_address='0xaea46a60368a7bd060eec7df8cba43b7ef41ad85',
    official_url='https://superintelligence.io/asi-token-fet/',identity_status='verified',identity_gate=false,identity_verified_at=now(),
    metadata=coalesce(metadata,'{}'::jsonb)||jsonb_build_object('chain_id',1,'canonical_network','Ethereum Mainnet','identity_source_url','https://superintelligence.io/asi-token-fet/','identity_source_type','official_asi_alliance_token_page','alternate_official_contracts',jsonb_build_object('BNB Smart Chain','0x031b41e504677879370e9dbcf937283a8691fa7f','Fetch.ai native','fetch1qxxlalvsdjd07p07y3rc5fu6ll8k4tmetpha8n','Osmosis','ibc/5D1F516200EE8C6B2354102143B78A2DEDA25EDE771AC0F8DC3C1837C8FD4447')),updated_at=now()
where asset_id='fet';

update public.atlas_assets
set name='The Graph',chain='Arbitrum One',contract_address='0x9623063377AD1B27544C965cCd7342f7EA7e88C7',
    official_url='https://thegraph.com/docs/en/resources/getting-grt/',identity_status='verified',identity_gate=false,identity_verified_at=now(),
    metadata=coalesce(metadata,'{}'::jsonb)||jsonb_build_object('chain_id',42161,'canonical_network','Arbitrum One','identity_source_url','https://thegraph.com/docs/en/resources/getting-grt/','identity_source_type','official_the_graph_documentation','alternate_official_contracts',jsonb_build_object('Ethereum Mainnet','0xc944E90C64B2c07662A292be6244BDf05Cda44a7')),updated_at=now()
where asset_id='grt';

update public.atlas_assets
set name='Degen',chain='Base',contract_address='0x4ed4E862860beD51a9570b96d89aF5E1B0Efefed',
    official_url='https://www.degen.tips/',identity_status='verified',identity_gate=false,identity_verified_at=now(),
    metadata=coalesce(metadata,'{}'::jsonb)||'{"chain_id":8453,"canonical_network":"Base Mainnet","identity_source_url":"https://www.degen.tips/","identity_source_type":"official_degen_token_site"}'::jsonb,updated_at=now()
where asset_id='degen';

update public.atlas_assets
set name='Virtuals Protocol',chain='Base',contract_address='0x0b3e328455c4059eeb9e3f84b5543f74e24e7e1b',
    official_url='https://www.virtuals.io/',identity_status='verified',identity_gate=false,identity_verified_at=now(),
    metadata=coalesce(metadata,'{}'::jsonb)||jsonb_build_object('chain_id',8453,'canonical_network','Base Mainnet','identity_source_url','https://whitepaper.virtuals.io/about-virtuals-1/usdvirtual-tokenomics','identity_source_type','official_virtuals_whitepaper','alternate_official_contracts',jsonb_build_object('Ethereum Mainnet','0x44ff8620b8cA30902395A7bD3F2407e1A091BF73','Solana','3iQL8BFS2vE7mww4ehAqQHAsbmRNCrPxizWAT2Zfyr9y')),updated_at=now()
where asset_id='virtual';

update public.atlas_assets set chain='Filecoin',contract_address=null,official_url='https://filecoin.io',identity_status='verified',identity_gate=false,identity_verified_at=now(),
 metadata=coalesce(metadata,'{}'::jsonb)||'{"native_asset":true,"canonical_network":"Filecoin Mainnet","identity_source_url":"https://github.com/filecoin-project/filecoin-docs/blob/main/networks-and-tools/assets/the-fil-token.md","identity_source_type":"official_filecoin_documentation"}'::jsonb,updated_at=now()
where asset_id='fil';

update public.atlas_assets set chain='Internet Computer',contract_address=null,official_url='https://internetcomputer.org',identity_status='verified',identity_gate=false,identity_verified_at=now(),
 metadata=coalesce(metadata,'{}'::jsonb)||'{"native_asset":true,"canonical_network":"Internet Computer Mainnet","identity_source_url":"https://docs.internetcomputer.org/concepts/ledgers/","identity_source_type":"official_icp_developer_documentation"}'::jsonb,updated_at=now()
where asset_id='icp';

update public.atlas_assets set chain='Zcash',contract_address=null,official_url='https://z.cash',identity_status='verified',identity_gate=false,identity_verified_at=now(),
 metadata=coalesce(metadata,'{}'::jsonb)||'{"native_asset":true,"canonical_network":"Zcash Mainnet","identity_source_url":"https://z.cash/network/","identity_source_type":"official_zcash_network_information"}'::jsonb,updated_at=now()
where asset_id='zec';

update public.atlas_assets set metadata=coalesce(metadata,'{}'::jsonb)||jsonb_build_object('native_asset',true,'canonical_network',chain,'identity_source_url',official_url,'identity_source_type','official_project_network_reference'),updated_at=now()
where asset_id in ('btc','cro','dot','eth','hbar','inj','near','sol','tao') and identity_status='verified' and contract_address is null;

update public.atlas_assets set metadata=coalesce(metadata,'{}'::jsonb)||'{"identity_review_note":"No first-party issuer contract or mint address has been confirmed for the watchlist canonical deployment. Do not attribute market, holder or protocol data by ticker alone."}'::jsonb,updated_at=now()
where asset_id in ('brett','pengu','toshi') and identity_status='unverified';
