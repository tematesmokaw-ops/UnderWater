# ATLAS Data and Decision Audit — 2026-12-05

**Snapshot time:** 2026-12-05 15:55 UTC  
**Scope:** Supabase ingestion, token-economics evidence, Decision Desk / Decision Terminal use, freshness and coverage.

## Executive finding

ATLAS is a useful market-research and evidence-collection pipeline, but it is not yet a complete multi-factor token research or conviction system. Most persistent coverage is spot market data, derivatives, a small holder sample, protocol-level fundamentals, and headline feeds. Token-specific value-capture evidence is now separated into a dedicated registry, observation history and transaction-event ledger.

No protocol-level fee or revenue figure is currently attributed to a token merely because its name resembles the protocol. No direct holder-cashflow claim is currently supported.

## Ingested data

| Data family | Stored rows / coverage at snapshot | Source and cadence |
|---|---:|---|
| Market observations | 2,977 total rows across 22 assets; 18 of 19 currently eligible verified assets have spot observations | Crypto.com spot price, bid/ask spread, 24h volume and 24h change. Price/spread sampled about hourly; volume/change refreshed much less often. |
| Derivatives | 169 observations across 13 assets | Binance Futures funding and open interest; 12-hour freshness gate. |
| Protocol fundamentals | 48 observations across 5 protocols | DefiLlama fees, revenue, holders-revenue labels and TVL; protocol scope only. |
| News | 67 unique items | CoinDesk and Decrypt RSS; headline-level records, not full article analysis. |
| Decision briefs | 845 stored briefs across 27 assets | Market-relative brief generation; approximately hourly per asset. |
| Holder evidence | Concentration observations for 2 assets | Blockscout holder snapshots and limited transfer samples; not full wallet flows or retention. |
| Token-economics registry | 9 mechanisms across 6 assets: 8 direct token mechanisms, 1 protocol-context-only mechanism | Official token/protocol documentation and verified on-chain contract/chain reads. |
| Token-economics observations | 25 numeric observations across 5 assets at the 16:20 run (14 high-grade, 11 medium-grade) | ETH, SOL, LINK, RENDER and VVV; high/medium evidence grades. |
| Token-economics events | 1,613 transaction events at the 16:20 run | 1,606 VVV Base events (858 zero-address burns, 748 mints) plus 7 RENDER SPL burn instructions. The VVV event history is discontinuous and timestamp repair is still in progress. |

Asset identity status at snapshot: 19 verified, 4 unverified, 4 blocked. Crypto.com returned pairs for 18 of 19 currently eligible verified assets. One verified asset has no matched market pair. Historical spot rows remain for 3 unverified and 1 blocked asset from before the identity gate; those residual rows must not be interpreted as current verified coverage.

## Token-economics evidence captured

| Asset | Captured evidence | Important boundary |
|---|---|---|
| ETH | Exact base-fee burn for one latest block: 0.0824064869 ETH | One block only; not a 24-hour total. EIP-1559 base fee is burned; priority fee is paid to the block producer. |
| SOL | One finalized block: 0.0013425 SOL lower-bound base-fee burn; 0.01284458 SOL total transaction fees | One block only. The lower bound omits precompile signature verifications. Total fees are not all burned; priority fees go to validators. |
| LINK | Official display snapshots of 42M+ staked and a 5M+ reserve | Rounded lower-bound display values, not exact on-chain balances or proof of fee-funded holder distributions. |
| RENDER | Foundation-linked multi-sig ATA balance of 464,399.1180 RENDER; one verified SPL burn event of 31.24256212 RENDER | ATA inventory is not cumulative burn. The event proves one burn instruction, not full BME coverage. |
| VVV | ERC-20 totalSupply 115,323,388.5569 VVV; staking-contract balance 33,390,506.2368 VVV; zero-address balance 33,985,721.0487 VVV; current emission rate 2,000,000 VVV/year | totalSupply is issued supply, not circulating supply. Venice documents zero-address transfers as burns; the zero-address balance must be tracked separately. Staking-contract balance is not a unique-staker count. Emission rate is a forward rate, not realized minting. |

The VVV collector indexes zero-address burn-sink transfers and mints from zero, and reads the current emission rate directly from the staking contract (2,000,000 VVV/year at the latest snapshot). It is configured to index EmissionRateUpdated events, although no such event rows have been captured yet. The available public Base RPC prunes history before block 53,000,000. Current event rows cover the first 10,000-block backfill segment plus separate recent live windows; they are not a continuous history. Only 240 of the 1,606 VVV rows currently have repaired block timestamps; the Decision Desk labels the rest as block-time-pending while incremental repair runs. The zero-address balance snapshot is an all-time cumulative sink-balance measure and is separate from the partial event history.

The Render collector has recorded 7 verified SPL Burn/BurnChecked instructions totaling 699.28783466 RENDER from the Foundation-linked burn multi-sig ATA. It distinguishes these instructions from ordinary account movements and pages historical signatures. This is still only a partial account-level sample, not the complete BME or dispersed-burn ledger. The Foundation dashboard describes a broader burn-and-mint equilibrium, including operator emissions.

**Holder cashflow claims: 0.** Burns, staking balances, emissions, reserves and protocol-level revenue are not evidence of cash paid to token holders.

## How ATLAS uses the data

### Decision Desk

Decision briefs are market-led. They use spot performance relative to BTC/ETH and market-regime context. The token-economics panel is supporting evidence; it does not currently change the brief verdict.

### Decision Terminal

The Terminal calculates an evidence-coverage score, not a return probability. It reads market, derivatives and holder observations, and explicitly filters out legacy `protocol_*` metrics. It does not yet read the dedicated token-economics observation/event tables.

Its qualification gate requires fresh security evidence and at least four evidence categories. The persisted metric catalog currently has market, derivatives and limited holder-concentration families, but no persisted security, adoption, development or macro factor families. As a result, the current stored dataset cannot satisfy the Terminal's own qualification gate. Do not present it as a functioning multi-factor conviction model until those factors are collected and validated.

### Quick Lookup

Quick Lookup performs on-demand contract, holder, transfer, security, derivatives, GitHub and protocol research. Much of that information is not persisted as a historical time series.

### Protocol context

All 48 protocol-level observations across the five mapped protocols are marked `token_linkage_status=not_established`. They may appear as protocol context, but they are excluded from token-level scoring. A protocol's “holders revenue” metric is not proof of revenue distributed to holders of its token.

## Freshness and operational audit

At the 16:20 UTC snapshot:

- Agent loop: scheduled every 5 minutes; latest run completed 16:20 UTC and was marked **partial** only because Crypto.com matched 18 of 19 eligible verified assets. The token-economics provider completed successfully.
- Spot price/spread: latest stored snapshot 15:50 UTC; 18/19 eligible verified assets matched.
- 24h volume/change: latest stored snapshots were materially older than spot price/spread.
- Binance Futures: latest observations around 13:10 UTC; 12-hour refresh gate.
- Protocol fundamentals: latest around 14:45 UTC; freshness gate skipped a new fetch.
- News: 67 stored items across two RSS sources; latest published item around 16:10 UTC.
- Decision briefs: 845 stored briefs across 27 assets; latest stored brief around 16:05 UTC.
- Provider telemetry: per-provider run rows and provider-health metadata are now recorded. “Skipped” means a freshness gate prevented a fetch; it is not a successful fresh fetch.

## Deployment status

- Supabase collector: `atlas-token-economics` v18 deployed; VVV event timestamp repair is incremental and rate-limited.
- Agent loop: `atlas-agent-loop` v30 deployed, scheduled every 5 minutes.
- Vercel Decision Desk: production alias `atlas-meta-scout.vercel.app` is active on the latest READY deployment. Existing access protection remains enabled.
- Provider telemetry labels write counts as upserts, not necessarily newly inserted rows.

## Improvements required

1. **Complete the Decision Terminal evidence factors.** Persist security/contract-verification, adoption/active-address, developer activity, macro and catalyst evidence. Until then, keep qualification blocked.
2. **Finish event history coverage.** Use an archive-capable Base RPC or official burn-tracker feed for VVV history before block 53,000,000. Continue Render ATA backfill and identify all dispersed-burn and operator-emission paths.
3. **Improve fee aggregation.** Current ETH and SOL figures are block samples. Add indexed daily/weekly totals before using them in comparative value-capture analysis.
4. **Expand holder evidence.** Only two assets currently have concentration observations. Add repeatable snapshots, entity labels and explicit coverage limits; do not claim retention or complete exchange flows from samples.
5. **Improve market-pair coverage.** Resolve the one verified asset without a matched Crypto.com pair and maintain strict identity gating for unverified/blocked assets.
6. **Enforce freshness at decision time.** Surface per-factor age and block stale factors from qualifying a decision. A five-minute agent cadence does not mean every provider refreshes every five minutes.
7. **Only then connect token economics to the Terminal.** Add normalized 7d/30d burn, net issuance, emission and verified holder-distribution evidence as separate factors. Do not equate protocol revenue, staking-custody balances or burns with holder cashflow.

## Official reference sources

- Solana fee structure: https://solana.com/developers/docs/core/fees/fee-structure
- Ethereum EIP-1559: https://eips.ethereum.org/EIPS/eip-1559
- Render Foundation dashboard: https://stats.renderfoundation.com/
- Render Foundation support: https://renderfoundation.com/support
- Venice VVV FAQ: https://venice.ai/faqs/all
- Venice VVV burn tracker: https://venice.ai/token/burns
