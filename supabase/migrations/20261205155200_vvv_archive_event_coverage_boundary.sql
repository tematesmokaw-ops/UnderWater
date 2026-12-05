update public.atlas_token_economic_mechanisms
set metadata=metadata || jsonb_build_object(
 'event_history_start_block',53000000,
 'event_history_coverage_note','Base public RPC archive is pruned before block 53,000,000. Event-level mint/burn history is backfilled from that boundary forward; the separate balanceOf(zero address) snapshot provides the all-time burn-sink balance.'
)
where mechanism_id='vvv-platform-buy-burn';