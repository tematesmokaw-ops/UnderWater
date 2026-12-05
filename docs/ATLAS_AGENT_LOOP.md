# ATLAS continuous research loop

## Runtime

- Scheduler: Supabase Cron, every five minutes (UTC).
- Worker: Supabase Edge Function `atlas-agent-loop`.
- Persistence: `atlas_observations`, `atlas_decision_briefs`, `atlas_news_events`, `atlas_alerts`, and `atlas_agent_runs`.
- Reader: Vercel `/api/decision-brief`, using a public anon key with select-only RLS policies.
- UI: `/decisions.html`, refreshes every 60 seconds and supports manual refresh and per-asset drill-down.

The worker authenticates its scheduled invocation with a random secret stored in Supabase Vault. The validation RPC is executable only by `service_role`; the worker endpoint itself has JWT verification disabled only because it performs this separate secret check before any work.

## Current live inputs

1. Crypto.com public spot ticker feed: exact-symbol pair matching for BTC/ETH benchmarks and enabled research assets; captures price, 24-hour percentage change, quote volume, best bid/ask and derived spread.
2. CoinDesk RSS and Decrypt RSS: headline/title, link, publication time and keyword-based asset/category/sentiment tags.

The worker writes only successfully matched fresh market pairs. It also writes an explicit brief for assets with no pair and a hard stop for identity-blocked assets. A ticker symbol match is not contract identity verification.

## Decision logic

- Regime proxy: BTC 24-hour change at or below -3% = risk-off; at or above +3% = risk-on; otherwise mixed.
- Asset-specific review: token return <= -8% and relative return vs BTC <= -5 percentage points.
- Market-led drawdown: token is negative while BTC <= -5%, and relative return is better than -3 percentage points.
- Relative-strength research: token is positive and beats BTC by at least 5 percentage points.
- Negative divergence review: relative return vs BTC <= -5 percentage points.

These are triage rules, not forecasts or buy/sell signals. The market score is a relative-momentum diagnostic, not a probability of return. Every brief is low thesis-confidence until independent evidence is available.

## Important gaps

The first version does not yet have reliable token-level on-chain active-wallet growth, exchange netflows, smart-money labels, protocol fees/revenue, token-holder value capture, unlock calendars, verified contract audits, multi-venue depth, derivatives open interest/funding or project-specific GitHub activity. Those are the next data integrations. Headlines are leads only and do not establish why a token moved.

## Operations

- Check `cron.job` and `cron.job_run_details` for schedule status.
- Check `atlas_agent_runs` for worker outcomes and error summaries.
- Check `net._http_response` for pg_net HTTP delivery responses.
- Retention for raw observations is 90 days under the existing retention job; decision briefs, news and agent-run retention need a separate policy before long-term volume grows.

## Safety

- Live public data is enabled.
- Live execution, wallet signing, approvals and order submission remain disabled.
- No wallet keys are read by this worker.
