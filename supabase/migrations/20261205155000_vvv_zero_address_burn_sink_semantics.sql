
update public.atlas_token_economic_mechanisms
set metadata=metadata || jsonb_build_object(
  'vvv_burn_semantics','Venice documents VVV transfers to the zero address as burns. The verified token contract totalSupply counter is not decremented by these transfers; balanceOf(0x000...000) is the cumulative burn-sink balance and must be kept separate from issued supply.'
)
where mechanism_id='vvv-platform-buy-burn';

update public.atlas_token_economic_observations
set methodology='Exact ERC-20 totalSupply() read from the verified VVV contract. This is issued supply, not circulating supply. Transfers to the zero address are retained in totalSupply, so the zero-address balance must be tracked separately as the burn-sink balance.'
where asset_id='vvv' and metric='vvv_total_supply_onchain';
