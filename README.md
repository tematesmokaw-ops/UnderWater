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

The dashboard is a static front end. It does **not** currently connect to live APIs, a database, a scheduled job, a broker, a wallet or an execution engine. All live-feed counters start at zero; source names and links are research targets, not claims of active integrations. Scenario content is qualitative and illustrative, not a forecast.

Evidence observations and scenario snapshots are stored in the browser's localStorage. They are not synced across devices or sent to GitHub/Vercel. Export the ledger to CSV to retain a copy. Do not enter credentials, private keys or sensitive account data.

The latest production deployment is hosted on Vercel. The Git repository is updated, but its Git provider connection is not yet linked to the Vercel project; future Git commits therefore need a new deployment until that connection is completed.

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


## Live data pipeline

The repository now includes a weekly, budget-limited ingestion function, a read-only observations endpoint, a Supabase migration with 90-day retention, and a GitHub Actions → Vercel deployment workflow. Setup steps and API limitations are documented in [docs/DATA_PIPELINE_SETUP.md](docs/DATA_PIPELINE_SETUP.md). Live ingestion remains inactive until Supabase credentials and the SEC User-Agent are configured in Vercel.
