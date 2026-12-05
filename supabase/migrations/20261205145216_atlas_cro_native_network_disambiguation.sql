update public.atlas_assets
set chain='Cronos POS Chain',
    contract_address=null,
    official_url='https://cronos.com/about-cro/',
    identity_status='verified',
    identity_gate=false,
    identity_verified_at=now(),
    metadata=coalesce(metadata,'{}'::jsonb)||'{"native_asset":true,"canonical_network":"Cronos POS Chain","identity_source_url":"https://help.crypto.com/en/articles/5019195-send-and-receive-cro-the-difference-between-native-cro-and-erc20-cro","identity_source_type":"official_native_cro_vs_erc20_cro_explanation","identity_note":"This canonical record is native CRO on Cronos POS Chain. ERC-20 CRO on Ethereum and other bridged representations are distinct deployments and are not represented by this null contract address."}'::jsonb,
    updated_at=now()
where asset_id='cro';
