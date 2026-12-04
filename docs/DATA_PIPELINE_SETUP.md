# ATLAS deployment and data-connector setup

## GitHub → Vercel automatic deployments

The Vercel project is on a Hobby team and the source repository is owned by a GitHub organization. Vercel's direct Git integration does not support connecting Hobby projects to organization-owned repositories. This repository therefore uses GitHub Actions + the Vercel CLI.

In GitHub → Settings → Secrets and variables → Actions:

1. Add repository secret `VERCEL_TOKEN` from Vercel Account Settings → Tokens. Use the least-privileged token scope available.

2. Push to `main` or run the workflow manually. It uses Vercel CLI 68.6.0, verified in the latest production build.

The non-secret organization/project IDs are pinned in `.vercel/project.json` and the workflow. Do not commit the Vercel token.

## Crypto.com public market data and paper trading

- The browser opens one public market-data WebSocket at `wss://stream.crypto.com/exchange/v1/market` and subscribes to ticker channels for BTC, ETH, CRO, SOL, XRP, ADA, DOGE and LINK quoted in USDT.
- No API key is required. This channel does not access account balances, orders, deposits, withdrawals or wallets.
- The connection is active only while the Live Data or Paper Trading tab is open; it closes when leaving those tabs. The client handles Crypto.com heartbeat messages and waits one second before subscribing as the exchange recommends.
- A REST all-tickers request from Vercel timed out in testing, so it was removed in favor of the exchange WebSocket. The browser WebSocket is the primary live-feed path; it still needs confirmation in the user browser/network.
- Paper trading is a local-browser simulation with 10,000 USDT virtual starting cash, 0.10% assumed fee and 0.05% adverse slippage. These are explicit simulation assumptions, not Crypto.com fee estimates. Positions and journal stay in localStorage on that browser only.
- No authenticated Crypto.com API keys are configured. No live trading, wallet signing, transfers or withdrawals are implemented or permitted.

## Supabase setup

1. Create/connect a Supabase project and run `supabase/migrations/202612040001_atlas_observations.sql` in the SQL Editor.
2. In Vercel Project → Settings → Environment Variables, add these to **Production**:
   - `SUPABASE_URL`: project URL
   - `SUPABASE_SERVICE_ROLE_KEY`: service-role secret (never expose to browser)
   - `SEC_USER_AGENT`: descriptive ATLAS application name and a monitored contact email, per SEC automated-access guidance
3. `CRON_SECRET` is already configured as a sensitive Vercel production environment variable.
4. Redeploy production after setting variables. The weekly Sunday 06:15 UTC cron will then collect data.

Supabase Free currently includes 500 MB database per project, 5 GB egress, and can pause projects after a week of low activity. The 90-day retention policy limits stored history, but does not prevent inactivity pausing or egress limits. An additional daily database-only heartbeat is scheduled to reduce idle-pause risk without making upstream API calls; it cannot guarantee that Supabase will keep the project active. The collector refuses to run until Supabase URL and service-role key exist. The public read endpoint exposes only market observation rows. The service-role key is server-only. Browser users must never receive it.

## Data sources and weekly request budget

| Source | Data | Authentication | Scheduled request budget |
|---|---|---:|---:|
| FRED public graph CSV | US high-yield and broad corporate option-adjusted spreads | No API key for graph CSV downloads | 2 |
| DefiLlama free API | Total stablecoin supply history and chain distribution | No API key | 2 |
| Akash Console API | Public provider inventory, GPU capacity and active/available capacity | No API key | 1 |
| United Compute | Aggregated GPU offers, per-GPU hourly pricing, offer freshness and provider breadth | No API key; CC BY 4.0 attribution | 1 |
| SEC EDGAR Company Facts | Reported CapEx, R&D and revenue for Microsoft, Alphabet, Amazon and Meta | No API key; descriptive User-Agent required | Up to 4 |
| Vast.ai direct API | GPU offers and hourly spot pricing | API key required | Not integrated |

At most 10 upstream requests per weekly run (plus database writes). Crypto.com public tickers use one browser WebSocket session while the Live Data or Paper Trading tab is open; no periodic REST polling is used. FRED's formal JSON API requires a key; this initial connector uses the unkeyed graph CSV download route, which is a download interface rather than a versioned API contract. It may change, so monitor failures. No browser polling. The UI reads stored data only when its Live Data tab is opened or refreshed.

Important data limitations:
- Akash's active/total GPU units are a decentralized-network capacity proxy, not global AI compute utilization.
- United Compute aggregates provider offers; prices are asking prices and availability can be stale. Preserve freshness, provider count and CC BY 4.0 attribution; it is not realized workload utilization.
- Vast.ai's direct API requires an account API key; direct integration is not enabled.
- SEC XBRL values are reported filing facts. Cash-flow values may be year-to-date or annual; compare matching periods and tags before calculating growth.
- FRED spread series are macro credit indicators, not direct measures of software budgets.
- Stablecoin circulating supply and chain distribution are not the same as exchange net flows or spot-market buying pressure.

## Retention and spend controls

- Database table: `public.atlas_observations`.
- Cleanup: daily deletion of observations older than 90 days using Supabase `pg_cron`.
- A tiny daily database-only heartbeat is also scheduled; it makes no upstream API calls and is intended to reduce Free-tier inactivity pauses, but Supabase does not guarantee that any specific job prevents pausing.
- Unique key prevents duplicate source/metric/timestamp rows.
- RLS is enabled; access is revoked from anon/authenticated roles and the service role is used only server-side.
- No per-minute or per-page API polling; one weekly collection.
- Supabase Free has project/database and egress quotas; monitor project usage. 90-day retention limits historical storage, but not monthly egress or API quotas.

## Wallet and execution separation

No wallet is connected by this deployment. Keep two independent custody domains:
- Operations wallet: fund only explicitly budgeted API/service subscriptions; no trading permissions.
- Trading wallet: isolated signing boundary, no API subscription spending, no LLM-visible private keys, and no autonomous unrestricted order signing.

Live execution must remain disabled until a separately reviewed signer, allowlisted contracts/venues, per-order and daily limits, kill switch, audit log, and transaction-by-transaction approval process are in place.
