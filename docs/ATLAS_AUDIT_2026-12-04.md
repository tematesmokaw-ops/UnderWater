# ATLAS technical audit — 2026-12-04

## Operating mode

This release is public market-data research plus simulated trading only. No authenticated Crypto.com account API, private account data, order placement, wallet connection, signing, deposits or withdrawals are enabled. Keep this boundary.

## Current architecture

- Static single-page dashboard on Vercel.
- Crypto.com public WebSocket ticker stream for BTC/ETH/CRO/SOL/XRP/ADA/DOGE/LINK quoted in USDT; browser connection is active only on Live Data and Paper Trading tabs.
- Paper account, positions and trade journal are browser localStorage only. They are not synchronized across devices and can be cleared with browser data.
- Weekly Vercel collector: FRED credit spreads, DefiLlama stablecoin supply/chain split, Akash GPU provider capacity, United Compute GPU offer prices, SEC Company Facts for four hyperscalers.
- Supabase is intended to hold observations for 90 days, but the live environment is not configured until SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are set in Vercel and the migration is applied to the user's project.
- New read-only CoinPaprika global-market endpoint is designed with a 5-minute Vercel cache. It supplies total market cap, 24h volume and BTC dominance as a broad-market cross-check, not an execution quote.

## Confirmed defects / limitations

1. Fixed paper ticket stale-quote validation: the previous implementation read q.age_seconds, which was never populated. It now calculates age from observed_at and blocks missing, invalid, future-dated or older-than-120-second quotes.
2. Paper fills now use ask for simulated buys and bid for simulated sells, add the explicit 5 bps adverse slippage assumption, and block quotes wider than 100 bps. The 10 bps fee and 5 bps slippage remain assumptions, not Crypto.com fee schedules.
3. Paper account still does not model partial fills, depth/market impact, maker/taker fee tiers, latency, outages or exchange minimum order increments. It is a teaching/research simulator, not a faithful broker simulator.
4. The dashboard's evidence ledger and paper account are local to one browser. They are not durable, shared, authenticated records.
5. The current collector's data is weekly, so it is unsuitable for short-horizon execution research. It is macro regime context only.
6. SEC extraction selects the most recently filed matching fact. Cash-flow CapEx may be year-to-date or annual; normalize matching fiscal periods and tags before drawing quarter-over-quarter conclusions.
7. Akash active/total GPU units are a decentralized-network capacity proxy, not global utilization. United Compute prices are asking offers, not completed rental prices or workload utilization.
8. DefiLlama stablecoin supply is net circulating supply, not exchange deposits, transfer flows or directional buy pressure.
9. FRED graph CSV is a convenient unkeyed download interface, not the formal versioned FRED API.
10. Supabase project access has not been verified from the connected Supabase integration. No database changes should be described as complete until SQL verification succeeds.

## Data-source priorities

### Use now / free

- Crypto.com public market WebSocket: primary venue-native ticker and future L2 book/trade stream. Official docs: https://exchange-developer.crypto.com/exchange/v1/docs/api/websocket-single-page/
- Coinbase Advanced Trade public WebSocket: independent spot venue corroboration; ticker and level2 channels. Official overview: https://help.coinbase.com/en/developer-platform/websocket-feeds/advanced-trade
- CoinPaprika: cached global market breadth and cross-venue aggregated prices/volume. Free tier described as 20,000 calls/month, 10 requests/second and approximately 10-minute update cadence; personal-use restriction and attribution apply. https://coinpaprika.com/api
- DefiLlama free endpoints: protocol/chain TVL, stablecoins, fees and DEX data; free API requires no key. https://api-docs.defillama.com/
- SEC Company Facts: primary source for public-company filings; no API key but descriptive User-Agent and fair-access policy required. https://www.sec.gov/search-filings/edgar-application-programming-interfaces
- Akash and United Compute: compute capacity/offer-price proxies with explicit caveats.

### Consider later

- CoinGecko Demo: 10,000 calls/month, 100 calls/minute, cached data typically around 1–5 minutes; useful as a second aggregator but overlapping with CoinPaprika. https://www.coingecko.com/en/api/
- CoinCap: free tier requires an API key and has a small monthly credit allowance; WebSocket is paid-tier only. Do not select as a default free stream.
- Dune/Nansen/Arkham: wallet-labelled entity flows and deeper analytics; add only after a clear hypothesis and cost approval.
- Vast.ai: direct offers require an API key; do not activate without a user-approved budget.

## Intelligence maturity

Current system is a rules-based dashboard with evidence capture and scenario notes. It is not yet a trained predictive model, a calibrated regime classifier, or an autonomous research agent. It has no walk-forward evaluation, no labelled outcome dataset, no benchmark comparison, no confidence calibration and no portfolio-level risk engine.

## Recommended next architecture stages

1. Connect Supabase, apply schema, verify RLS and test a write/read/delete-retention path. Keep service-role key only in Vercel server environment.
2. Persist timestamped market bars, venue quotes, trades, spreads, funding/open-interest where available, and provenance. Never store every raw tick in the 90-day table; aggregate 1m/5m bars and store sampled quote snapshots.
3. Add Coinbase as a second independent public feed. Compute venue basis, spread, stale-feed status and outlier flags; never silently average stale or divergent prices.
4. Expand on-chain analytics to stablecoin supply, DEX volume, chain TVL, fees, active addresses and bridge flows. Label proxies precisely and distinguish stocks from flows.
5. Build a deterministic signal engine: regime features, momentum/trend, volatility, liquidity, funding, breadth and event-risk flags. Every signal needs source, timestamp, feature version and missing-data policy.
6. Backtest with point-in-time data, fees, bid/ask spread, slippage, latency, delisted assets, survivorship bias controls and walk-forward splits. Compare against buy-and-hold and cash benchmarks.
7. Add paper portfolio risk controls: per-trade cap, portfolio exposure cap, max drawdown circuit breaker, daily loss limit, stale-feed kill switch and immutable audit log.
8. Only after a meaningful paper sample and user review, consider read-only Crypto.com account data. Keep live execution disabled unless separately approved.

## Release verification checklist

- [ ] Vercel production deploy READY after latest GitHub commit.
- [ ] /api/global-market returns 200 with a fresh or cached CoinPaprika snapshot.
- [ ] /api/market returns configured=true only after Supabase credentials exist.
- [ ] Paper orders block stale quotes and use bid/ask, not last trade.
- [ ] Supabase migration applied and SQL smoke test succeeds.
- [ ] Weekly cron collector succeeds with per-source status and source freshness visible.
- [ ] No authenticated exchange credentials or wallet keys exist in browser bundles or LLM context.
