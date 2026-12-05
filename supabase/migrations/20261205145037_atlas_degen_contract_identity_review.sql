update public.atlas_assets
set contract_address=null,
    identity_status='unverified',
    identity_gate=false,
    identity_verified_at=null,
    metadata=(coalesce(metadata,'{}'::jsonb)-'chain_id'-'canonical_network'-'identity_source_url'-'identity_source_type')
      || '{"identity_review_note":"The official Degen project site identifies DEGEN as the social coin of Base but does not publish a canonical contract address. Do not promote an address from explorer or secondary listings to official identity; symbol-only quote attribution remains disabled."}'::jsonb,
    updated_at=now()
where asset_id='degen';
