# ATLAS — Crypto Intelligence Terminal

A dependency-free, responsive browser prototype for a 20-token research universe.

## Run
Open `index.html` in a modern browser. No build step or package install is required.

## Included
- 20-token watchlist with category filtering and search
- Research status flags and identity-risk notes
- Due-diligence checklist and source architecture
- Signal definitions for fee/price divergence, exchange outflows and funding reset
- Local paper order ticket with cash, holdings and per-order notional checks
- CSV export of simulated fills
- Cross-sector rotation radar for Base and NEAR, with manually sourced inputs and explicit missing-data handling
- No wallet connection, private-key handling, API key storage or live transaction capability

## Data quality and safety
Prices and quantitative signals are intentionally blank; the app does not fabricate current market data. Tickers are not unique identifiers. Production integrations must pin chain IDs, contract addresses, official docs and token metadata. The radar is diagnostic, not a forecast. Social spikes alone are not buy signals, and whale selling can veto a positive rotation score.

`AUT` is ambiguous and the Autentic project's official site states its AUT token project was closed. `AGT` is ambiguous; multiple unrelated projects use the ticker. `KERNEL` maps to KernelDAO's governance token; the supplied multi-agent coordination description is not established by that mapping.

## Production architecture
1. Backend market-data service with server-side caching and normalized provider adapters.
2. Fundamentals from DeFiLlama where available.
3. Derivatives data from a licensed provider; keep credentials server-side.
4. Developer telemetry from GitHub with a reviewed canonical-repository registry.
5. Wallet flows from a licensed provider or reproducible chain-indexer queries, with entity-label confidence.
6. Base chain data via Etherscan API v2 (`chainid=8453`); index stablecoin/bridge flows and DEX swap events.
7. Farcaster via Neynar and X via the official API; deduplicate authors, filter spam/bots and retain source provenance.
8. Deterministic signal engine with timestamps, provenance, null handling and freshness gates.

## Trading boundary
Paper trading only. No live wallet or exchange execution is implemented. Any future live execution must use an isolated signer, explicit per-order user authorization, strict risk limits, audit logs and a kill switch. Never expose private keys or seed phrases to an LLM.
