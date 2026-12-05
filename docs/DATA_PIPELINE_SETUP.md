# ATLAS deployment and data connectors

## Deployment

- Vercel project: `atlas-meta-scout`, deployed through GitHub Actions + Vercel CLI because this Vercel Hobby project is not directly linked to the organization-owned GitHub repository.
- The deployment workflow stages a production-target build, runs smoke tests against the staged URL, and only then promotes the tested deployment to the production alias.
- Required GitHub Actions secret: `VERCEL_TOKEN`. Never commit or paste the token.
- Vercel production environment contains the Supabase URL, the server-only service-role secret (`SB_SECRET`), and `CRON_SECRET`. Do not expose these values to browser code or chat. The server accepts `SUPABASE_SERVICE_ROLE_KEY` or the existing `SB_SECRET` alias.
- The Vercel Cron route `/api/cron` is scheduled daily at 06:15 UTC. It is separate from the five-minute Supabase research loop.

## Always-on research loop

The Supabase Edge Function `atlas-agent-loop` is invoked by pg_cron every five minutes. The pg_net request timeout is 30 seconds. The loop is read-only and writes observations, briefs, news leads and run telemetry to Supabase.

Each successful five-minute pass currently:
- assesses 27 registered assets using fresh public quotes;
- persists spot price and spread observations hourly, and spot 24h return/volume once per day per asset to control storage growth;
- persists deterministic decision briefs hourly while continuing to evaluate them every five minutes;
- ingests CoinDesk and Decrypt RSS headlines using keyword matching. Headlines are leads only and are never treated as proof of causation.

The news feeds are fetched concurrently to reduce timeout risk. Partial source failures are logged in `atlas_agent_runs`; a successful market-data write does not imply every news provider succeeded.

## Fundamentals and derivatives collectors

These are separate twelve-hour collectors inside the five-minute loop. A versioned freshness gate prevents repeated upstream requests between collection windows.

### DeFiLlama project economics

Curated project mappings currently cover:
- LINK → Chainlink
- NEAR → NEAR Protocol
- RENDER → Render Network BME (current Solana RENDER model, not legacy Ethereum RNDR)
- VVV → Venice

Metrics: protocol TVL; fees, revenue and holder revenue over 24h, 7d and 30d. Data is project-level, not proof that all reported economics accrue to the token. Venice on-chain buy-and-burn metrics exclude off-chain subscription/API/DIEM revenue. NEAR's aggregate metrics include multiple product surfaces. Render's mapping follows the current BME model.

A reconciliation check downgrades inconsistent 24h revenue/holder-revenue observations when reported revenue exceeds fees or holder revenue exceeds revenue. The Decision Terminal must prefer usable-quality observations when metrics share a timestamp.

### Binance USDⓈ-M public derivatives data

The collector validates symbols against Binance `exchangeInfo` and only uses active USDT perpetual pairs. It records:
- last funding rate and an 8h-normalized rate;
- the contract funding interval (Binance default 8h unless `fundingInfo` reports an override);
- 1h aggregate open interest in contracts and USD;
- rolling 24h perpetual quote volume;
- mark price and next funding time.

This is one exchange, not consolidated market-wide derivatives coverage. Pair-symbol matching is not canonical token-contract verification. In the first successful pass, 14 of 15 Tier 1–2 symbols were available; CRO had no matching USDT perpetual and is reported unavailable rather than guessed. The 8h normalization is a linear prorating approximation and must be read with the source interval.

## Quick Lookup and wallet research

Quick Lookup accepts a token contract/mint or wallet address. It uses public explorer/RPC endpoints where available, including Blockscout for supported EVM networks and public Solana RPC for Solana. Public endpoints can rate-limit and do not guarantee complete transaction history.

Security screening and source verification are informational checks, not a substitute for an independent audit. A wallet lookup is on-demand analysis, not a persistent watchlist or a complete network-wide holder census. No private key, seed phrase, wallet signature or authenticated exchange account is required or accepted.

## Identity governance

The following canonical asset identities have been checked against project documentation:
- LINK — Ethereum Mainnet ERC-20
- NEAR — native NEAR asset
- TAO — native Bittensor asset
- RENDER — current Solana SPL mint
- VVV — Base ERC-20
- ONDO — Ethereum Mainnet ERC-20

SAHARA is hard-stopped because available contract references conflict and the official contract has not been independently confirmed. AGT, AUT and KERNEL also remain hard-stopped pending identity resolution. VIRTUAL remains unverified until its canonical project source is confirmed in the registry.

## Decision logic and limitations

The Decision Terminal API exposes metric-level values, freshness, source, quality, 24h/7d historical comparisons and rule-based research flags. DeFiLlama rolling 30d totals are shown where available, but a full 30d snapshot-to-snapshot delta is not yet exposed. It can identify:
- 7d protocol-fee/revenue acceleration while price is flat or negative;
- 7d TVL contraction;
- subdued normalized funding combined with spot-volume growth exceeding perpetual-volume growth;
- low funding plus open-interest contraction;
- open interest rising while spot price falls.

These are research flags, not trade recommendations. Historical 7d comparisons require sufficient retained snapshots; until then the UI reports that the comparison is building. Headline matches are not causal attribution. Exchange flows, large-holder labels, wallet retention, unlock schedules and emissions are not yet comprehensively ingested across all assets; missing values must remain visibly missing.

## Safety boundary

ATLAS is a read-only research and paper-analysis system. Live execution, wallet signing, order submission, deposits and withdrawals remain disabled. No private keys are stored or exposed. A future execution system would require a separately reviewed signer boundary, allowlists, transaction-by-transaction approval, notional limits, a kill switch and immutable audit logs.

## Retention and spend controls

- Primary observation table: `public.atlas_observations`.
- Supabase retention policy: 90 days.
- Public API quotas and project egress limits still apply. The freshness gates reduce unnecessary calls but do not guarantee provider availability.
- Preserve source, timestamp, unit, methodology, quality and coverage metadata. Never impute missing data or interpret social attention, listing prices or a single exchange's flows as confirmed demand.
