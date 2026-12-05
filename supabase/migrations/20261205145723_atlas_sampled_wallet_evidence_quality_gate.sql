update public.atlas_observations
set quality_grade='low',
    methodology=coalesce(methodology,'') || ' QUALITY BOUNDARY: this is an explorer-reported token-holder address count, not unique people, active users, retained users or a cohort-retention measure.',
    payload=coalesce(payload,'{}'::jsonb) || '{"wallet_evidence_scope":"address_count_not_user_retention","excluded_from_adoption_scoring":true}'::jsonb
where source='Blockscout' and metric='holder_count';
