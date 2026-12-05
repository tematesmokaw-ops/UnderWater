alter table public.atlas_protocol_observations
  add column if not exists token_linkage_evidence_url text;

alter table public.atlas_protocol_observations
  drop constraint if exists atlas_protocol_observations_check1;

alter table public.atlas_protocol_observations
  add constraint atlas_protocol_observations_attribution_gate
  check (
    (evidence_scope='protocol_level' and token_asset_id is null and token_linkage_status in ('not_established','indirect'))
    or
    (evidence_scope='token_specific' and token_asset_id is not null and token_linkage_status='direct_mechanism'
      and methodology_url is not null and token_linkage_evidence_url is not null)
  );

alter table public.atlas_protocol_registry
  drop constraint if exists atlas_protocol_registry_direct_linkage_evidence;

alter table public.atlas_protocol_registry
  add constraint atlas_protocol_registry_direct_linkage_evidence
  check (token_linkage_status <> 'direct_mechanism' or linkage_evidence_url is not null);
