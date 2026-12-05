# ATLAS Quick Lookup — source coverage and limits

## Implemented in this release

| Research question | Source | Current implementation | Important limit |
|---|---|---|---|
| Token identity and DEX market | DexScreener public API | Exact contract match, selected highest-liquidity pair, price, volume, liquidity, FDV, pair age | Market data is not proof of token identity or executable depth |
| Protocol TVL, fees and revenue | DeFiLlama free API | Name/slug lookup for protocol TVL and 24h/30d fees and revenue | Protocol economics do not automatically accrue to the token; the slug match must be verified |
| Wallet activity | Blockscout public explorer APIs; Solana public JSON-RPC | Native balance, recent transaction sample, token positions, recent activity dates | Sampled history only; not full-history wallet retention or cohort analytics |
| Token-holder concentration | Blockscout token holder endpoint | Top-holder sample and top-10 supply share where supply fields are available | Explorer indexing coverage varies; exchange/contract labels may be incomplete |
| Token transfer activity | Blockscout token transfer endpoint | Up to 50 recent transfers, sampled unique addresses over 24h/7d, largest recent transfers | Not a complete active-wallet series; the sample can miss older or low-frequency activity |
| Exchange-labelled transfers | Blockscout address labels on recent token transfers | Sample in/out amounts when the explorer names an address as a known exchange | Not a complete exchange reserve/netflow metric; only labelled addresses and sampled transfers count |
| Funding and open interest | Binance USD-M public market endpoints | Current funding, current OI, 7-day OI history where the symbol is listed | Binance-only; absence of a pair is not proof that derivatives do not exist elsewhere |
| Contract source verification | Sourcify API v2 + Blockscout token metadata | Full/partial source-match result and explorer verification where supported | Verified source code is not an audit or proof of safe admin controls |
| Automated token risk checks | GoPlus Security API | EVM and Solana risk flags, taxes, admin controls and holder samples where indexed | Risk intelligence is not an audit; missing fields remain unknown, not safe |
| Development activity | GitHub public REST API | Heuristic repository candidate, stars, last update and recent commit count | Repository matching is heuristic; verify the official project repository |
| Unlocks and emissions | No reliable free keyless source integrated | Explicitly shown as unavailable | Tokenomist's API is paid; no unlock date or emission is guessed |

## Wallet-provider research

- **Blockscout explorer APIs:** public instances expose address, transaction, token balance, token holder and transfer endpoints. ATLAS uses chain-specific explorer hosts and limits each request to a small sample. Public instances are independently operated; availability and fair-use limits vary.
- **Solana JSON-RPC:** the public mainnet endpoint is keyless and can return address signatures, SOL balance and SPL token accounts. Solana documents that public RPC endpoints are rate-limited and not intended for production workloads.
- **Zerion API:** free Developer tier is listed at $0/month with 2,000 requests/day and 3 requests/second, but it requires an API key. It is a useful future adapter for normalized multi-chain wallet portfolios and P&L.
- **Helius:** offers a free tier with API-key access. Its enhanced parsed wallet endpoints can improve Solana transfer interpretation; not used in the keyless baseline.
- **GoPlus Security:** token risk endpoints for EVM and Solana were tested without an Authorization header. ATLAS uses them for automated warning flags only; the provider documents these as dynamic security detections, not an audit certificate.
- **Trustblock:** public audit records can be read on its site; its API has a free monthly allowance but requires an API key. It is a candidate for a later audit-report adapter if a key is configured.
- **Etherscan / Routescan:** API key and/or paid tier requirements mean they are not treated as keyless defaults here.

## Decision-engine guardrails

1. A wallet's recent active days are not network-wide daily active users or retention.
2. Exchange-labelled transfer samples are not exchange netflows unless the exchange address set and full transfer coverage are known.
3. Large holders are not automatically whales, insiders, or smart money. Address labels and entity ownership need independent verification.
4. Protocol fees are not token-holder revenue. Always distinguish gross fees, protocol revenue, and value accruing to token holders.
5. A verified contract is not an audit. Audit firm, scope, commit/hash, date, findings and remediation need a primary audit report.
6. Token unlocks and emissions remain unavailable until sourced from official vesting documentation or a reliable licensed data source.
7. No private wallet address is persisted by Quick Lookup. The request is POSTed to the server and responses are private, no-store.
8. All integrations are read-only. No wallet connection, signing, order routing or live execution is included.

## Primary documentation

- DeFiLlama free API: https://api-docs.defillama.com/
- DexScreener API: https://docs.dexscreener.com/
- Blockscout API: https://docs.blockscout.com/
- Solana RPC: https://solana.com/docs/rpc
- Sourcify API v2: https://docs.sourcify.dev/docs/api/
- GoPlus Security API: https://docs.gopluslabs.io/reference/api-overview
- Trustblock audit records: https://trustblock.run/
- Binance USD-M futures market data: https://developers.binance.com/docs/derivatives/usds-margined-futures/market-data/rest-api
- GitHub REST API limits: https://docs.github.com/en/rest/using-the-rest-api/rate-limits-for-the-rest-api
- Zerion wallet API: https://zerion.io/api/endpoints/wallet-portfolio
- Helius parsed events: https://www.helius.dev/blog/parsed-events-and-streams
- Tokenomist pricing: https://tokenomist.ai/pricing
