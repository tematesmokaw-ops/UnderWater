# ATLAS Crypto Research Module — 2026–2027
**Version:** 1.0 specification  
**Research horizon:** rolling 3–5 months, reviewed daily  
**Operating mode:** live public data, paper trading only  
**Status convention:** a watchlist membership or narrative is not a buy signal.

## 1. Mission and operating rules

Integrate the supplied 20-asset watchlist and the cross-market catalyst framework into ATLAS as a monitored research universe. The module must distinguish (a) observed data, (b) derived metrics, (c) third-party claims, and (d) hypotheses. Every observation must retain source, retrieval/observation timestamp, unit, methodology, coverage and quality flags. Missing or stale data must remain missing; never backfill with invented values.

The December 2026 market framing supplied by the user (post-quantum concerns, rates, ETF flows, institutional adoption, prediction markets, tokenized equities, DePIN compute, agentic commerce, KYA, RWA and privacy) is a set of hypotheses to test. It is not accepted as a verified causal explanation without independent evidence. Likewise, all quoted prices, market caps, revenue, TVL, funding ratios, whale transfers, sentiment readings and 30-day changes in the supplied tier analysis are **unverified snapshots** until independently sourced with timestamp and methodology.

## 2. Research universe — all 20 assets

| Group | Asset | Symbol | Primary thesis to test | Initial research priority |
|---|---|---|---|---|
| Autonomous agents / execution | Virtuals Protocol | VIRTUAL | Agent deployment, agent revenue, wallet activity, fee capture and supply schedule | Tier 2 |
| Autonomous agents / execution | Artificial Superintelligence Alliance | FET | Agent/data marketplace usage, merger coordination, token utility and fee capture | Tier 3 |
| Autonomous agents / execution | NEAR Protocol | NEAR | Chain activity, stablecoin liquidity, AI inference/agent integrations, fees and staking utility | Tier 1 |
| Autonomous agents / execution | Sahara AI | SAHARA | Paid model-call demand, staking-credit mechanics, emissions and circulating/FDV dilution | Tier 2 |
| Autonomous agents / execution | Kernel | KERNEL | Verified token/project identity, contract provenance, actual integrations and liquidity | Tier 3 / identity gate |
| Autonomous agents / execution | Autonomy | AUT | Verified project/token identity, deployed contracts, usage, exchange depth | Tier 3 / identity gate |
| Autonomous agents / execution | AgentSwap | AGT | Verified project/token identity, organic routing volume, contract safety and depth | Tier 3 / identity gate |
| AI compute / inference / data | Bittensor | TAO | Subnet demand, validator economics, emissions, subnet concentration and liquidity | Tier 1 |
| AI compute / inference / data | Venice Token | VVV | Paid inference, stake-to-capacity mechanics, revenue/buybacks, emissions and holder concentration | Tier 1 |
| AI compute / inference / data | Render | RENDER | Paid GPU jobs, active demand, job pricing, supply and token capture | Tier 2 |
| AI compute / inference / data | Internet Computer | ICP | Canister usage, compute/storage demand, fees, cycles and developer activity | Tier 3 |
| AI compute / inference / data | Filecoin | FIL | Paid storage deals, utilization, renewals, emissions and AI dataset demand | Tier 3 |
| AI compute / inference / data | The Graph | GRT | Query fees, indexer economics, delegation, usage and token capture | Tier 3 |
| Base SocialFi / culture | Degen | DEGEN | Farcaster usage, tipping volume, creator retention, L3 activity and emissions | Tier 3 |
| Base SocialFi / culture | Toshi | TOSHI | Verified contract, holder distribution, organic liquidity and Base ecosystem activity | Tier 3 |
| Base SocialFi / culture | Brett | BRETT | Verified contract, holder concentration, organic liquidity and Base beta | Tier 3 |
| Base SocialFi / culture | Pudgy Penguins | PENGU | Consumer distribution, product sales, card usage, brand engagement and token capture | Tier 3 |
| Institutional RWA / privacy | Ondo | ONDO | Tokenized asset AUM, holders, fees, distribution, regulatory and unlock risks | Tier 2 |
| Institutional RWA / privacy | Chainlink | LINK | CCIP adoption, oracle service revenue, staking, integrations and token capture | Tier 1 |
| Institutional RWA / privacy | Zcash | ZEC | Shielded-pool usage, wallet adoption, privacy demand, governance and regulatory/exchange risk | Tier 3 |

**Identity gate:** KERNEL, AUT and AGT must not be evaluated or traded until chain, contract address, official project domain, token symbol, circulating supply source and exchange pair are independently resolved. Ticker/name ambiguity is a hard stop, not a low score.

## 3. Cross-market catalyst monitor

| Catalyst family | Observable indicators | Potential channels into crypto | Key caveats |
|---|---|---|---|
| Macro / rates / FOMC | Effective policy rate, Treasury curve, real yields, HY/IG spreads, dollar, FOMC statements and projections | Discount rates, USD liquidity, leverage and risk appetite | Do not infer a rate path from one speech or one market-implied contract |
| Spot ETF flows | Daily creations/redemptions by product, issuer and asset | Spot demand, basis, market depth and sentiment | ETF flow data are not total institutional flows; distinguish reported flow from AUM change |
| Post-quantum security | Standards adoption, audited migration plans, protocol upgrade proposals, institutional custody/vault deployments | Security budgets, custody vendor selection, protocol upgrade urgency | Do not treat generic quantum headlines as evidence that current signatures are imminently broken |
| Prediction markets / event contracts | Open interest, traded volume, spread, liquidity, event probabilities and resolution quality | Macro/geopolitical expectation changes and narrative transmission | Polymarket/Kalshi markets are not direct crypto flows; watch liquidity, market rules and jurisdiction |
| Pre-IPO perpetuals / tokenized equities | Open interest, funding, basis, oracle design, collateral, redemption rights and legal issuer structure | Cross-asset speculation and collateral/liquidity spillovers | Synthetic exposure is not equity ownership; verify legal claims and settlement |
| DePIN / compute markets | Matched GPU price baskets, available capacity, job completion, utilization, uptime, power constraints and paid workloads | AI infrastructure demand, token incentive quality and capital rotation | Asking prices and provider inventory are not completed rentals or workload demand |
| Agentic commerce / KYA | Agent identity standards, wallet policy adoption, x402 or equivalent payment volume, repeat paid transactions | Machine-to-machine stablecoin settlement and wallet demand | Distinguish demos/testnet calls from paid production usage |
| RWA / Treasury yields | Tokenized AUM, net issuance/redemption, holders, underlying Treasury yields, issuer fees and transfer activity | Stablecoin collateral, on-chain cash management and institutional distribution | AUM growth does not imply token-holder revenue; legal access and transfer restrictions matter |
| Privacy / ZK | Shielded transaction share, proving costs, developer adoption, audited deployments and regulatory availability | Demand for private payments, computation and data minimization | Privacy demand may face exchange delistings, compliance and liquidity constraints |
| SocialFi / agent narratives | Active unique users, retained cohorts, creator earnings, paid transactions, agent-wallet activity | Network effects, fee generation and ecosystem liquidity | Social mentions, bot activity and token incentives can inflate usage metrics |

## 4. Daily research data model

Each asset should be monitored against the following metric groups. Store raw observations and derived series separately.

1. **Market structure:** spot price, market cap, circulating supply, FDV, 24h/7d/30d volume, venue concentration, order-book depth at ±0.5% and ±1%, spread, slippage estimate for standard notional, pair count and quote freshness.
2. **On-chain adoption:** active addresses/wallets (with provider definition), new and returning wallets, transactions, fees, stablecoin balances, DEX volume, TVL and net flows. Separate EOA, contract, bot and known exchange activity when possible.
3. **Protocol economics:** 7d/30d fees, revenue, incentives, token buybacks/burns, staking rewards, validator/indexer/provider earnings, revenue recipient and token-holder capture. Never equate protocol fees with token-holder revenue.
4. **Developer activity:** 30d commits, active contributors, merged PRs, release cadence, repo age, archived/fork status and core-repository mapping. Exclude bots and mirrored repositories where possible; commit counts alone are not quality.
5. **Supply / unlocks:** circulating vs total/max supply, scheduled unlocks over 90/120/150 days, cliff/linear schedule, recipient category, amount as % of circulating supply and average daily volume. Cite the primary tokenomics/unlock source.
6. **Security / governance:** verified contract, chain and address; independent audits and scope/date; unresolved findings; bug bounty; admin keys; upgradeability; multisig threshold; timelock; governance concentration; incident history.
7. **Derivatives:** open interest in USD and token units, funding rate with interval normalized, liquidations, basis, long/short data provider methodology and venue concentration. Avoid interpreting aggregated ratios as a reliable direction signal.
8. **Social / narrative:** unique authors, engagement quality, mentions vs baseline, developer-to-social divergence, bot filtering and source mix. Treat sentiment as corroboration, not a primary trigger.
9. **Macro sensitivity:** beta/correlation to BTC, ETH, Nasdaq, USD and real yields; rolling 30/90d windows; stress-period drawdown; liquidity regime. Correlation is descriptive, not causal.

Suggested observation schema fields: `asset_id`, `chain`, `contract_address`, `metric`, `value`, `unit`, `source`, `source_url`, `observed_at`, `retrieved_at`, `methodology`, `coverage`, `quality_grade`, `stale_after_seconds`, `raw_payload`, `is_derived`, `derivation_version`. Use a unique key on (asset, metric, source, observed_at). Keep 90-day hot retention initially; aggregate durable daily snapshots before expiry if longer research history is needed.

## 5. Research provider stack and coverage

| Provider | Best use | Access / limitation to verify before enabling |
|---|---|---|
| DefiLlama | TVL, chain/DeFi volumes, fees/revenue and stablecoin supply | Free endpoints available for selected metrics; asset/protocol mapping and coverage differ |
| GitHub API | Repo commits, contributors, PRs, releases | Public API rate limits; map official repos manually and exclude bots |
| Dune | Custom on-chain SQL, wallet cohorts, contract usage | Query/API limits and paid plans; query definitions must be versioned |
| Nansen / Arkham | Labeled entities, smart-money and exchange flows | Paid/tiered access, entity-label uncertainty and coverage gaps |
| Token Terminal | Protocol financials and standardized metrics | Paid/tiered; definitions differ from raw chain fees |
| CoinGlass | Funding, open interest, liquidations and derivatives | Paid/tiered endpoints and venue coverage; normalize funding intervals |
| Santiment | Developer and social metrics | Paid/tiered; methodology and repository mapping required |
| Crypto.com public market feed | Venue-native spot ticker and future order book/trades | Public market data only; venue-specific, not whole-market liquidity |
| Coinbase Advanced Trade public feed | Independent venue cross-check | Public feed; symbol mapping and regional availability |
| CoinPaprika / CoinGecko | Market breadth and asset reference metadata | Rate limits, attribution and licensing; reference prices are not executable quotes |
| Official project APIs / explorers | Contracts, staking, governance, emissions and usage | Prefer primary sources; API schemas and rate limits vary |
| Unlock providers / official tokenomics | Scheduled vesting and circulating supply | Cross-check with official contracts, foundations and disclosures |

Do not connect every paid provider at once. Start with public sources (official project/explorer APIs, GitHub, DefiLlama, Crypto.com and Coinbase public market feeds). Add Nansen/Arkham, Dune, Token Terminal, CoinGlass and Santiment only after budget, terms and credentials are explicitly approved. Store provider licensing and attribution with each dataset.

## 6. Tiering and risk screen

The tiers in the supplied brief are **initial research priorities only**, not ratings or allocation recommendations. Recalculate from current data; never preserve a tier solely because it appeared in this document.

- **Priority research:** LINK, NEAR, VVV, TAO.
- **Selective utility research:** RENDER, ONDO, SAHARA, VIRTUAL.
- **Deep audit / identity / cash-flow proof required:** FET, ICP, FIL, GRT, DEGEN, TOSHI, BRETT, PENGU, ZEC, KERNEL, AUT, AGT.

Scorecard (0–5 per dimension, with confidence and coverage reported separately):
- Adoption / retention 20%
- Protocol economics and token capture 20%
- Liquidity and execution quality 20%
- Supply / unlock / dilution risk 15%
- Security / governance 15%
- Developer execution and integrations 10%

A low coverage score must reduce confidence; do not silently renormalize away missing dimensions to create a falsely high score. Hard vetoes: unresolved token identity, unverified contract, credible critical exploit without mitigation, inadequate depth for the intended paper notional, stale market data, or undisclosed/unbounded admin control. Keep the 20 assets visible even when vetoed, with the reason.

Liquidity ranking must use venue-level depth and slippage for explicit notionals (e.g. $1k, $10k, $50k) and distinguish CEX from DEX. Audit status must include audit firm, date, exact contracts/version, findings and remediation status. Macro sensitivity should use rolling realized data and regime labels, not narrative guesses.

## 7. Daily alerts — Tier 1 and Tier 2

### A. Exchange outflow + adoption confirmation
For VVV, LINK and NEAR, alert only when all conditions hold:
- Three consecutive daily observations show net exchange outflows, using a defined entity-label source and documented exchange address coverage.
- Active wallet count is rising over the same period using a consistent provider definition.
- Data freshness and coverage pass quality thresholds.
- Alert wording: **“Potential accumulation pattern; not proof of institutional buying.”**
Exchange outflows alone can reflect custody migrations, bridge movements or label changes.

### B. Fee growth / price divergence
Check daily for the Tier 1–2 set. Flag when 7-day protocol fees rise >15% versus the prior comparable 7-day period while token price is flat or negative over that comparison window. Also show:
- absolute fee values and source;
- protocol vs token-holder revenue distinction;
- token price venue/source;
- TVL / volume context;
- incentive spend and known one-off events.
Do not trigger on an incomplete 7-day window or provider methodology change.

### C. Derivatives reset
Monitor funding and OI per venue, normalized to an 8-hour equivalent. Candidate condition: funding <= 0.01% per 8 hours and spot volume growth exceeds derivatives volume growth. Add safeguards:
- require more than one venue or disclose single-venue coverage;
- compare OI change and liquidations;
- reject stale, zero-volume or anomalous feeds;
- do not call neutral funding a buy signal.
This is a research alert only and never submits an order.

### D. Additional risk alerts
- Unlock over next 90/120/150 days exceeds configurable % of circulating supply or recent average daily volume.
- Spread/depth deteriorates beyond configured thresholds.
- Contract, admin key, audit or governance change.
- TVL/active wallets/paid usage fall sharply while social mentions rise.
- Protocol revenue growth driven by incentives or one-off activity.
- Exchange listing/delisting, exploit, bridge incident or regulatory action.
- BTC/ETH market stress, credit spread widening or broad stablecoin supply contraction.

Each alert must contain rule version, asset, threshold, observed value, source links, timestamp, missing-data notes, severity and deduplication key. Alerts are informational; no automatic trading.

## 8. Suggested agent research jobs

**Daily (public data):** refresh prices, market depth, active wallets, TVL, volume, fees/revenue, supply/unlocks, GitHub and derivatives where permitted; compute alerts; publish a source-linked daily delta report.

**Weekly:** review all 20 assets; summarize catalyst changes; reconcile token identity/contract addresses; inspect 30-day developer metrics; update risk tier and confidence; run cross-market capital-rotation report (ETF flows, rates, prediction markets, tokenized equities, GPU market, RWA and privacy).

**Monthly:** run protocol economics review, unlock calendar, contract/audit review, liquidity stress tests and correlation/regime analysis; archive a point-in-time snapshot.

**Agent prompt:** “Research all 20 ATLAS assets using approved public APIs and connected providers. Return only sourced observations with timestamps and methodology. Separate primary-source facts, third-party metrics and hypotheses. For each metric report coverage, freshness, unit, source URL and limitations. Do not invent missing data, infer institutional intent from exchange flows, equate protocol fees with token-holder revenue, or present simulated execution as live. Escalate unresolved token identity, contract and audit issues. Produce a concise daily change report and the three alert families defined in this specification. Never sign, broadcast, or place transactions.”

## 9. Agent interaction and custody safety

The initial ATLAS phase is research and paper simulation. Do not connect a trading wallet or exchange account, request private keys, or enable transaction signing. Public APIs only.

Future agentic integrations (Coinbase AgentKit, ElizaOS, Turnkey, ERC-4337 session keys, x402, Aerodrome, Uniswap and Jupiter) are architecture candidates, not approved execution paths. Before any future execution phase: independent signer boundary; hardware confirmation; contract allowlist; per-transaction and daily spend limits; slippage/deadline limits; simulation; chain and token allowlists; nonce/replay protection; emergency stop; immutable audit log; user approval for every live transaction. No arbitrary wallet transfers, approvals, bridging, staking or withdrawals.

## 10. Implementation phases and acceptance tests

1. **Universe + identity registry:** all 20 rows present, canonical project links, chain and contract identity gates; ambiguous tokens visibly blocked.
2. **Schema + ingestion:** append-only raw observations, provenance and quality metadata, idempotent upserts, rate limits and provider health.
3. **Core public feeds:** venue quotes/depth, DefiLlama metrics, GitHub activity, official unlock/contract sources and macro series.
4. **Premium connectors (optional):** add only after cost/terms/credentials approval; never store provider secrets in browser code.
5. **Scoring + alerts:** deterministic versioned rules, missing-data handling, alert dedupe and replayable calculations.
6. **Research UI:** category filters, 20-token table, detail drawer, source-linked metrics, unlock calendar, audit/security checklist, liquidity screen, catalyst monitor and daily alert feed.
7. **Validation:** test source failures, stale feeds, identity mismatch, rate limits, duplicates, malformed values, missing metrics and timezone boundaries. Compare derived metrics to manual calculations.
8. **Paper validation:** persist hypotheses, entry/exit assumptions, spread/fee/slippage and outcomes; walk-forward testing with no look-ahead bias. No live execution.

Acceptance criteria: all 20 tokens visible; every metric has source + timestamp + quality; no fabricated placeholders; alert rules unit-tested against positive, negative, missing and stale fixtures; identity hard stops enforced; paper-only mode explicit across UI and API; no secret or signer material in client bundle.

## 11. Known caveats and corrections to the supplied thesis

- “Institutional accumulation” cannot be inferred from a price hold, exchange outflow or a single whale transfer. Require multiple independent, labeled sources and state uncertainty.
- TVL, protocol fees, revenue, token-holder revenue, staking rewards and market cap are different measures. Show them separately.
- A low funding rate is not proof of a leverage flush; include OI, spot/derivatives volumes, liquidations and venue coverage.
- GPU listings/prices/available inventory are not actual utilization or completed demand. Track job completion and paid workload if a source supports it.
- Developer commit count is a weak proxy without contributor quality, code review, releases and repository mapping.
- Unlock schedules and circulating supply are often revised; keep source and retrieval date and reconcile with contract vesting where possible.
- Tokenized stocks and pre-IPO perpetuals may be synthetic or restricted claims, not equity ownership.
- Post-quantum risk requires protocol-specific cryptographic analysis; do not amplify sensational claims.
- The “40% of crypto VC funding to AI” claim, exact December 2026 market drawdown/fear figures, specific protocol revenues, VVV whale transfer, price/RSI levels, staking credits and buyback claims remain unverified until primary/credible sources are attached.
- “KYA” and autonomous-agent payment narratives should be measured by production agent identities and repeat paid transactions, not announcements or testnet demos.

---
This specification defines research coverage and controls. It does not constitute a forecast, investment recommendation or authorization to transact.
