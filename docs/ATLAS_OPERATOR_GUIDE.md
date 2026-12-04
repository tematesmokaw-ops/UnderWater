# ATLAS Operator Guide

## Current operating mode
ATLAS is a public-data research and paper-only prototype. The funded wallet is not connected to the research API, no private keys or signing sessions are requested, and live transaction submission is disabled.

## Daily workflow
1. Open the dashboard and review Command view and Live data freshness.
2. Open Crypto research. Use tiers as research priorities, not buy/sell ratings. KERNEL, AUT and AGT remain hard-blocked until their canonical identity is verified.
3. Open Decision terminal from the dashboard navigation (or /decision.html).
4. Select RUN ANALYSIS. The endpoint performs two batched database reads and returns an evidence-coverage decision for each enabled asset.
5. Click an asset row to inspect confidence, evidence categories, latest observation time and risk reasons.
6. Treat INSUFFICIENT EVIDENCE as HOLD / OBSERVE. RESEARCH QUALIFIED means only that the research gate passed; it is not an order instruction.
7. Do not paper-trade an asset until a fresh executable public quote, bid/ask spread, depth, fee and slippage assumptions are available.

## Decision stages
- Ingestion: source collectors append timestamped observations with provenance and quality.
- Normalization: metrics are mapped to evidence families (market, adoption, economics, development, supply, security, derivatives).
- Scoring: confidence is reduced for missing categories, limited source diversity and stale observations.
- Risk gate: explicit identity blocks, missing market evidence, missing security evidence and stale observations prevent qualification.
- Decision: emit HARD STOP, INSUFFICIENT EVIDENCE or RESEARCH QUALIFIED. This version is a deterministic rules engine, not a generative LLM; it exposes concise reasons rather than private model chain-of-thought.

## Current limitations
- The database registry has 20 assets; the 30-day observation, alert and provider-run tables are currently empty.
- Existing scheduled collector is weekly and covers macro credit spreads, stablecoin supply, Akash GPU inventory, United Compute GPU offers and optional SEC company facts. It is not yet a full per-token feed and does not yet ingest GitHub velocity, Hugging Face downloads, arXiv, 13F or token-level on-chain/derivatives data.
- The decision API is cached for 120 seconds and makes two bounded batched Supabase reads per refresh. Avoid rapid manual refreshes.
- A paper portfolio ledger and end-to-end paper fill test are not yet wired to this terminal. No simulated fill should be represented as completed until that ledger is implemented and quote quality is validated.
- Deployment is pending. The new page and API are committed on main but not yet confirmed live.

## Required infrastructure
Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY only in Vercel production environment variables. Set SEC_USER_AGENT if SEC ingestion is enabled. Never put secrets in browser code, GitHub source, or chat. The GitHub Actions deploy workflow requires VERCEL_TOKEN as a repository secret.

## Rate-limit policy
Use cache first; batch database reads; cap provider calls per run; avoid per-token RPC calls; respect Retry-After; retry at most a small bounded number with exponential backoff and jitter; stop on repeated 429; use idempotent upserts; record provider request counts and 429s.
