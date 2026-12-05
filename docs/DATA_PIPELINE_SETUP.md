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

## Scheduled protocol evidence and derivatives

### DeFiLlama protocol evidence (scheduled every 12 hours)

The five curated project mappings are stored in `atlas_protocol_registry`:
- Chainlink → LINK (research-context association only)
- NEAR Protocol → NEAR (aggregated ecosystem context)
- Render Network BME → RENDER (current Solana BME; legacy Ethereum RNDR excluded)
- Venice → VVV (on-chain buy-and-burn remains distinct from subscriptions, API revenue and DIEM)
- Ondo Finance → ONDO (parent protocol aggregates multiple RWA products and chains)

The collector runs inside the five-minute Supabase agent loop, with a 12-hour freshness gate. The additive live Supabase migrations are recorded as `atlas_protocol_evidence_and_identity_quality`, `atlas_protocol_direct_linkage_evidence_gate`, `atlas_protocol_evidence_readonly_access`, `atlas_degen_contract_identity_review` and `atlas_cro_native_network_disambiguation` and `atlas_sampled_wallet_evidence_quality_gate`. The new tables are publicly readable through RLS but write permissions are restricted to `service_role`. Each pass stores timestamped rolling 24h, 7d and 30d fees, revenue and holders-revenue snapshots plus latest TVL in `atlas_protocol_observations`. These are historical snapshots, not a reconstruction of every intraday transaction. Each row retains source URL, methodology URL when supplied, window, period boundaries, quality, freshness, coverage and collector version.

**Attribution boundary:** every current row has `evidence_scope=protocol_level`, `token_asset_id=NULL` and `token_linkage_status=not_established`. A `watchlist_asset_id` on the registry is only a navigation/research-context association. It does not assert that project fees accrue to the associated token. The database constraint rejects a token-specific observation unless it names a token, declares a direct mechanism and includes both a token-linkage evidence URL and a methodology URL. Gross fees, protocol revenue and holders revenue remain separate metrics.

Legacy DeFiLlama `protocol_*` rows previously stored under token asset IDs are preserved for audit history, downgraded to low quality and flagged as legacy protocol context. They are no longer fetched into token-level decision scoring. The Decision Desk shows the new protocol feed in a separate panel labelled **PROTOCOL CONTEXT — NOT TOKEN VALUE CAPTURE**.

### Binance USDⓈ-M public derivatives data

The collector validates symbols against Binance `exchangeInfo` and only uses active USDT perpetual pairs. It records:
- last funding rate and an 8h-normalized rate;
- the contract funding interval (Binance default 8h unless `fundingInfo` reports an override);
- 1h aggregate open interest in contracts and USD;
- rolling 24h perpetual quote volume;
- mark price and next funding time.

This is one exchange, not consolidated market-wide derivatives coverage. Pair-symbol matching is not canonical token-contract verification. The 8h normalization is a linear prorating approximation and must be read with the source interval.

## Quick Lookup and wallet research

Quick Lookup accepts a token contract/mint or wallet address. It uses public explorer/RPC endpoints where available, including Blockscout for supported EVM networks and public Solana RPC for Solana. Public endpoints can rate-limit and do not guarantee complete transaction history. For the curated exact-contract protocol mappings, Quick Lookup reads the same scheduled 12-hour `atlas_protocol_observations` history as the Decision Desk; it no longer calls DeFiLlama fundamentals live on every token search.

Security screening and source verification are informational checks, not a substitute for an independent audit. A wallet lookup is on-demand analysis, not a persistent watchlist or a complete network-wide holder census. Distinct addresses in a bounded transfer sample are not unique people, active-user cohorts or retention. Explorer-labelled exchange transfers are not complete centralized-exchange flows or market-wide netflows. Holder counts are address counts, not customer or user counts. Historical `holder_count` observations are downgraded to low quality and explicitly excluded from adoption scoring; new snapshots use the same quality rule. No private key, seed phrase, wallet signature or authenticated exchange account is required or accepted.

## Identity governance

The canonical identity registry distinguishes native assets (no contract on their native network) from deployed token contracts. The latest first-party verification pass records:
- Native assets: BTC, CRO (Cronos POS Chain), DOT, ETH, FIL, HBAR, ICP, INJ, NEAR, SOL, TAO and ZEC. CRO is explicitly the native Cronos POS Chain asset here; Ethereum ERC-20 CRO is a separate representation.
- Verified token deployments: FET (Ethereum primary; BNB and Fetch/Cosmos representations also documented), GRT (Arbitrum One primary; Ethereum representation also documented), LINK (Ethereum), ONDO (Ethereum), RENDER (Solana), VIRTUAL (Base primary; Ethereum and Solana representations also documented), VVV (Base).
- Still unverified: BRETT, DEGEN, PENGU and TOSHI. The official DEGEN site identifies the project as the social coin of Base but does not publish a canonical contract address. Candidate addresses found in secondary listings are not promoted to canonical contract fields without first-party issuer confirmation.
- Hard-stopped: AGT, AUT, KERNEL and SAHARA. No symbol-only mapping or market/holder attribution is allowed for these assets.

For multi-chain tokens, the registry's `chain` and `contract_address` identify the selected canonical deployment; alternate official deployments are recorded separately in metadata. Native assets intentionally have a null `contract_address` and `native_asset=true`. A null contract is not an identity failure for a native coin.

Unverified assets no longer receive symbol-only market quote attribution in the agent loop. They remain visible as research-only until a first-party contract, mint or native-asset identifier is confirmed.

## Decision logic and limitations

The Decision Terminal API exposes token-level metric values, freshness, source, quality, historical comparisons and rule-based research flags. Protocol-level fees, revenue, holders revenue and TVL are displayed in a separate context panel with scheduled snapshot history; they are excluded from token-level scoring unless a direct token mechanism is independently evidenced and recorded. It can identify:
- subdued normalized funding combined with spot-volume growth exceeding perpetual-volume growth;
- low funding plus open-interest contraction;
- open interest rising while spot price falls;
- changes in associated protocol activity as context, without implying token-holder cash flow.

These are research flags, not trade recommendations. Protocol snapshot-to-snapshot changes require at least two scheduled observations; until then the UI shows the first snapshot without inventing a trend. Headline matches are not causal attribution. Exchange flows, large-holder labels, wallet retention, unlock schedules and emissions are not yet comprehensively ingested across all assets; missing values must remain visibly missing.

## Safety boundary

ATLAS is a read-only research and paper-analysis system. Live execution, wallet signing, order submission, deposits and withdrawals remain disabled. No private keys are stored or exposed. A future execution system would require a separately reviewed signer boundary, allowlists, transaction-by-transaction approval, notional limits, a kill switch and immutable audit logs.

## Retention and spend controls

- Primary observation table: `public.atlas_observations`.
- Supabase retention policy: 90 days.
- Public API quotas and project egress limits still apply. The freshness gates reduce unnecessary calls but do not guarantee provider availability.
- Preserve source, timestamp, unit, methodology, quality and coverage metadata. Never impute missing data or interpret social attention, listing prices or a single exchange's flows as confirmed demand.
