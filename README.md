# ATLAS Intelligence — Meta-Scout Console

A dependency-free, responsive browser research console for a 3–6 month decision horizon. Open `index.html` in a modern browser; no package installation or build step is required.

## Modules

- **Command view:** research priorities, evidence status, guardrails and drawdown-recovery arithmetic.
- **Technology radar:** open-source velocity, model registry adoption, preprint clusters, package ecosystems, talent/company formation and discovery-platform evaluation.
- **ROI & monetization:** workflow opportunity archetypes, buyer proof metrics, outcome pricing considerations, unit economics and a 90-day payback calculator.
- **Capital flows:** venture funding normalization, credit spreads, hyperscaler CapEx, SEC filings, GPU compute markets and DePIN/on-chain resource demand.
- **3–6 month scenarios:** sticky contraction, liquidity stabilization and renewed risk shock, with conditional evidence to monitor.
- **Evidence ledger:** manually sourced observations, timestamps, evidence grades, local browser storage and CSV export.

## Data and deployment status

The dashboard now has a limited live-data layer:
- Crypto.com public WebSocket market data plus a server-side REST quote fallback for paper-ticket pre-trade freshness checks.
- CoinPaprika global-market snapshot endpoint.
- Supabase-backed observation API and a daily Vercel Cron collector for FRED, DefiLlama, Akash, United Compute, SEC (requires SEC_USER_AGENT) and Crypto.com spot observations.
- A weighted evidence-coverage decision terminal with per-factor freshness; coverage is not a return probability.

Important current limits: the database initially contained 0 observations, 0 alerts and 0 provider runs. A one-time bootstrap has now populated 75 Crypto.com spot observations across 15 assets and logged one provider run; the first daily scheduled collector run will add subsequent history. The decision API supplements stored observations with fresh Crypto.com venue quotes for supported pairs; current test coverage was 15 of 20 assets. A single exchange quote is not consolidated liquidity. No broad asset-level fundamentals, on-chain adoption, fees/revenue, security audits, unlock calendars, derivatives, social/news, biotech catalyst or equity quote pipeline is complete yet. The paper journal remains browser-local and is not a persistent server ledger. There is no broker, wallet or live order integration. Scenario content remains illustrative, not a forecast.

Evidence observations and scenario snapshots are stored in the browser's localStorage. They are not synced across devices or sent to GitHub/Vercel. Export the ledger to CSV to retain a copy. Do not enter credentials, private keys or sensitive account data.

The latest production deployment is hosted on Vercel. The Git repository is updated, but its Git provider connection is not yet linked to the Vercel project; future Git commits therefore need a new deployment until that connection is completed.

## Current data and decision model

See [ATLAS Decision Model Audit](docs/ATLAS_DECISION_MODEL_AUDIT.md) for the factor weights, freshness rules, hard gates, cross-asset risk framework and calibration requirements.

- The paper simulator refreshes public Crypto.com spot quotes before simulated orders, then requires a fresh top-50 order book (15-second maximum), spread and estimated impact below 100 bps, and notional no greater than 0.5% of that venue's 24h volume. It estimates a depth-weighted VWAP plus a 0.05% adverse buffer; no exchange order is sent.
- Supported pairs currently include the initial BTC/ETH/CRO/SOL/XRP/ADA/DOGE/LINK watchlist plus NEAR and ALGO.
- Daily collector observations are persisted with source, timestamp, quality and methodology; provider-run telemetry is logged when the scheduled job executes.
- The decision terminal reports evidence coverage only. It must not be interpreted as expected return, win probability or investment attractiveness.

## Research discipline

- Record source, timestamp, unit, methodology and evidence grade.
- Distinguish observed facts, derived indicators and hypotheses.
- Do not impute missing values or treat social attention as paid demand.
- Normalize series for coverage, age, seasonality, revisions, bots and incentives.
- For backtests, use point-in-time data, fees, slippage, liquidity and out-of-sample validation.
- Treat 13F as delayed/incomplete; inspect SEC filing context and transaction codes.
- Scenario outputs do not prescribe asset allocation or trade execution.

## Candidate public sources

- GitHub REST API: https://docs.github.com/en/rest
- Hugging Face Hub: https://huggingface.co/docs/hub/api
- arXiv API: https://info.arxiv.org/help/api/
- PyPI Stats: https://pypistats.org/api/
- npm API: https://api.npmjs.org/
- SEC EDGAR: https://www.sec.gov/edgar/search/
- FRED: https://fred.stlouisfed.org/
- FINRA data: https://www.finra.org/finra-data
- NVCA research: https://nvca.org/research/
- Carta Data: https://carta.com/data/
- DefiLlama: https://defillama.com/
- BaseScan: https://basescan.org/

These links are candidate sources. Verify terms, rate limits, coverage, licensing and update cadence before integrating them.

## Safety boundary

ATLAS is a research and paper-analysis interface. It has no wallet access, private-key handling, broker connection, live order routing or autonomous portfolio execution. Human review is required for any future production change.


## Live data pipeline — operational status (2026-12-05)

- The Supabase `atlas-agent-loop` is scheduled by pg_cron every five minutes. It refreshes 27 assets, persists public spot observations, creates decision briefs and ingests CoinDesk/Decrypt RSS headlines. Headline matches are research leads, not proof of causation.
- DeFiLlama fundamentals refresh every 12 hours for LINK, NEAR, RENDER and VVV: protocol TVL, fees, revenue and holder revenue at 24h/7d/30d windows. These are project-level metrics; token value capture is not assumed. Venice's feed excludes off-chain subscription/API/DIEM revenue; Render maps to the current Solana RENDER BME model; NEAR aggregates multiple product surfaces.
- Binance USDⓈ-M public market data refreshes every 12 hours for available Tier 1–2 perpetual pairs: last funding, 8h-normalized funding, 1h open-interest aggregates, USD open interest and 24h quote volume. First successful pass matched 14 of 15 symbols; CRO had no matching USDT perpetual. This is one venue, not consolidated derivatives coverage.
- Quick Lookup uses public explorer/RPC data for address and wallet research. Public endpoints are rate-limited; wallet samples are not a complete account history or a market-wide holder census.
- Canonical identity is source-verified for LINK (Ethereum), NEAR (native), TAO (native), RENDER (Solana), VVV (Base) and ONDO (Ethereum). SAHARA is hard-stopped because available contract references conflict. AGT, AUT and KERNEL remain hard-stopped pending identity resolution.
- The Decision Terminal API returns metric-level evidence, 24h/7d comparisons, live 24h relative performance versus BTC, normalized-funding crowding clues, data-quality warnings and asset-matched headline leads. DeFiLlama also supplies current rolling 30d totals where available; a full 30d snapshot-to-snapshot delta is not yet exposed. It is an evidence-coverage system, not a predictive model.
- The deployment workflow stages a production-target build, runs API smoke tests, then downloads the staged HTML/API fixtures through the authenticated Vercel CLI and runs Chromium browser regression tests for every main tab, Decision Terminal Run Analysis plus detail clicks, token lookup and wallet lookup, and requires a non-empty Decision API response plus the exact `decision.html` route before promotion. Vercel has explicit clean-route rewrites for `/decision`, `/lookup` and `/decisions` so static HTML paths resolve consistently. The updated decision-detail UI is not considered live until the new production deployment and browser verification pass.

Setup and source limitations remain documented in [docs/DATA_PIPELINE_SETUP.md](docs/DATA_PIPELINE_SETUP.md).
