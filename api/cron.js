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
    const res=await get(`https://fred.stlouisfed.org/graph/fredgraph.csv?id=${id}`);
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
async function store(rows) {
  const base=process.env.SUPABASE_URL?.replace(/\/$/,"");
  const key=process.env.SUPABASE_SERVICE_ROLE_KEY;
  if(!base||!key) throw new Error("Supabase is not configured (SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY).");
  for(let i=0;i<rows.length;i+=100) {
    const r=await fetch(base+"/rest/v1/atlas_observations?on_conflict=source,metric,observed_at",{
      method:"POST",headers:{apikey:key,Authorization:"Bearer "+key,"Content-Type":"application/json",Prefer:"resolution=merge-duplicates,return=minimal"},
      body:JSON.stringify(rows.slice(i,i+100)),signal:timeout()
    });
    if(!r.ok) throw new Error("Supabase insert failed: HTTP "+r.status+" "+(await r.text()).slice(0,300));
  }
}
module.exports=async function handler(req,res) {
  if(req.method!=="GET"&&req.method!=="POST") return res.status(405).json({error:"Method not allowed"});
  const secret=process.env.CRON_SECRET;
  if(!secret) return res.status(503).json({error:"CRON_SECRET is not configured"});
  if(req.headers.authorization!=="Bearer "+secret) return res.status(401).json({error:"Unauthorized"});
  if(!process.env.SUPABASE_URL||!process.env.SUPABASE_SERVICE_ROLE_KEY) return res.status(503).json({error:"Supabase is not configured"});
  const rows=[],status={};
  const jobs=[["credit",()=>credit(rows)],["stablecoins",()=>stablecoins(rows)],["akash",()=>akash(rows)],["sec",()=>sec(rows)]];
  await Promise.all(jobs.map(async ([name,fn])=>{
    try { status[name]=await fn()||"ok"; }
    catch(e) { status[name]={error:String(e.message||e)}; }
  }));
  if(!rows.length) return res.status(502).json({ok:false,status,stored:0});
  try { await store(rows); }
  catch(e) { return res.status(502).json({ok:false,status,stored:0,error:e.message}); }
  return res.status(200).json({ok:true,stored:rows.length,status,retention_days:90,api_calls_budget:"2 FRED + 2 DefiLlama + 1 Akash + up to 4 SEC requests per weekly run"});
};
