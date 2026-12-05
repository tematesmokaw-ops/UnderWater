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

const rpcCall = async (url: string, method: string, params: unknown[]) => {
  const r = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }), signal: timeout(12000) });
  if (!r.ok) throw new Error(method + " RPC HTTP " + r.status);
  const body = await r.json(); if (body.error) throw new Error(method + " RPC error " + JSON.stringify(body.error).slice(0, 300)); return body.result;
};
const rpcCallFallback = async (urls: string[], method: string, params: unknown[]) => {
  let lastError: unknown = null;
  for (const url of urls) { try { return await rpcCall(url, method, params); } catch (e) { lastError = e; } }
  throw lastError || new Error(method + " RPC unavailable");
};
const rpcBatchCallFallback = async (urls: string[], requests: Record<string, unknown>[]) => {
  let lastError: unknown = null;
  for (const url of urls) {
    try {
      const r = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify(requests), signal: timeout(12000) });
      if (!r.ok) throw new Error("eth_getBlockByNumber batch HTTP " + r.status);
      const body = await r.json();
      if (!Array.isArray(body)) throw new Error("RPC provider does not support JSON-RPC batches");
      return body;
    } catch (e) { lastError = e; }
  }
  throw lastError || new Error("JSON-RPC batch unavailable");
};
const fetchBlockTimes = async (blockNumbers: string[], urls: string[]) => {
  const blockTimes = new Map<string, string>();
  const unique = [...new Set(blockNumbers.map(x => String(x).toLowerCase()))];
  const chunks: string[][] = [];
  for (let i = 0; i < Math.min(unique.length, 100); i += 100) chunks.push(unique.slice(i, i + 100));
  for (let i = 0; i < chunks.length; i += 4) {
    const results = await Promise.all(chunks.slice(i, i + 4).map(async chunk => {
      const requests = chunk.map((hex, index) => ({ jsonrpc: "2.0", id: index + 1, method: "eth_getBlockByNumber", params: [hex, false] }));
      try { return await rpcBatchCallFallback(urls, requests); } catch { return []; }
    }));
    for (let j = 0; j < results.length; j++) {
      const chunk = chunks[i + j];
      for (const item of results[j] || []) {
        const hex = chunk[Number(item.id) - 1], timestamp = item.result?.timestamp;
        if (hex && timestamp) blockTimes.set(hex, new Date(Number(BigInt(timestamp)) * 1000).toISOString());
      }
    }
  }
  return blockTimes;
};
const dbUpsertEvents = async (rows: Record<string, unknown>[]) => {
  if (!rows.length) return 0;
  const r = await fetch(SUPABASE_URL + "/rest/v1/atlas_token_economic_events?on_conflict=chain,tx_hash,event_index", {
    method: "POST", headers: { ...headers(), "Content-Type": "application/json", Prefer: "resolution=merge-duplicates,return=representation" }, body: JSON.stringify(rows), signal: timeout(12000)
  });
  if (!r.ok) throw new Error("Event ledger write HTTP " + r.status + " " + (await r.text()).slice(0, 300));
  const inserted = await r.json(); return Array.isArray(inserted) ? inserted.length : 0;
};
const readSyncState = async (key: string) => {
  const rows = await dbRead("atlas_token_economic_sync_state?select=collector_key,asset_id,cursor_value,last_block,metadata&collector_key=eq." + encodeURIComponent(key) + "&limit=1"); return rows?.[0] || null;
};
const saveSyncState = async (row: Record<string, unknown>) => {
  const r = await fetch(SUPABASE_URL + "/rest/v1/atlas_token_economic_sync_state?on_conflict=collector_key", {
    method: "POST", headers: { ...headers(), "Content-Type": "application/json", Prefer: "resolution=merge-duplicates,return=minimal" }, body: JSON.stringify([row]), signal: timeout(12000)
  });
  if (!r.ok) throw new Error("Sync state write HTTP " + r.status + " " + (await r.text()).slice(0, 250));
};
const formatUnitsExact = (raw: bigint, decimals: number) => {
  const base = 10n ** BigInt(decimals), whole = raw / base;
  const fraction = (raw % base).toString().padStart(decimals, "0").replace(/0+$/, "");
  return fraction ? whole.toString() + "." + fraction : whole.toString();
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
    const dueWithin = (mechanism: string, metric: string, intervalMs: number) => {
      const t = last.get(mechanism + "|" + metric) || 0; return !t || Date.now() - t >= intervalMs;
    };
    const rows: any[] = [], warnings: string[] = [], sources: string[] = [];
    const eventMap = new Map<string, any>();
    const addEvent = (row: any) => eventMap.set(row.chain + "|" + row.tx_hash + "|" + row.event_index, row);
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


    // Finalized Solana block fee evidence. Base-fee burn is intentionally a lower bound:
    // transaction signatures are counted, but precompile signature verifications are not.
    if (verified.has("sol") && dueWithin("sol-basefee-partial-burn", "sol_base_fee_burn_lower_bound_last_block", 4 * 60 * 1000)) {
      try {
        const slot = await rpcCall("https://api.mainnet-beta.solana.com", "getSlot", [{ commitment: "finalized" }]);
        const block = await rpcCall("https://api.mainnet-beta.solana.com", "getBlock", [slot, {
          commitment: "finalized", encoding: "json", transactionDetails: "full", rewards: false, maxSupportedTransactionVersion: 1
        }]);
        if (!block || !Array.isArray(block.transactions)) throw new Error("Finalized Solana block unavailable or omitted transactions");
        let totalFees = 0n, signatureBaseFeeLowerBound = 0n, signatures = 0, failed = 0;
        for (const tx of block.transactions) {
          if (tx.meta?.fee !== undefined && tx.meta?.fee !== null) totalFees += BigInt(tx.meta.fee);
          const count = Array.isArray(tx.transaction?.signatures) ? tx.transaction.signatures.length : 0;
          signatures += count; signatureBaseFeeLowerBound += BigInt(count) * 5000n;
          if (tx.meta?.err) failed++;
        }
        const burnLowerBound = signatureBaseFeeLowerBound / 2n;
        const observedAt = block.blockTime ? new Date(Number(block.blockTime) * 1000).toISOString() : now;
        const coverage = { network: "Solana mainnet", commitment: "finalized", slot, block_time: block.blockTime || null,
          transaction_count: block.transactions.length, transaction_signature_count: signatures, failed_transactions: failed,
          lamports_per_signature_assumption: 5000, precompile_signatures_included: false, interpretation: "base_fee_burn_lower_bound" };
        const burnRow = metricRow("sol-basefee-partial-burn", "sol", "sol_base_fee_burn_lower_bound_last_block",
          Number(burnLowerBound) / 1e9, "SOL", "Solana finalized JSON-RPC block", "https://api.mainnet-beta.solana.com",
          "https://solana.com/developers/docs/core/fees/fee-structure",
          "Lower-bound base-fee burn for one finalized block: 50% × 5,000 lamports × transaction signatures. Precompile signature-verification counts are not included, so this may understate the actual base-fee burn. Priority fees are not burned. Not a 24h total or holder cashflow.",
          "onchain_metric", observedAt, Number(slot), coverage, { total_transactions: block.transactions.length });
        burnRow.evidence_grade = "medium"; rows.push(burnRow);
        rows.push(metricRow("sol-basefee-partial-burn", "sol", "sol_total_transaction_fees_last_block",
          Number(totalFees) / 1e9, "SOL", "Solana finalized JSON-RPC block", "https://api.mainnet-beta.solana.com",
          "https://solana.com/developers/docs/core/fees/fee-structure",
          "Exact sum of transaction meta.fee values for this one finalized block. Includes base and priority fees; it is not all burned and is not holder cashflow.",
          "onchain_metric", observedAt, Number(slot), coverage, { total_fees_lamports: totalFees.toString() }));
        sources.push("Solana finalized block fee distribution");
      } catch (e) { warnings.push("Solana fee snapshot: " + String((e as Error).message || e)); }
    }

    // Render Foundation's own burn-account token balance (Solana SPL account).
    if (verified.has("render") && due("render-bme-buy-burn", "render_burn_multisig_ata_balance")) {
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
        const row = metricRow("render-bme-buy-burn", "render", "render_burn_multisig_ata_balance", value, "RENDER",
          "Solana JSON-RPC · Render Foundation-linked multi-sig ATA", "https://api.mainnet-beta.solana.com", "https://stats.renderfoundation.com/",
          "Exact SPL token balance held by the Foundation-linked multi-sig associated token account. This is custody / burn-destination account inventory, not a verified amount permanently burned and not a reconstruction of every Render burn pipeline or net supply change.",
          "onchain_metric", now, null, { network: "Solana", token_account: account, decimals: result.decimals },
          { raw_amount: result.amount, commitment: "finalized" });
        row.evidence_grade = "medium";
        add(row);
        sources.push("Solana JSON-RPC · Render Foundation burn account");
      } catch (e) { warnings.push("Render burn account: " + String((e as Error).message || e)); }
    }

    // Venice: exact Base ERC-20 total supply and balance held by its documented staking contract.
    if (verified.has("vvv") && (due("vvv-platform-buy-burn", "vvv_total_supply_onchain") || due("vvv-staking-emissions", "vvv_staking_contract_balance_onchain") || due("vvv-platform-buy-burn", "vvv_zero_address_burn_sink_balance_onchain") || due("vvv-staking-emissions", "vvv_emission_rate_per_second_onchain"))) {
      try {
        const token = "0xacfe6019ed1a7dc6f7b508c02d1b04ec88cc21bf";
        const staking = "0x321b7ff75154472b18edb199033ff4d116f340ff";
        const rpc = async (data: string, contract: string = token) => {
          const r = await fetch("https://mainnet.base.org", {
            method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" },
            body: JSON.stringify({ jsonrpc: "2.0", id: 3, method: "eth_call", params: [{ to: contract, data }, "latest"] }),
            signal: timeout()
          });
          if (!r.ok) throw new Error("Base JSON-RPC HTTP " + r.status);
          const body = await r.json();
          if (body.error || !body.result || body.result === "0x") throw new Error("Base eth_call failed: " + JSON.stringify(body.error || body));
          return body.result as string;
        };
        const zeroAddress = "0x0000000000000000000000000000000000000000";
        const [decimalsHex, supplyHex, balanceHex, zeroBurnBalanceHex, emissionRateHex] = await Promise.all([
          rpc("0x313ce567"), rpc("0x18160ddd"),
          rpc("0x70a08231" + staking.slice(2).padStart(64, "0")),
          rpc("0x70a08231" + zeroAddress.slice(2).padStart(64, "0")),
          rpc("0xa80152d6", staking)
        ]);
        const decimals = Number(BigInt(decimalsHex));
        if (!Number.isInteger(decimals) || decimals < 0 || decimals > 36) throw new Error("Unexpected VVV decimals");
        const supply = Number(BigInt(supplyHex)) / Math.pow(10, decimals);
        const stakedBalance = Number(BigInt(balanceHex)) / Math.pow(10, decimals);
        const zeroBurnSinkBalance = Number(BigInt(zeroBurnBalanceHex)) / Math.pow(10, decimals);
        const emissionRatePerSecond = Number(BigInt(emissionRateHex)) / Math.pow(10, 18);
        const annualizedEmissionRate = emissionRatePerSecond * 31536000;
        add(metricRow("vvv-platform-buy-burn", "vvv", "vvv_total_supply_onchain", supply, "VVV",
          "Base JSON-RPC · VVV ERC-20", "https://mainnet.base.org", "https://venice.ai/faqs/all",
          "Exact ERC-20 totalSupply() read from the verified VVV contract. This is issued supply, not circulating supply. Transfers to the zero address are retained in totalSupply, so the zero-address balance must be tracked separately as the burn-sink balance.",
          "onchain_metric", now, null, { network: "Base", token_contract: token, decimals },
          { total_supply_raw: supplyHex }));
        const zeroBurnRow = metricRow("vvv-platform-buy-burn", "vvv", "vvv_zero_address_burn_sink_balance_onchain", zeroBurnSinkBalance, "VVV",
          "Base JSON-RPC · VVV zero-address balanceOf()", "https://mainnet.base.org", "https://venice.ai/token/burns",
          "Exact balanceOf(0x000...000) on the verified VVV contract. Venice identifies transfers to the zero address as burns; this measures the current zero-address burn-sink balance. The ERC-20 totalSupply counter is not decremented by these transfers, so this is not a holder cashflow and must not be double-subtracted from totalSupply as if it were a burn() supply reduction.",
          "onchain_metric", now, null, { network: "Base", token_contract: token, decimals, zero_address: zeroAddress, interpretation: "cumulative_zero_address_burn_sink_balance" },
          { raw_amount: zeroBurnBalanceHex });
        zeroBurnRow.evidence_grade = "high";
        add(zeroBurnRow);
        add(metricRow("vvv-staking-emissions", "vvv", "vvv_emission_rate_per_second_onchain", emissionRatePerSecond, "VVV/s",
          "Base JSON-RPC · staking contract emissionRatePerSecond()", "https://basescan.org/address/" + staking, "https://venice.ai/faqs/all",
          "Exact current emissionRatePerSecond() read from the documented VVV staking contract. This is an issuance rate, not realized minting, not protocol revenue, and not a cash distribution to holders.",
          "onchain_metric", now, null, { network: "Base", staking_contract: staking, function_selector: "0xa80152d6", decimals: 18 },
          { raw_emission_rate_per_second: emissionRateHex }));
        add(metricRow("vvv-staking-emissions", "vvv", "vvv_annualized_emission_rate_onchain", annualizedEmissionRate, "VVV/year",
          "Base JSON-RPC · staking contract emissionRatePerSecond()", "https://basescan.org/address/" + staking, "https://venice.ai/faqs/all",
          "Annualized current emission rate = emissionRatePerSecond() × 31,536,000 seconds. It is a forward rate snapshot, not actual issuance over the year; actual minted VVV must be measured from Transfer events from the zero address.",
          "onchain_metric", now, null, { network: "Base", staking_contract: staking, function_selector: "0xa80152d6", seconds_per_year: 31536000 },
          { raw_emission_rate_per_second: emissionRateHex }));
        add(metricRow("vvv-staking-emissions", "vvv", "vvv_staking_contract_balance_onchain", stakedBalance, "VVV",
          "Base JSON-RPC · VVV ERC-20", "https://mainnet.base.org", "https://venice.ai/faqs/all",
          "Exact balanceOf() read for the staking contract address identified by Venice. Contract-held balance is a staking-custody proxy, not a unique-staker count and may include other contract-held balances or reward inventory.",
          "onchain_metric", now, null, { network: "Base", token_contract: token, staking_contract: staking, decimals },
          { balance_raw: balanceHex }));
        sources.push("Base JSON-RPC · VVV contract and staking contract");
      } catch (e) { warnings.push("VVV on-chain supply/staking: " + String((e as Error).message || e)); }
    }

    // Client-rendered Render/Venice dashboard HTML is not parsed as numeric evidence.
    // Transaction-level collectors below replace the brittle server-rendered page-text scrapers.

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


    let timestampRepairsWritten = 0;
    const blockTimeCache = new Map<string, string>();
    // Repair historical VVV event timestamps from Base block headers; safe to rerun because event upserts are idempotent.
    if (verified.has("vvv")) {
      try {
        const rpcUrls = ["https://rpc.nodeflare.app/base/public", "https://base.api.onfinality.io/public", "https://base.nodely.dev", "https://mainnet.base.org"];
        const existing = await dbRead("atlas_token_economic_events?select=asset_id,mechanism_id,chain,event_type,tx_hash,event_index,block_height,observed_at,amount,unit,source,source_url,evidence_grade,methodology,coverage,payload&asset_id=eq.vvv&chain=eq.Base&order=block_height.desc&limit=2000");
        const needsRepair = (existing || []).filter((row: any) => !row.payload?.block_timestamp);
        if (needsRepair.length) {
          const uniqueBlocks = [...new Set(needsRepair.map((row: any) => "0x" + Number(row.block_height).toString(16)))].sort((a, b) => Number(BigInt(a)) - Number(BigInt(b)));
          const blockNumbers = [...uniqueBlocks.slice(0, 50), ...uniqueBlocks.slice(-50)];
          const blockTimes = await fetchBlockTimes(blockNumbers, rpcUrls);
          for (const [hex, time] of blockTimes) blockTimeCache.set(hex, time);
          const repaired = needsRepair.map((row: any) => {
            const hex = "0x" + Number(row.block_height).toString(16), blockTime = blockTimes.get(hex.toLowerCase());
            return blockTime ? { ...row, observed_at: blockTime, payload: { ...(row.payload || {}), block_timestamp: blockTime, collected_at: row.payload?.collected_at || now } } : null;
          }).filter(Boolean);
          if (repaired.length) timestampRepairsWritten = await dbUpsertEvents(repaired as Record<string, unknown>[]);
        }
      } catch (e) { warnings.push("VVV timestamp repair: " + String((e as Error).message || e)); }
    }

    // VVV burn event history: verified ERC-20 Transfer events sent to the zero address.
    if (verified.has("vvv")) {
      try {
        const token = "0xacfe6019ed1a7dc6f7b508c02d1b04ec88cc21bf", staking = "0x321b7ff75154472b18edb199033ff4d116f340ff", baseUrl = "https://rpc.nodeflare.app/base/public";
        const transferTopic = "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";
        const zeroTopic = "0x0000000000000000000000000000000000000000000000000000000000000000";
        const emissionTopic = "0xffcc630bf88a67ba7c8b27440787c31777ae923aee1e9bbd0127feea56da2cd0";
        const latestBlock = Number(BigInt(await rpcCallFallback([baseUrl, "https://base.api.onfinality.io/public", "https://base.nodely.dev", "https://mainnet.base.org"], "eth_blockNumber", [])));
        const state = await readSyncState("vvv-burns-backfill");
        const startBlock = state?.last_block !== null && state?.last_block !== undefined ? Number(state.last_block) + 1 : 53000000;
        const lastBackfillAt = Date.parse(state?.metadata?.last_backfill_at || "1970-01-01T00:00:00Z");
        const backfillDue = !Number.isFinite(lastBackfillAt) || Date.parse(now) - lastBackfillAt >= 15 * 60 * 1000;
        const backfillEnd = Math.min(latestBlock, startBlock + 9999), liveStart = Math.max(53000000, latestBlock - 999);
        const ranges: number[][] = [];
        if (backfillDue && startBlock <= backfillEnd) ranges.push([startBlock, backfillEnd]);
        ranges.push([liveStart, latestBlock]);
        const seenLogs = new Map<string, any>();
        for (const [from, to] of ranges) {
          const [burnLogs, mintLogs, emissionLogs] = await Promise.all([
            rpcCallFallback([baseUrl, "https://base.api.onfinality.io/public", "https://base.nodely.dev", "https://mainnet.base.org"], "eth_getLogs", [{ address: token, fromBlock: "0x" + from.toString(16), toBlock: "0x" + to.toString(16), topics: [transferTopic, null, zeroTopic] }]),
            rpcCallFallback([baseUrl, "https://base.api.onfinality.io/public", "https://base.nodely.dev", "https://mainnet.base.org"], "eth_getLogs", [{ address: token, fromBlock: "0x" + from.toString(16), toBlock: "0x" + to.toString(16), topics: [transferTopic, zeroTopic] }]),
            rpcCallFallback([baseUrl, "https://base.api.onfinality.io/public", "https://base.nodely.dev", "https://mainnet.base.org"], "eth_getLogs", [{ address: staking, fromBlock: "0x" + from.toString(16), toBlock: "0x" + to.toString(16), topics: [emissionTopic] }])
          ]);
          for (const log of [...(burnLogs || []), ...(mintLogs || []), ...(emissionLogs || [])]) seenLogs.set(log.transactionHash + "|" + parseInt(log.logIndex, 16), log);
        }
        const logs = [...seenLogs.values()], blockNums = [...new Set(logs.map((x: any) => String(x.blockNumber).toLowerCase()))];
        const blockTimes = blockTimeCache;
        for (const log of logs) {
          if (String(log.topics?.[0] || "").toLowerCase() === emissionTopic) {
            const rateRaw = BigInt(log.data || "0x0");
            addEvent({ asset_id: "vvv", mechanism_id: "vvv-staking-emissions", chain: "Base", event_type: "staking_change",
              tx_hash: log.transactionHash, event_index: parseInt(log.logIndex, 16), block_height: Number(BigInt(log.blockNumber)),
              observed_at: blockTimes.get(String(log.blockNumber).toLowerCase()) || now, amount: formatUnitsExact(rateRaw, 18), unit: "VVV/s",
              source: "Base JSON-RPC · VVV EmissionRateUpdated event", source_url: "https://venice.ai/faqs/all", evidence_grade: "high",
              methodology: "Verified EmissionRateUpdated event from the documented VVV staking contract. The value is the new nominal VVV-per-second issuance rate; it is not realized minting, protocol revenue, or holder cashflow.",
              coverage: { network: "Base", staking_contract: staking, event_signature: emissionTopic, rate_unit: "VVV/s", history_start_block: 53000000 },
              payload: { raw_emission_rate_per_second: log.data, block_hash: log.blockHash, block_timestamp: blockTimes.get(String(log.blockNumber).toLowerCase()) || null, collected_at: now } });
            continue;
          }
          const from = "0x" + String(log.topics?.[1] || "").slice(-40), to = "0x" + String(log.topics?.[2] || "").slice(-40), raw = BigInt(log.data || "0x0");
          const isBurn = to.toLowerCase() === "0x0000000000000000000000000000000000000000" && from.toLowerCase() !== "0x0000000000000000000000000000000000000000";
          const isMint = from.toLowerCase() === "0x0000000000000000000000000000000000000000" && to.toLowerCase() !== "0x0000000000000000000000000000000000000000";
          if ((!isBurn && !isMint) || raw <= 0n) continue;
          const eventType = isBurn ? "burn" : "mint";
          const mechanismId = isBurn ? "vvv-platform-buy-burn" : "vvv-staking-emissions";
          addEvent({ asset_id: "vvv", mechanism_id: mechanismId, chain: "Base", event_type: eventType,
            tx_hash: log.transactionHash, event_index: parseInt(log.logIndex, 16), block_height: Number(BigInt(log.blockNumber)),
            observed_at: blockTimes.get(log.blockNumber) || now, amount: formatUnitsExact(raw, 18), unit: "VVV",
            source: "Base JSON-RPC · VVV ERC-20 supply event", source_url: "https://venice.ai/token/burns", evidence_grade: "high",
            methodology: isBurn
              ? "Verified VVV ERC-20 Transfer event with recipient equal to the zero address. Venice documents these zero-address transfers as burns; they are burn-sink transfers, not holder cashflow. The token contract totalSupply counter is not decremented by the transfer, so track zero-address balance separately from issued supply."
              : "Verified VVV ERC-20 Transfer event from the zero address. This is direct token issuance; it is not protocol revenue or a cash distribution to holders.",
            coverage: { network: "Base", token_contract: token, event_signature: transferTopic, history_start_block: 53000000,
              supply_effect: isBurn ? "zero_address_burn_sink_transfer" : "mint", zero_address: "0x0000000000000000000000000000000000000000" },
            payload: { from, to, raw_amount: log.data, block_hash: log.blockHash, block_timestamp: blockTimes.get(String(log.blockNumber).toLowerCase()) || null, collected_at: now } });
        }
        if (backfillDue && startBlock <= backfillEnd) await saveSyncState({ collector_key: "vvv-burns-backfill", asset_id: "vvv", last_block: backfillEnd,
          cursor_value: null, updated_at: now, metadata: { start_block: 53000000, last_range_from: startBlock, last_range_to: backfillEnd,
            last_backfill_at: now, latest_block_seen: latestBlock, backfill_complete: backfillEnd >= latestBlock } });
        else if (state) await saveSyncState({ collector_key: "vvv-burns-backfill", asset_id: "vvv", last_block: state.last_block,
          cursor_value: null, updated_at: now, metadata: { ...(state.metadata || {}), latest_block_seen: latestBlock } });
        else await saveSyncState({ collector_key: "vvv-burns-backfill", asset_id: "vvv", last_block: 53000000,
          cursor_value: null, updated_at: now, metadata: { start_block: 53000000, latest_block_seen: latestBlock, backfill_complete: false } });
        sources.push("Base VVV Transfer-to-zero event history");
      } catch (e) { warnings.push("VVV burn event history: " + String((e as Error).message || e)); }
    }

    // Render Foundation-linked multi-sig ATA history. These are net token-account movements,
    // deliberately typed as transfers, never as burns without a verifiable supply-destruction instruction.
    if (verified.has("render")) {
      try {
        const account = "GqE7wcwRw86xxMz4pNq5cV3BkM64h3bvajQRQbigYqTX", mint = "rndrizKT3MK1iimdxRdWabcF7Zg7AR5T4nud4EkHBof";
        const state = await readSyncState("render-burn-ata-history"), complete = Boolean(state?.metadata?.backfill_complete);
        const params: any = { limit: 10, commitment: "finalized" };
        if (!complete && state?.cursor_value) params.before = state.cursor_value;
        const signatures = await rpcCall("https://api.mainnet-beta.solana.com", "getSignaturesForAddress", [account, params]);
        const txs = await Promise.all((signatures || []).map(async (sig: any) => {
          try { return await rpcCall("https://api.mainnet-beta.solana.com", "getTransaction", [sig.signature, { encoding: "jsonParsed", commitment: "finalized", maxSupportedTransactionVersion: 1 }]); } catch { return null; }
        }));
        for (let i = 0; i < (signatures || []).length; i++) {
          const sig = signatures[i], tx = txs[i]; if (!tx?.meta || tx.meta.err) continue;
          const keys = tx.transaction?.message?.accountKeys || [];
          const accountIndex = keys.findIndex((k: any) => (typeof k === "string" ? k : k.pubkey) === account);
          if (accountIndex < 0) continue;
          const pre = (tx.meta.preTokenBalances || []).find((x: any) => x.accountIndex === accountIndex && x.mint === mint);
          const post = (tx.meta.postTokenBalances || []).find((x: any) => x.accountIndex === accountIndex && x.mint === mint);
          const preAmount = BigInt(pre?.uiTokenAmount?.amount || "0"), postAmount = BigInt(post?.uiTokenAmount?.amount || "0"), delta = postAmount - preAmount;
          if (delta === 0n) continue;
          const outer = tx.transaction?.message?.instructions || [];
          const inner = (tx.meta.innerInstructions || []).flatMap((x: any) => x.instructions || []);
          const burnIx = [...outer, ...inner].find((ix: any) => {
            const parsed = ix.parsed, info = parsed?.info || {};
            return delta < 0n && /burn/i.test(String(parsed?.type || "")) &&
              info.account === account && info.mint === mint;
          });
          const burnRaw = burnIx?.parsed?.info?.amount || burnIx?.parsed?.info?.tokenAmount?.amount;
          const isVerifiedBurn = Boolean(burnIx);
          const eventAmount = isVerifiedBurn && burnRaw ? BigInt(burnRaw) : (delta < 0n ? -delta : delta);
          addEvent({ asset_id: "render", mechanism_id: "render-bme-buy-burn", chain: "Solana", event_type: isVerifiedBurn ? "burn" : "transfer",
            tx_hash: sig.signature, event_index: 0, block_height: Number(sig.slot),
            observed_at: tx.blockTime ? new Date(Number(tx.blockTime) * 1000).toISOString() : now,
            amount: formatUnitsExact(eventAmount, 8), unit: "RENDER",
            source: "Solana JSON-RPC · Foundation-linked burn multi-sig ATA", source_url: "https://api.mainnet-beta.solana.com",
            evidence_grade: isVerifiedBurn ? "high" : "medium",
            methodology: isVerifiedBurn
              ? "Parsed SPL Token Burn/BurnChecked instruction for the official Foundation-linked burn ATA and RENDER mint. This proves supply reduction for this transaction, but does not establish that every Render burn pipeline or dispersed burn is covered."
              : "Net RENDER token-balance change for the Foundation-linked multi-sig ATA. Positive values are inflows and negative values are outflows. This is account-flow evidence, not proof that the tokens were permanently burned.",
            coverage: { network: "Solana", token_mint: mint, token_account: account, direction: delta > 0n ? "inflow" : "outflow",
              interpretation: isVerifiedBurn ? "verified_spl_burn_instruction" : "account_movement_not_verified_burn" },
            payload: { pre_amount_raw: preAmount.toString(), post_amount_raw: postAmount.toString(), delta_raw: delta.toString(),
              burn_instruction_type: burnIx?.parsed?.type || null, burn_instruction_info: burnIx?.parsed?.info || null } });
        }
        let nextCursor = state?.cursor_value || null, backfillComplete = complete;
        if (!complete && (signatures || []).length) nextCursor = signatures[signatures.length - 1].signature;
        if (!complete && (signatures || []).length < 10) backfillComplete = true;
        await saveSyncState({ collector_key: "render-burn-ata-history", asset_id: "render", cursor_value: backfillComplete ? null : nextCursor,
          last_block: signatures?.[0]?.slot || state?.last_block || null, updated_at: now,
          metadata: { backfill_complete: backfillComplete, page_size: 10, last_page_count: (signatures || []).length, account, mint } });
        sources.push("Solana Render multi-sig ATA movement history");
      } catch (e) { warnings.push("Render ATA event history: " + String((e as Error).message || e)); }
    }

    const written = await dbWrite(rows);
    const eventsWritten = (await dbUpsertEvents([...eventMap.values()])) + timestampRepairsWritten;
    return new Response(JSON.stringify({ ok: true, observations_written: written, events_written: eventsWritten, timestamp_repairs_written: timestampRepairsWritten,
      events: [...eventMap.values()].map(x => ({ asset_id: x.asset_id, event_type: x.event_type, amount: x.amount, unit: x.unit, tx_hash: x.tx_hash })),
      observations: rows.map(x => ({ asset_id: x.asset_id, metric: x.metric, value: x.value, unit: x.unit, evidence_grade: x.evidence_grade })),
      sources, warnings, scheduled_interval_hours: 12, event_sync_interval_minutes: 5, generated_at: now }), { headers: { "Content-Type": "application/json" } });
  } catch (e) {
    return new Response(JSON.stringify({ ok: false, error: String((e as Error).message || e) }), { status: 502, headers: { "Content-Type": "application/json" } });
  }
});
