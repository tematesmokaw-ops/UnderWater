import "jsr:@supabase/functions-js/edge-runtime.d.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const timeout = (ms = 12000) => AbortSignal.timeout(ms);
const headers = () => ({ apikey: SERVICE_KEY, Authorization: "Bearer " + SERVICE_KEY, Accept: "application/json" });
const dbRead = async (path: string) => {
  const r = await fetch(SUPABASE_URL + "/rest/v1/" + path, { headers: headers(), signal: timeout() });
  if (!r.ok) throw new Error("DB read " + r.status + " " + (await r.text()).slice(0, 250));
  return await r.json();
};
const dbWrite = async (rows: Record<string, unknown>[]) => {
  if (!rows.length) return 0;
  const r = await fetch(SUPABASE_URL + "/rest/v1/atlas_token_economic_observations?on_conflict=mechanism_id,metric,observed_at", {
    method: "POST",
    headers: { ...headers(), "Content-Type": "application/json", Prefer: "resolution=merge-duplicates,return=minimal" },
    body: JSON.stringify(rows), signal: timeout()
  });
  if (!r.ok) throw new Error("DB write HTTP " + r.status + " " + (await r.text()).slice(0, 300));
  return rows.length;
};
const parseAmount = (s: string) => {
  const m = s.replace(/,/g, "").match(/^([0-9]+(?:\.[0-9]+)?)([KMB])?$/i);
  if (!m) return null;
  const factor = m[2]?.toUpperCase() === "K" ? 1e3 : m[2]?.toUpperCase() === "M" ? 1e6 : m[2]?.toUpperCase() === "B" ? 1e9 : 1;
  return Number(m[1]) * factor;
};
const pageText = (html: string) => html
  .replace(/<script[\s\S]*?<\/script>/gi, " ").replace(/<style[\s\S]*?<\/style>/gi, " ")
  .replace(/<[^>]+>/g, " ").replace(/&nbsp;|&#160;/gi, " ").replace(/&amp;/g, "&")
  .replace(/&#x27;|&#39;/gi, "'").replace(/&quot;/gi, '"').replace(/\s+/g, " ");
const metricRow = (mechanism_id: string, asset_id: string, metric: string, value: number, unit: string,
  source: string, source_url: string, methodology_url: string, methodology: string,
  observation_scope: "onchain_metric" | "official_dashboard_metric", observed_at: string,
  block_height?: number | null, coverage: Record<string, unknown> = {}, payload: Record<string, unknown> = {}) => ({
    mechanism_id, asset_id, metric, observed_at, value, unit, source, source_url, methodology_url,
    methodology, evidence_grade: observation_scope === "onchain_metric" ? "high" : "medium",
    observation_scope, block_height: block_height ?? null, coverage, payload
  });

Deno.serve(async (req: Request) => {
  if (req.method !== "POST") return new Response(JSON.stringify({ error: "POST only" }), { status: 405 });
  const supplied = req.headers.get("x-atlas-secret") || "";
  if (!supplied) return new Response(JSON.stringify({ error: "Unauthorized" }), { status: 401 });
  try {
    const check = await fetch(SUPABASE_URL + "/rest/v1/rpc/atlas_validate_agent_secret", {
      method: "POST", headers: { ...headers(), "Content-Type": "application/json" },
      body: JSON.stringify({ candidate: supplied }), signal: timeout()
    });
    if (!check.ok || await check.json() !== true) return new Response(JSON.stringify({ error: "Unauthorized" }), { status: 401 });

    const now = new Date().toISOString();
    const [assets, latest] = await Promise.all([
      dbRead("atlas_assets?select=asset_id,identity_status,identity_gate&asset_id=in.(eth,sol,link,render,vvv,ondo)"),
      dbRead("atlas_token_economic_observations?select=mechanism_id,metric,observed_at&order=observed_at.desc&limit=500")
    ]);
    const verified = new Set(assets.filter((a: any) => a.identity_status === "verified" && a.identity_gate !== true).map((a: any) => a.asset_id));
    const last = new Map<string, number>();
    for (const x of latest) {
      const k = x.mechanism_id + "|" + x.metric, t = Date.parse(x.observed_at || "");
      if (Number.isFinite(t)) last.set(k, Math.max(last.get(k) || 0, t));
    }
    const due = (mechanism: string, metric: string) => {
      const t = last.get(mechanism + "|" + metric) || 0;
      return !t || Date.now() - t >= 12 * 60 * 60 * 1000;
    };
    const rows: any[] = [], warnings: string[] = [], sources: string[] = [];
    const add = (row: any) => { if (due(row.mechanism_id, row.metric)) rows.push(row); };

    // Ethereum: exact base-fee burn from the latest finalized execution block.
    if (verified.has("eth") && due("eth-eip1559-basefee-burn", "eth_base_fee_burn_last_block")) {
      const rpc = await fetch("https://ethereum-rpc.publicnode.com", {
        method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "eth_getBlockByNumber", params: ["latest", false] }),
        signal: timeout()
      });
      if (!rpc.ok) throw new Error("Ethereum public RPC HTTP " + rpc.status);
      const block = (await rpc.json()).result;
      if (!block?.baseFeePerGas || !block?.gasUsed || !block?.number) throw new Error("Ethereum latest block omitted EIP-1559 fee fields");
      const wei = BigInt(block.baseFeePerGas) * BigInt(block.gasUsed);
      const eth = Number(wei) / 1e18;
      add(metricRow("eth-eip1559-basefee-burn", "eth", "eth_base_fee_burn_last_block", eth, "ETH",
        "Ethereum JSON-RPC (PublicNode)", "https://ethereum-rpc.publicnode.com", "https://ethereum.org/developers/docs/gas/",
        "Exact latest-block base-fee burn calculated as block.baseFeePerGas × block.gasUsed. This is one-block activity, not a 24h total and not holder cash income.",
        "onchain_metric", now, Number(BigInt(block.number)), { block_hash: block.hash, block_timestamp: Number(BigInt(block.timestamp)) },
        { base_fee_per_gas_wei: block.baseFeePerGas, gas_used: block.gasUsed, block_number_hex: block.number }));
      sources.push("Ethereum JSON-RPC");
    }

    // Render Foundation's own burn-account token balance (Solana SPL account).
    if (verified.has("render") && due("render-bme-buy-burn", "render_burn_account_balance")) {
      try {
        const account = "GqE7wcwRw86xxMz4pNq5cV3BkM64h3bvajQRQbigYqTX";
        const r = await fetch("https://api.mainnet-beta.solana.com", {
          method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" },
          body: JSON.stringify({ jsonrpc: "2.0", id: 2, method: "getTokenAccountBalance", params: [account, { commitment: "finalized" }] }),
          signal: timeout()
        });
        if (!r.ok) throw new Error("Solana JSON-RPC HTTP " + r.status);
        const result = (await r.json()).result?.value;
        if (!result?.amount || !Number.isFinite(Number(result.decimals))) throw new Error("Render burn account balance response incomplete");
        const value = Number(BigInt(result.amount)) / Math.pow(10, Number(result.decimals));
        const row = metricRow("render-bme-buy-burn", "render", "render_burn_account_balance", value, "RENDER",
          "Solana JSON-RPC (official Render Foundation burn account)", "https://api.mainnet-beta.solana.com", "https://stats.renderfoundation.com/",
          "Exact SPL token balance held by the burn account explicitly linked from the Render Foundation dashboard. This is the balance at the designated burn account, not a reconstruction of every burn pipeline or net supply change.",
          "onchain_metric", now, null, { network: "Solana", token_account: account, decimals: result.decimals },
          { raw_amount: result.amount, commitment: "finalized" });
        row.evidence_grade = "medium";
        add(row);
        sources.push("Solana JSON-RPC · Render Foundation burn account");
      } catch (e) { warnings.push("Render burn account: " + String((e as Error).message || e)); }
    }

    // Venice: exact Base ERC-20 total supply and balance held by its documented staking contract.
    if (verified.has("vvv") && (due("vvv-platform-buy-burn", "vvv_total_supply_onchain") || due("vvv-staking-emissions", "vvv_staking_contract_balance_onchain"))) {
      try {
        const token = "0xacfe6019ed1a7dc6f7b508c02d1b04ec88cc21bf";
        const staking = "0x321b7ff75154472b18edb199033ff4d116f340ff";
        const rpc = async (data: string) => {
          const r = await fetch("https://mainnet.base.org", {
            method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" },
            body: JSON.stringify({ jsonrpc: "2.0", id: 3, method: "eth_call", params: [{ to: token, data }, "latest"] }),
            signal: timeout()
          });
          if (!r.ok) throw new Error("Base JSON-RPC HTTP " + r.status);
          const body = await r.json();
          if (body.error || !body.result || body.result === "0x") throw new Error("Base eth_call failed: " + JSON.stringify(body.error || body));
          return body.result as string;
        };
        const [decimalsHex, supplyHex, balanceHex] = await Promise.all([
          rpc("0x313ce567"), rpc("0x18160ddd"),
          rpc("0x70a08231" + staking.slice(2).padStart(64, "0"))
        ]);
        const decimals = Number(BigInt(decimalsHex));
        if (!Number.isInteger(decimals) || decimals < 0 || decimals > 36) throw new Error("Unexpected VVV decimals");
        const supply = Number(BigInt(supplyHex)) / Math.pow(10, decimals);
        const stakedBalance = Number(BigInt(balanceHex)) / Math.pow(10, decimals);
        add(metricRow("vvv-platform-buy-burn", "vvv", "vvv_total_supply_onchain", supply, "VVV",
          "Base JSON-RPC · VVV ERC-20", "https://mainnet.base.org", "https://venice.ai/faqs/all",
          "Exact ERC-20 totalSupply() read from the verified VVV contract. Total supply is not cumulative burned supply; interpreting burn totals requires complete mint and burn event history.",
          "onchain_metric", now, null, { network: "Base", token_contract: token, decimals },
          { total_supply_raw: supplyHex }));
        add(metricRow("vvv-staking-emissions", "vvv", "vvv_staking_contract_balance_onchain", stakedBalance, "VVV",
          "Base JSON-RPC · VVV ERC-20", "https://mainnet.base.org", "https://venice.ai/faqs/all",
          "Exact balanceOf() read for the staking contract address identified by Venice. Contract-held balance is a staking-custody proxy, not a unique-staker count and may include other contract-held balances or reward inventory.",
          "onchain_metric", now, null, { network: "Base", token_contract: token, staking_contract: staking, decimals },
          { balance_raw: balanceHex }));
        sources.push("Base JSON-RPC · VVV contract and staking contract");
      } catch (e) { warnings.push("VVV on-chain supply/staking: " + String((e as Error).message || e)); }
    }

    // Render Foundation dashboard: official displayed burn and node-emission snapshots.
    if (verified.has("render") && (due("render-bme-buy-burn", "render_latest_epoch_burn_dashboard") || due("render-bme-buy-burn", "render_cumulative_burned_dashboard"))) {
      try {
        const url = "https://stats.renderfoundation.com/";
        const r = await fetch(url, { headers: { Accept: "text/html" }, signal: timeout() });
        if (!r.ok) throw new Error("Render dashboard HTTP " + r.status);
        const text = pageText(await r.text());
        const epoch = text.match(/latest epoch burn\s+([0-9,.]+)\s*RENDER/i);
        const cumulative = text.match(/cumulative burned to date\s+([0-9,.]+(?:\s*[KMB])?)/i);
        const reward = text.match(/latest node operator reward\s+([0-9,.]+(?:\s*[KMB])?)\s*RENDER/i);
        if (epoch) add(metricRow("render-bme-buy-burn", "render", "render_latest_epoch_burn_dashboard", parseAmount(epoch[1])!, "RENDER",
          "Render Network Foundation dashboard", url, "https://framerusercontent.com/modules/assets/Wa2lC0JcjksdQEKLA1PAvTHXe3Y~o---EuM8cIAdZuUrwHjJw7JcrKvj9afAV9nk7wmVsbo.pdf",
          "Official dashboard displayed latest epoch burn. A dashboard snapshot, not an independently reconstructed epoch ledger; not holder cashflow.", "official_dashboard_metric", now,
          null, { network: "Solana RENDER", displayed_label: "Latest epoch burn" }, { displayed_value: epoch[1] }));
        if (cumulative) add(metricRow("render-bme-buy-burn", "render", "render_cumulative_burned_dashboard", parseAmount(cumulative[1])!, "RENDER",
          "Render Network Foundation dashboard", url, "https://framerusercontent.com/modules/assets/Wa2lC0JcjksdQEKLA1PAvTHXe3Y~o---EuM8cIAdZuUrwHjJw7JcrKvj9afAV9nk7wmVsbo.pdf",
          "Official dashboard displayed cumulative RENDER burned. Snapshot of provider display; reconcile with underlying burn transactions before treating as audited accounting.", "official_dashboard_metric", now,
          null, { network: "Solana RENDER", displayed_label: "Cumulative burned to date" }, { displayed_value: cumulative[1] }));
        if (reward) add(metricRow("render-node-operator-emissions", "render", "render_latest_node_operator_reward_dashboard", parseAmount(reward[1])!, "RENDER",
          "Render Network Foundation dashboard", url, "https://framerusercontent.com/modules/assets/Wa2lC0JcjksdQEKLA1PAvTHXe3Y~o---EuM8cIAdZuUrwHjJw7JcrKvj9afAV9nk7wmVsbo.pdf",
          "Official dashboard displayed latest node-operator reward. This is operator compensation/emissions, not passive holder yield.", "official_dashboard_metric", now,
          null, { network: "Solana RENDER", displayed_label: "Latest node operator reward" }, { displayed_value: reward[1] }));
        if (!epoch && !cumulative && !reward) warnings.push("Render Foundation dashboard did not expose recognized burn/reward fields; no numeric observation written.");
        sources.push("Render Foundation dashboard");
      } catch (e) { warnings.push("Render dashboard: " + String((e as Error).message || e)); }
    }

    // Venice official token page: total burn and staking supply where server-rendered.
    if (verified.has("vvv") && (due("vvv-platform-buy-burn", "vvv_total_burned_dashboard") || due("vvv-staking-emissions", "vvv_staked_supply_dashboard"))) {
      try {
        const url = "https://venice.ai/token";
        const r = await fetch(url, { headers: { Accept: "text/html" }, signal: timeout() });
        if (!r.ok) throw new Error("Venice token page HTTP " + r.status);
        const text = pageText(await r.text());
        const burn = text.match(/total\s+vvv\s+burned\s*\(all\s*time\)\s*([0-9,.]+\s*[KMB]?)/i);
        const staked = text.match(/staked\s+([0-9,.]+\s*[KMB]?)\s*(?:VVV)?/i);
        if (burn) add(metricRow("vvv-platform-buy-burn", "vvv", "vvv_total_burned_dashboard", parseAmount(burn[1].replace(/\s/g,""))!, "VVV",
          "Venice official token dashboard", url, "https://venice.ai/blog/programmatic-vvv-buy-and-burn",
          "Official Venice token dashboard displayed all-time VVV burned. Snapshot of the official display; the burn mechanism is supply reduction, not holder cash distribution.", "official_dashboard_metric", now,
          null, { network: "Base", displayed_label: "Total VVV Burned (All Time)" }, { displayed_value: burn[1] }));
        if (staked) add(metricRow("vvv-staking-emissions", "vvv", "vvv_staked_supply_dashboard", parseAmount(staked[1].replace(/\s/g,""))!, "VVV",
          "Venice official token dashboard", url, "https://venice.ai/faqs/all",
          "Official Venice token dashboard displayed staked VVV. This is locked/staked supply, not unique stakers or a guaranteed yield measure.", "official_dashboard_metric", now,
          null, { network: "Base", displayed_label: "Staked" }, { displayed_value: staked[1] }));
        if (!burn && !staked) warnings.push("Venice token page did not expose recognized burn/staking fields; no numeric observation written.");
        sources.push("Venice official token dashboard");
      } catch (e) { warnings.push("Venice token dashboard: " + String((e as Error).message || e)); }
    }

    // Chainlink economics page publishes rounded lower-bound display values; preserve that limitation.
    if (verified.has("link") && (due("link-payment-abstraction-reserve", "link_staked_display_lower_bound") || due("link-payment-abstraction-reserve", "link_reserve_display_lower_bound"))) {
      try {
        const url = "https://chain.link/economics";
        const r = await fetch(url, { headers: { Accept: "text/html" }, signal: timeout() });
        if (!r.ok) throw new Error("Chainlink economics page HTTP " + r.status);
        const text = pageText(await r.text());
        const staked = text.match(/([0-9,.]+)\s*M\s*\+?\s*LINK\s+Staked/i);
        const reserve = text.match(/([0-9,.]+)\s*M\s*\+?\s*LINK\s+in\s+Reserve/i);
        if (staked) add(metricRow("link-payment-abstraction-reserve", "link", "link_staked_display_lower_bound", parseAmount(staked[1] + "M")!, "LINK",
          "Chainlink official economics page", url, "https://chain.link/economics/staking",
          "Rounded lower-bound display from Chainlink's official economics page. Staked balance is security participation; it is not revenue paid to holders.", "official_dashboard_metric", now,
          null, { displayed_label: "LINK Staked", interpretation: "lower_bound_rounded_display" }, { displayed_value: staked[1] + " M+" }));
        if (reserve) add(metricRow("link-payment-abstraction-reserve", "link", "link_reserve_display_lower_bound", parseAmount(reserve[1] + "M")!, "LINK",
          "Chainlink official economics page", url, "https://chain.link/economics",
          "Rounded lower-bound display from Chainlink's official economics page. Reserve accumulation is not a burn or distribution to LINK holders.", "official_dashboard_metric", now,
          null, { displayed_label: "LINK in Reserve", interpretation: "lower_bound_rounded_display" }, { displayed_value: reserve[1] + " M+" }));
        if (!staked && !reserve) warnings.push("Chainlink economics page did not expose recognized reserve/staking fields; no numeric observation written.");
        sources.push("Chainlink official economics page");
      } catch (e) { warnings.push("Chainlink economics page: " + String((e as Error).message || e)); }
    }

    const written = await dbWrite(rows);
    return new Response(JSON.stringify({ ok: true, observations_written: written, observations: rows.map(x => ({ asset_id: x.asset_id, metric: x.metric, value: x.value, unit: x.unit, evidence_grade: x.evidence_grade })), sources, warnings, scheduled_interval_hours: 12, generated_at: now }), { headers: { "Content-Type": "application/json" } });
  } catch (e) {
    return new Response(JSON.stringify({ ok: false, error: String((e as Error).message || e) }), { status: 502, headers: { "Content-Type": "application/json" } });
  }
});
