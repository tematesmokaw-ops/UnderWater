-- Portfolio reference assets shown in the user's portfolio screenshots.
-- These are reference holdings/benchmarks, not current balance assertions.
insert into public.atlas_assets
(asset_id,name,symbol,category,thesis,research_tier,identity_status,identity_gate,chain,official_url,identity_verified_at,enabled,metadata)
values
('btc','Bitcoin','BTC','portfolio_benchmark','BTC capital-rotation benchmark; not an allocation recommendation.','tier_1','verified',false,'Bitcoin','https://bitcoin.org',now(),true,'{"role":"portfolio_benchmark"}'::jsonb),
('eth','Ethereum','ETH','portfolio_benchmark','Portfolio and market benchmark.','tier_1','verified',false,'Ethereum','https://ethereum.org',now(),true,'{"role":"portfolio_benchmark"}'::jsonb),
('sol','Solana','SOL','portfolio_benchmark','Counterfactual comparator for the reported SOL sale.','tier_1','verified',false,'Solana','https://solana.com',now(),true,'{"role":"rotation_comparator"}'::jsonb),
('cro','Cronos','CRO','portfolio_holding','High-euro-loss position visible in the portfolio snapshot.','tier_2','verified',false,'Cronos','https://cronos.org',now(),true,'{"priority":"high_euro_loss"}'::jsonb),
('hbar','Hedera','HBAR','portfolio_holding','High-euro-loss position visible in the portfolio snapshot.','tier_2','verified',false,'Hedera','https://hedera.com',now(),true,'{"priority":"high_euro_loss"}'::jsonb),
('dot','Polkadot','DOT','portfolio_holding','Visible loss position; review supply and ecosystem activity.','tier_2','verified',false,'Polkadot','https://polkadot.com',now(),true,'{}'::jsonb),
('inj','Injective','INJ','portfolio_holding','Visible loss position; review protocol activity and token supply.','tier_2','verified',false,'Injective','https://injective.com',now(),true,'{}'::jsonb)
on conflict (asset_id) do update set
 name=excluded.name,symbol=excluded.symbol,category=excluded.category,thesis=excluded.thesis,
 research_tier=excluded.research_tier,identity_status=excluded.identity_status,identity_gate=excluded.identity_gate,
 chain=excluded.chain,official_url=excluded.official_url,identity_verified_at=excluded.identity_verified_at,
 enabled=true,metadata=excluded.metadata,updated_at=now();
