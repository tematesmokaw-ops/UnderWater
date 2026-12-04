# ATLAS Decision Model Audit — v1.1

**Purpose:** decision support and capital preservation across cryptoassets, listed equities and (only where legal rights are clear) tokenized securities.  
**Horizon:** rolling 3–6 months.  
**Mode:** public data + paper simulation only.  
**Important:** scores rank evidence and relative risk/reward hypotheses; they are not probabilities of profit or personalized investment instructions.

## 1. Audit finding

The existing prototype's original confidence calculation counted metric families and source count. That is a measure of evidence breadth, not predictive confidence. It must not be presented as a probability or an asset-quality score. The updated decision API now reports weighted evidence coverage and freshness separately. No investment attractiveness score should be produced until the underlying metrics exist and have passed quality checks.

Initial database audit (2026-12-04) found 20 registered assets but 0 observations, 0 provider runs and 0 alerts. After the audit, a one-time public Crypto.com bootstrap snapshot was written and verified: 75 observations across 15 assets and 5 market metrics (spot price, bid, ask, 24h venue volume and derived spread), plus 1 provider-run record. Five assets had no fresh matching Crypto.com pair at snapshot time: SAHARA, AGT, AUT, BRETT and ZEC. KERNEL did have a venue quote but remains identity-blocked. The scheduled collector has been expanded from weekly to daily. It still does not support robust per-token adoption, token capture, liquidity depth history, security audits, unlock calendars, derivatives, social/news, biotech catalysts or equity fundamentals.

## 2. Two separate scores — never collapse them

### A. Evidence coverage (0–100)

This is the only score that can be computed from the current schema. It is the sum of factor weights for categories with a fresh, source-attributed observation. It measures how much of the required evidence exists, not whether the evidence is bullish.

| Factor family | Weight | Default freshness | Minimum useful evidence |
|---|---:|---:|---|
| Market structure / liquidity | 18 | 15 min | Current price, bid/ask, volume, depth or a clearly disclosed venue proxy |
| Adoption / retention | 18 | 48 h | Active users/wallets, repeat cohorts, paid usage or retention |
| Economics / value capture | 18 | 7 days | Fees, revenue, incentives, margins and who receives the cash |
| Supply / dilution | 12 | 30 days | Circulating/FDV, unlock schedule, emissions, vesting recipients |
| Security / governance | 12 | 30 days | Contract identity, audit scope/date, unresolved findings, admin controls |
| Development / integrations | 8 | 14 days | Mapped official repositories, unique contributors, releases and production integrations |
| Derivatives / positioning | 6 | 15 min | Venue-labelled funding, OI, liquidations and spot-vs-perp volumes |
| Macro / cross-asset regime | 4 | 7 days | Rates, real yields, credit spreads, USD, equity breadth, BTC/ETH regime |
| News / social catalysts | 4 | 48 h | Timestamped source-linked events, unique authors, bot filtering and corroboration |
| **Total** | **100** | | |

A factor only earns coverage if it has a valid timestamp, a source, a parseable value, and has not exceeded its freshness window. Explicit `stale_after_seconds` overrides the defaults. Missing or stale factors contribute zero; weights are never renormalized upward.

### B. Investment thesis score (0–100) — not yet enabled

Only calculate after coverage is at least 80%, all critical gates pass, and the asset-specific metric definitions are mapped. Score each subfactor 0–5 with cited evidence; multiply by weight. Do not assign 0 to missing evidence: missing evidence is a coverage failure.

**Crypto thesis score:**
- Adoption and retention quality — 15
- Protocol economics and token-holder value capture — 20
- Liquidity and execution quality — 15
- Supply, emissions and unlock dilution — 15
- Security, contract and governance quality — 15
- Developer execution and production integrations — 10
- Relative strength and regime resilience — 5
- News/social corroboration and catalyst quality — 5

**Listed biotech equity thesis score:**
- Clinical evidence / pipeline quality / probability-adjusted milestones — 25
- Cash runway, burn, dilution and balance-sheet resilience — 20
- Commercial opportunity, addressable market and competitive position — 15
- Valuation versus risk-adjusted scenarios — 15
- Management, trial design, regulatory and IP quality — 10
- Liquidity, ownership and financing overhang — 5
- Catalyst/news quality and timing — 5
- Relative strength / market regime resilience — 5

For non-biotech equities, replace clinical evidence with product-market traction, revenue quality, margins, cash flow and competitive moat. Do not apply a biotech model to a general technology stock.

Crypto and equity thesis scores are not automatically comparable. Portfolio sizing uses a common risk-budget layer (volatility, liquidity, gap risk, correlation, drawdown and event exposure), not raw score ranking.

## 3. Decision gates

Hard stop:
- unresolved asset identity, ticker ambiguity, contract/issuer mismatch;
- unverified token contract or legally unclear tokenized-asset claim;
- credible critical exploit or unresolved critical audit finding;
- market data stale for the intended holding/trading horizon;
- venue/pair unavailable or spread/depth too poor for intended paper notional;
- equity/biotech financing, listing or trial event cannot be independently verified.

Research hold:
- coverage below 80%;
- fewer than two independent source families for a material claim;
- no current liquidity evidence;
- no security/governance evidence for crypto;
- no cash runway or primary clinical/regulatory evidence for biotech;
- a catalyst is inside a defined blackout/event-risk window.

A pass means **eligible for deeper paper review**, never a buy signal or live execution authorization.

## 4. Market regime overlay — position risk, not fundamental truth

Build a separate regime vector from:
- global liquidity: policy rates, real yields, USD, credit spreads, central-bank balance sheets;
- equity risk appetite: Nasdaq breadth, volatility, high-yield spreads;
- crypto structure: BTC/ETH trend, market breadth, stablecoin supply/flows, ETF creations/redemptions, spot/perp volume mix, funding and OI;
- cross-asset stress: correlation spikes, volatility-of-volatility and liquidity gaps.

Label regime as defensive / transitional / risk-on with explicit thresholds and timestamps. The overlay may reduce the portfolio risk budget in a defensive regime; it must not increase an asset's fundamental score just because a narrative is popular. Avoid false precision and avoid using one indicator as a regime oracle.

## 5. Portfolio risk controls

For each holding, calculate:
- current weight and concentration by asset, sector/narrative, chain, venue and issuer;
- realized volatility (20/60d), downside deviation, beta/correlation and stress correlation;
- liquidity-adjusted exit time and estimated slippage at 1x, 2x and 5x intended order size;
- event/gap risk, unlocks, trial readouts, regulatory decisions and financing dates;
- portfolio drawdown, peak-to-trough loss, recovery requirement and contribution to risk.

Proposed review triggers (editable, not automatic trading):
- portfolio drawdown reaches 5%, 8%, 10% from recent peak: progressively stricter review and no new high-beta additions without a written thesis;
- any position exceeds its approved max weight or doubles its risk contribution;
- correlated high-beta cluster exceeds its approved risk budget;
- liquidity deteriorates or a thesis invalidation event occurs;
- two consecutive data refresh failures or a stale critical feed.

No automatic liquidation or rebalancing. The user's actual portfolio, cash needs, time horizon and risk tolerance must be supplied before proposing target allocations. Paper-only default; no live orders, wallet signing, or broker access.

## 6. Probabilistic forecasting and validation

Do not print a 70% probability because an LLM "feels confident." A probability is allowed only after:
1. Define the outcome precisely (e.g. positive 30-day excess return vs BTC, maximum drawdown below X, biotech catalyst outcome).
2. Build point-in-time feature snapshots to prevent look-ahead and survivorship bias.
3. Split chronologically into train, validation and untouched test windows; use walk-forward retraining.
4. Include fees, spread, slippage, funding, borrow, corporate actions, delistings and liquidity constraints.
5. Compare to simple baselines (buy-and-hold, BTC beta, equal weight, cash).
6. Report Brier score, log loss, calibration curve, hit rate, precision/recall, max drawdown, turnover and performance by regime.
7. Publish uncertainty intervals and sample counts; abstain when sample size or feature coverage is inadequate.

For biotech, model trial outcomes by indication, phase, endpoint, prior evidence, sample size, effect size, safety, trial design, historical base rates and regulatory context. Headlines and social sentiment can update event awareness, but cannot replace primary trial data. Separate probability of clinical success from probability of a positive stock reaction; valuation and expectations affect the latter.

## 7. Data acquisition roadmap

**Public, no-key first:**
- Crypto.com public market WebSocket + REST tickers and order books (venue-specific only).
- CoinPaprika global and asset reference endpoints (free tier limits and redistribution terms apply).
- DefiLlama free endpoints for selected TVL, fees/revenue and stablecoin series; coverage varies.
- GitHub public API for official repositories (rate limits apply).
- SEC EDGAR company facts and filings; use an honest User-Agent and respect fair access.
- ClinicalTrials.gov API, FDA public databases and PubMed for biotech catalyst evidence.
- FRED CSV graph endpoints for selected public macro series; registered FRED API key improves structured access.

**Optional keys / paid access, only after cost and licensing approval:**
- CoinGecko or CoinPaprika paid tiers for wider asset coverage / redistribution rights.
- CoinGlass for funding, OI and liquidation aggregates.
- Nansen / Arkham for labeled entity flows; labels are probabilistic and coverage-specific.
- Dune for custom chain queries and wallet cohorts.
- Token Terminal for standardized protocol financials.
- Santiment for social/developer analytics.
- Finnhub, Twelve Data or Financial Modeling Prep for equity market data/news; choose one after comparing rights, quotas, delay and coverage.
- SEC requires a descriptive User-Agent; not a private API key.
- FRED API key is free registration, not a trading credential.

Keep secrets server-side in Vercel environment variables. Never put keys in browser JavaScript or commit them to Git.

## 8. Provider and feature quality rules

Every observation records source, source URL, observed_at, retrieved_at, unit, methodology, coverage, quality grade, stale_after_seconds, payload and whether it is derived. Keep raw and derived values separate. Log every provider run with request count, rows written, HTTP 429s, retry count, status and error summary.

Do not infer:
- exchange outflows = institutional accumulation;
- protocol fees = token-holder revenue;
- GPU listings = completed workloads;
- developer commits = useful product delivery;
- social mentions = unique users or paid demand;
- tokenized equity / pre-IPO perpetual = share ownership;
- low funding = leverage flush;
- a news headline = confirmed event or a predictable price move.

## 9. Current implementation boundary

Implemented in this revision:
- read-only Crypto.com REST quote fallback for paper simulation;
- read-only top-50 Crypto.com order-book endpoint, depth-weighted paper VWAP, spread/impact caps, 0.5% venue-volume participation cap and stored execution-quality metadata;
- 75 bootstrapped market observations across 15 assets, with source, timestamp, methodology, venue and quality metadata;
- paper-ticket refresh before simulated orders;
- NEAR and ALGO added to the spot quote watchlist;
- clearer stale-quote error including observed quote age;
- weighted evidence coverage with per-factor freshness in decision API;
- decision UI labels coverage as evidence coverage, not predictive confidence.

Not yet implemented:
- asset-specific fundamentals, adoption, fees/revenue, security/audit, unlock and derivatives feeds for the 20-token universe;
- news/social aggregation and biotech catalyst engine;
- equity quote/news connector;
- portfolio import, drawdown/concentration/risk contribution model;
- persistent paper ledger and realistic depth-based fills;
- walk-forward backtest and calibrated probabilistic forecast.

Acceptance: never report a current signal unless the underlying source and timestamp are present; never convert missing data into a bullish/bearish score; no live execution.
