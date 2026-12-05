const CIKS = [
  ["Microsoft","0000789019"],["Alphabet","0001652044"],
  ["Amazon","0001018724"],["Meta","0001326801"]
];
const UA = process.env.SEC_USER_AGENT;
const timeout = (ms=8000) => AbortSignal.timeout(ms);
async function get(url, headers={}) {
  const r = await fetch(url,{headers,signal:timeout()});
  if(!r.ok) throw new Error(`HTTP ${r.status} from ${new URL(url).hostname}`);
  return r;
}
function csvRows(s) {
  return s.trim().split(/\r?\n/).slice(1).map(x=>x.split(",")).filter(x=>x.length>=2 && x[1] && x[1]!==".");
}
function add(rows,source,metric,value,unit,payload={},observedAt=new Date().toISOString()) {
  if(value===null || value===undefined || !Number.isFinite(Number(value))) return;
  rows.push({source,metric,observed_at:observedAt,value:Number(value),unit,payload});
}
async function credit(rows) {
  const ids=["BAMLH0A0HYM2","BAMLC0A0CM"];
  await Promise.all(ids.map(async id=>{
    const since=new Date(Date.now()-90*86400000).toISOString().slice(0,10);
    const res=await get(`https://fred.stlouisfed.org/graph/fredgraph.csv?id=${id}&cosd=${since}`);
    const all=csvRows(await res.text()).slice(-30);
    for(const [date,value] of all) add(rows,"FRED",id,Number(value),"percentage_points",{date,series_id:id},new Date(date+"T00:00:00Z").toISOString());
  }));
}
async function stablecoins(rows) {
  const [hist,chains]=await Promise.all([
    get("https://stablecoins.llama.fi/stablecoincharts/all").then(r=>r.json()),
    get("https://stablecoins.llama.fi/stablecoinchains").then(r=>r.json())
  ]);
  const recent=(Array.isArray(hist)?hist:[]).slice(-30);
  for(const p of recent) {
    const v=p.totalCirculating||{};
    const usd=Number(v.peggedUSD);
    if(Number.isFinite(usd)) add(rows,"DefiLlama","stablecoin_supply_usd",usd,"USD",{date:new Date(Number(p.date)*1000).toISOString(),method:"USD-pegged circulating supply"},new Date(Number(p.date)*1000).toISOString());
  }
  for(const c of (Array.isArray(chains)?chains:[])) {
    const n=Number(c.totalCirculatingUSD);
    if(Number.isFinite(n)) { const slug=String(c.name||"unknown").toLowerCase().replace(/[^a-z0-9]+/g,"_"); add(rows,"DefiLlama","stablecoin_chain_supply_usd_"+slug,n,"USD",{chain:c.name}); }
  }
}
async function akash(rows) {
  const data=await get("https://console-api.akash.network/v1/providers").then(r=>r.json());
  const providers=Array.isArray(data)?data:(data.providers||[]);
  let online=0,gpuTotal=0,gpuActive=0,gpuAvailable=0;
  const models={};
  for(const p of providers) {
    if(p.isOnline) online++;
    const g=p.stats?.gpu||{};
    gpuTotal+=Number(g.total||0); gpuActive+=Number(g.active||0); gpuAvailable+=Number(g.available||0);
    for(const m of (p.gpuModels||[])) {
      const key=[m.vendor||"unknown",m.model||"unknown",m.ram||""].join(" ");
      models[key]=(models[key]||0)+1;
    }
  }
  add(rows,"Akash","online_providers",online,"providers",{provider_count:providers.length});
  add(rows,"Akash","gpu_capacity_total",gpuTotal,"GPU units",{gpu_active:gpuActive,gpu_available:gpuAvailable,models:Object.entries(models).sort((a,b)=>b[1]-a[1]).slice(0,20)});
  add(rows,"Akash","gpu_capacity_available",gpuAvailable,"GPU units",{gpu_total:gpuTotal,gpu_active:gpuActive});
  if(gpuTotal>0) add(rows,"Akash","gpu_capacity_utilization",100*gpuActive/gpuTotal,"percent",{gpu_active:gpuActive,gpu_available:gpuAvailable,gpu_total:gpuTotal,definition:"active / total indexed GPU units"});
}
function extractFact(facts,tags) {
  for(const tag of tags) {
    const fact=facts?.["us-gaap"]?.[tag];
    if(!fact) continue;
    const units=fact.units||{};
    for(const unit of Object.keys(units)) {
      const vals=units[unit].filter(x=>["10-Q","10-K"].includes(x.form) && x.filed && x.val!==undefined);
      vals.sort((a,b)=>b.filed.localeCompare(a.filed));
      if(vals.length) return {value:vals[0].val,unit,period:vals[0].end,filed:vals[0].filed,form:vals[0].form,tag};
    }
  }
  return null;
}
async function sec(rows) {
  if(!UA) return {skipped:"SEC_USER_AGENT is not configured; SEC asks automated clients to identify themselves."};
  await Promise.all(CIKS.map(async ([name,cik])=>{
    const facts=await get(`https://data.sec.gov/api/xbrl/companyfacts/CIK${cik}.json`,{"User-Agent":UA,"Accept-Encoding":"gzip, deflate"}).then(r=>r.json());
    const capex=extractFact(facts,["PaymentsToAcquirePropertyPlantAndEquipment","PaymentsToAcquireProductiveAssets"]);
    const rnd=extractFact(facts,["ResearchAndDevelopmentExpense"]);
    const revenue=extractFact(facts,["RevenueFromContractWithCustomerExcludingAssessedTax","Revenues"]);
    for(const [metric,x] of [["capex_cash",capex],["research_and_development",rnd],["revenue",revenue]]) {
      if(x) add(rows,"SEC",name.toLowerCase().replace(/[^a-z0-9]+/g,"_")+"_"+metric,x.value,x.unit,{company:name,cik,period:x.period,filed:x.filed,form:x.form,tag:x.tag},new Date(x.filed+"T00:00:00Z").toISOString());
    }
  }));
  return {companies:CIKS.length};
}

function median(values) { const a=values.filter(Number.isFinite).sort((x,y)=>x-y); if(!a.length)return null; const m=Math.floor(a.length/2); return a.length%2?a[m]:(a[m-1]+a[m])/2; }
async function gpuPrices(rows) {
  const data=await get("https://unitedcompute.ai/api/v1/offers?limit=500").then(r=>r.json());
  const offers=Array.isArray(data.offers)?data.offers:[];
  const groups=new Map();
  for(const o of offers) {
    const gpu=o.gpu_name||o.gpu_id||"unknown";
    if(!/H100|H200|B200|B300|A100|L40S|RTX 4090|RTX 5090|MI300X/i.test(gpu)) continue;
    const pricing=o.pricing||o.price_kind||"unknown";
    const count=Math.max(1,Number(o.gpu_count||1));
    const total=Number(o.price_per_hour);
    const perGpu=Number.isFinite(Number(o.price_per_gpu_hour))?Number(o.price_per_gpu_hour):(Number.isFinite(total)?total/count:NaN);
    if(!Number.isFinite(perGpu)) continue;
    const key=gpu+"|"+pricing;
    if(!groups.has(key)) groups.set(key,{gpu,pricing,prices:[],providers:new Set(),regions:new Set(),fresh:[],examples:[]});
    const g=groups.get(key); g.prices.push(perGpu);
    if(o.provider_name)g.providers.add(o.provider_name);
    for(const region of (o.regions||[])) if(region.location)g.regions.add(region.location);
    if(typeof o.fresh==="boolean")g.fresh.push(o.fresh);
    if(g.examples.length<4)g.examples.push({provider:o.provider_name||o.provider_id,price_per_gpu_hour:perGpu,region:o.regions?.[0]?.location||null,checked_at:o.checked_at||null});
  }
  for(const g of groups.values()) {
    const slug=(g.gpu+"_"+g.pricing).toLowerCase().replace(/[^a-z0-9]+/g,"_");
    add(rows,"UnitedCompute","gpu_price_usd_per_gpu_hour_"+slug,median(g.prices),"USD/GPU-hour",{
      gpu:g.gpu,pricing:g.pricing,offer_count:g.prices.length,provider_count:g.providers.size,
      providers:[...g.providers].slice(0,12),regions:[...g.regions].slice(0,12),
      fresh:g.fresh.length?g.fresh.every(Boolean):null,updated_at:data.updated_at||null,
      license:"CC BY 4.0",attribution:"United Compute"
    },data.updated_at||new Date().toISOString());
  }
  return {offers:offers.length,price_groups:groups.size,updated_at:data.updated_at||null};
}

const FUNDAMENTAL_PROTOCOLS = [
  {asset_id:"link",symbol:"LINK",name:"Chainlink",slug:"chainlink",relationship:"Chainlink project-level fees/revenue; do not assume all revenue accrues to LINK holders."},
  {asset_id:"near",symbol:"NEAR",name:"NEAR Protocol",slug:"near-protocol",relationship:"NEAR Protocol combined metrics; includes NEAR Intents and Near Perps. Review methodology before attributing to NEAR token."},
  {asset_id:"render",symbol:"RENDER",name:"Render Network BME",slug:"render-network-bme",relationship:"Current Solana RENDER Burn-Mint Equilibrium model; excludes legacy Ethereum RNDR. Includes OTOY service fees and on-chain burns as defined by DeFiLlama."},
  {asset_id:"vvv",symbol:"VVV",name:"Venice",slug:"venice",relationship:"Venice on-chain buy-and-burn only; excludes off-chain subscriptions, API and credit/DIEM revenue."}
];
async function defiFundamentals(rows) {
  const safeJson = async url => {
    try { return await get(url).then(r=>r.json()); }
    catch(e) { return {__error:String(e.message||e)}; }
  };
  const results = await Promise.all(FUNDAMENTAL_PROTOCOLS.map(async p => {
    const [protocol,fees,revenue,holders] = await Promise.all([
      safeJson("https://api.llama.fi/protocol/"+p.slug),
      safeJson("https://api.llama.fi/summary/fees/"+p.slug+"?dataType=dailyFees"),
      safeJson("https://api.llama.fi/summary/fees/"+p.slug+"?dataType=dailyRevenue"),
      safeJson("https://api.llama.fi/summary/fees/"+p.slug+"?dataType=dailyHoldersRevenue")
    ]);
    const observedAt = new Date().toISOString();
    const latestTvl = Array.isArray(protocol?.tvl) ? protocol.tvl.at(-1) : null;
    const tvl = Number(latestTvl?.totalLiquidityUSD);
    const metrics = [
      ["protocol_tvl_usd",Number.isFinite(tvl)?tvl:null,"USD","latest protocol TVL"],
      ["protocol_fees_24h_usd",Number(fees?.total24h),"USD","dailyFees / rolling 24h"],
      ["protocol_fees_7d_usd",Number(fees?.total7d),"USD","dailyFees / rolling 7d"],
      ["protocol_fees_30d_usd",Number(fees?.total30d),"USD","dailyFees / rolling 30d"],
      ["protocol_revenue_24h_usd",Number(revenue?.total24h),"USD","dailyRevenue / rolling 24h"],
      ["protocol_revenue_7d_usd",Number(revenue?.total7d),"USD","dailyRevenue / rolling 7d"],
      ["protocol_revenue_30d_usd",Number(revenue?.total30d),"USD","dailyRevenue / rolling 30d"],
      ["protocol_holders_revenue_24h_usd",Number(holders?.total24h),"USD","dailyHoldersRevenue / rolling 24h"],
      ["protocol_holders_revenue_7d_usd",Number(holders?.total7d),"USD","dailyHoldersRevenue / rolling 7d"],
      ["protocol_holders_revenue_30d_usd",Number(holders?.total30d),"USD","dailyHoldersRevenue / rolling 30d"]
    ];
    let written=0;
    for(const [metric,value,unit,window] of metrics) {
      if(value===null||!Number.isFinite(value)) continue;
      rows.push({
        asset_id:p.asset_id,source:"DefiLlama",metric,observed_at:observedAt,value,unit,
        source_url:metric==="protocol_tvl_usd"?"https://api.llama.fi/protocol/"+p.slug:"https://api.llama.fi/summary/fees/"+p.slug,
        methodology:"DeFiLlama public API. "+window+". Project-level metric, not proof of token-holder value capture. "+p.relationship,
        quality_grade:"medium",stale_after_seconds:172800,is_derived:false,
        coverage:{project:p.name,protocol_slug:p.slug,token_symbol:p.symbol,relationship:p.relationship,identity_status:"asset contract identity remains unverified"},
        payload:{project:p.name,protocol_slug:p.slug,window,defillama_methodology:metric.includes("fees")?fees?.methodology:metric.includes("holders_revenue")?holders?.methodology:revenue?.methodology,project_relationship:p.relationship}
      });
      written++;
    }
    const errors=[protocol,fees,revenue,holders].filter(x=>x?.__error).map(x=>x.__error);
    return {asset_id:p.asset_id,symbol:p.symbol,slug:p.slug,requests:4,rows_written:written,errors};
  }));
  return {protocols:FUNDAMENTAL_PROTOCOLS.length,requests:results.reduce((n,x)=>n+x.requests,0),rows_written:results.reduce((n,x)=>n+x.rows_written,0),results};
}

async function cryptoSpot(rows) {
  const base=process.env.SUPABASE_URL?.replace(/\/$/,"");
  const key=(process.env.SUPABASE_SERVICE_ROLE_KEY||process.env.SB_SECRET);
  const assetsUrl=new URL(base+"/rest/v1/atlas_assets");
  assetsUrl.searchParams.set("select","asset_id,symbol,name,identity_status");
  assetsUrl.searchParams.set("enabled","eq.true");
  const [ar,tr]=await Promise.all([
    fetch(assetsUrl,{headers:{apikey:key,Authorization:"Bearer "+key,Accept:"application/json"},signal:timeout()}),
    get("https://api.crypto.com/exchange/v1/public/get-tickers")
  ]);
  if(!ar.ok) throw new Error("Asset registry read failed: HTTP "+ar.status);
  const assets=await ar.json(),body=await tr.json();
  if(Number(body.code)!==0||!Array.isArray(body.result?.data)) throw new Error("Crypto.com ticker response was invalid");
  const tickers=body.result.data,now=Date.now(),matched=[],unmatched=[];
  for(const asset of assets) {
    const symbol=String(asset.symbol||"").toUpperCase();
    const quote=tickers.find(x=>x.i===symbol+"_USDT")||tickers.find(x=>x.i===symbol+"_USD");
    if(!quote){unmatched.push(symbol);continue;}
    const t=Number(quote.t),observedAt=t>0?new Date(t).toISOString():null;
    const rawAge=t>0?now-t:null;
    const age=rawAge!==null&&rawAge>=-30000?Math.max(0,rawAge)/1000:Infinity;
    const price=Number(quote.a),bid=Number(quote.b),ask=Number(quote.k);
    if(!observedAt||!Number.isFinite(price)||price<=0){unmatched.push(symbol);continue;}
    const unit=quote.i.endsWith("_USDT")?"USDT":"USD";
    const common={asset_id:asset.asset_id,source:"Crypto.com",observed_at:observedAt,
      source_url:"https://exchange-developer.crypto.com/exchange/v1/docs/api/rest-single-page/",
      methodology:"Single-venue public spot ticker. Matched by exact exchange instrument symbol only; this does not verify token contract identity or represent consolidated market liquidity.",
      coverage:{venue:"Crypto.com Exchange",instrument:quote.i,identity_status:asset.identity_status,market_type:"spot"},
      quality_grade:age<=900?"medium":"low",stale_after_seconds:900,is_derived:false};
    const push=(metric,value,u,payload={})=>{
      if(value===null||value===undefined||!Number.isFinite(Number(value)))return;
      rows.push({...common,metric,value:Number(value),unit:u,payload:{...common.coverage,...payload}});
    };
    push("spot_price",price,unit,{last_trade_at:observedAt,age_seconds:Math.round(age)});
    push("spot_bid",Number.isFinite(bid)&&bid>0?bid:null,unit);
    push("spot_ask",Number.isFinite(ask)&&ask>0?ask:null,unit);
    push("spot_volume_24h_usd",quote.vv===null||quote.vv===undefined?null:Number(quote.vv),"USD");
    push("spot_change_24h_pct",quote.c===null||quote.c===undefined?null:Number(quote.c)*100,"percent");
    if(Number.isFinite(bid)&&bid>0&&Number.isFinite(ask)&&ask>0&&ask>=bid)
      push("spot_spread_bps",(ask-bid)/((ask+bid)/2)*10000,"basis_points",{derived_from:"best_bid_and_ask"});
    matched.push(symbol);
  }
  return {assets:assets.length,matched:matched.length,unmatched,matched_symbols:matched,venue:"Crypto.com",max_age_seconds:900};
}

async function store(rows) {
  const base=process.env.SUPABASE_URL?.replace(/\/$/,"");
  const key=(process.env.SUPABASE_SERVICE_ROLE_KEY||process.env.SB_SECRET);
  if(!base||!key) throw new Error("Supabase is not configured (SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY).");
  for(let i=0;i<rows.length;i+=100) {
    const r=await fetch(base+"/rest/v1/atlas_observations?on_conflict=asset_id,source,metric,observed_at",{
      method:"POST",headers:{apikey:key,Authorization:"Bearer "+key,"Content-Type":"application/json",Prefer:"resolution=merge-duplicates,return=minimal"},
      body:JSON.stringify(rows.slice(i,i+100)),signal:timeout()
    });
    if(!r.ok) throw new Error("Supabase insert failed: HTTP "+r.status+" "+(await r.text()).slice(0,300));
  }
}
async function recordProviderRuns(status,rows,startedAt) {
  const base=process.env.SUPABASE_URL?.replace(/\/$/,"");
  const key=(process.env.SUPABASE_SERVICE_ROLE_KEY||process.env.SB_SECRET);
  const providers={credit:["FRED",2],stablecoins:["DefiLlama",2],fundamentals:["DefiLlama",FUNDAMENTAL_PROTOCOLS.length*4],akash:["Akash",1],gpu_prices:["UnitedCompute",1],sec:["SEC",CIKS.length],crypto_spot:["Crypto.com",2]};
  const finishedAt=new Date().toISOString();
  const records=Object.entries(providers).map(([job,[provider,requests]])=>{
    const result=status[job];
    const error=result?.error||null;
    const skipped=Boolean(result?.skipped);
    const state=error?(String(error).includes("429")?"rate_limited":"failed"):(skipped?"skipped":"success");
    return {provider,job_name:job,started_at:startedAt,finished_at:finishedAt,status:state,
      requests_made:requests,rows_written:rows.filter(x=>x.source===provider && (job==="fundamentals"?String(x.metric).startsWith("protocol_"):job==="stablecoins"?String(x.metric).startsWith("stablecoin_"):true)).length,
      http_429_count:state==="rate_limited"?1:0,retry_count:0,error_summary:error,
      metadata:{result:result||null}};
  });
  const r=await fetch(base+"/rest/v1/atlas_provider_runs",{method:"POST",
    headers:{apikey:key,Authorization:"Bearer "+key,"Content-Type":"application/json",Prefer:"return=minimal"},
    body:JSON.stringify(records),signal:timeout()});
  if(!r.ok) throw new Error("Provider run log failed: HTTP "+r.status+" "+(await r.text()).slice(0,200));
  return records.length;
}

module.exports=async function handler(req,res) {
  if(req.method!=="GET"&&req.method!=="POST") return res.status(405).json({error:"Method not allowed"});
  const secret=process.env.CRON_SECRET;
  if(!secret) return res.status(503).json({error:"CRON_SECRET is not configured"});
  if(req.headers.authorization!=="Bearer "+secret) return res.status(401).json({error:"Unauthorized"});
  if(!process.env.SUPABASE_URL||!(process.env.SUPABASE_SERVICE_ROLE_KEY||process.env.SB_SECRET)) return res.status(503).json({error:"Supabase is not configured"});
  const rows=[],status={},startedAt=new Date().toISOString();
  const jobs=[["credit",()=>credit(rows)],["stablecoins",()=>stablecoins(rows)],["fundamentals",()=>defiFundamentals(rows)],["akash",()=>akash(rows)],["gpu_prices",()=>gpuPrices(rows)],["sec",()=>sec(rows)],["crypto_spot",()=>cryptoSpot(rows)]];
  await Promise.all(jobs.map(async ([name,fn])=>{
    try { status[name]=await fn()||"ok"; }
    catch(e) { status[name]={error:String(e.message||e)}; }
  }));
  if(!rows.length) { try { await recordProviderRuns(status,rows,startedAt); } catch(e) {} return res.status(502).json({ok:false,status,stored:0}); }
  try { await store(rows); }
  catch(e) { return res.status(502).json({ok:false,status,stored:0,error:e.message}); }
  let providerRunsLogged=0,providerRunLogError=null;
  try { providerRunsLogged=await recordProviderRuns(status,rows,startedAt); }
  catch(e) { providerRunLogError=e.message; }
  return res.status(200).json({ok:true,stored:rows.length,status,provider_runs_logged:providerRunsLogged,provider_run_log_error:providerRunLogError,retention_days:90,api_calls_budget:"2 FRED + 2 stablecoin DefiLlama + 16 DeFiLlama protocol fundamentals + 1 Akash + 1 United Compute + up to 4 SEC + 2 Crypto.com requests per daily run"});
};
