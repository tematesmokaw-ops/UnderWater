const timeout = AbortSignal.timeout(8000);

module.exports = async function handler(req, res) {
  if (req.method !== "GET") return res.status(405).json({ error: "Method not allowed" });
  const base = process.env.SUPABASE_URL?.replace(/\/$/, "");
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!base || !key) {
    return res.status(503).json({ configured: false, error: "Supabase server credentials are not configured", assets: [], alerts: [] });
  }

  res.setHeader("Cache-Control", "s-maxage=300, stale-while-revalidate=900");
  const url = new URL(base + "/rest/v1/atlas_research_dashboard");
  url.searchParams.set("select", "*");
  url.searchParams.set("order", "research_tier.asc,symbol.asc");
  url.searchParams.set("limit", "25");

  try {
    const response = await fetch(url, {
      headers: { apikey: key, Authorization: "Bearer " + key, Accept: "application/json" },
      signal: timeout
    });
    if (response.status === 429) {
      const retryAfter = response.headers.get("retry-after");
      if (retryAfter) res.setHeader("Retry-After", retryAfter);
      return res.status(429).json({ configured: true, error: "Database rate limit reached; cached data may be served on the next request." });
    }
    if (!response.ok) return res.status(502).json({ configured: true, error: "Research data query failed", upstream_status: response.status });

    const assets = await response.json();
    const alerts = assets.flatMap(asset => (asset.open_alerts || []).map(alert => ({ ...alert, symbol: asset.symbol })));
    return res.status(200).json({
      configured: true,
      mode: "live_public_data_paper_only",
      asset_count: assets.length,
      alert_count: alerts.length,
      assets,
      alerts,
      fetched_at: new Date().toISOString(),
      cache_seconds: 300
    });
  } catch (error) {
    return res.status(502).json({ configured: true, error: "Research endpoint unavailable", detail: String(error.message || error) });
  }
};
