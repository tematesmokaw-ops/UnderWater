// ATLAS decision terminal: deterministic research triage, never an order router.
const timeout=()=>AbortSignal.timeout(6000);
const CACHE_SECONDS=120;
const now=()=>Date.now();
function send(res,status,body){return res.status(status).json(body);}
const FACTOR_WEIGHTS={market:18,adoption:18,economics:18,supply:12,security:12,development:8,derivatives:6,macro:4,catalysts:4};
const DEFAULT_FRESHNESS_SECONDS={market:900,adoption:172800,economics:604800,supply:2592000,security:2592000,development:1209600,derivatives:900,macro:604800,catalysts:172800};
function groupMetric(metric){
  const m=String(metric||"").toLowerCase();
  if(/price|market_cap|volume|spread|depth|liquidity|order_book/.test(m)) return "market";
  if(/active_wallet|active_address|transaction|user|holder|retention|cohort/.test(m)) return "adoption";
  if(/fee|revenue|tvl|protocol_volume|stablecoin|token_capture|buyback|staking_reward/.test(m)) return "economics";
  if(/commit|contributor|release|github|developer|integration|sdk/.test(m)) return "development";
  if(/unlock|circulating_supply|emission|supply|vesting|fdv/.test(m)) return "supply";
  if(/audit|exploit|admin|security|governance|contract_verified|multisig/.test(m)) return "security";
  if(/funding|open_interest|liquidation|basis|long_short/.test(m)) return "derivatives";
  if(/yield|treasury|credit|real_rate|dxy|fomc|macro|etf_flow|btc_dominance|credit_spread/.test(m)) return "macro";
  if(/news|sentiment|social|mentions|catalyst|headline|event_risk/.test(m)) return "catalysts";
  return null;
}
function decide(asset, observations, timestamp){
  const reasons=[], groups=new Set(), sources=new Set(), latestByFactor={};
  const identityBlocked=asset.identity_gate===true || asset.identity_status==="blocked";
  for(const o of observations){
    const t=Date.parse(o.observed_at||"");
    if(!Number.isFinite(t)) continue;
    const g=groupMetric(o.metric);
    if(!g) continue;
    if(!latestByFactor[g]||t>latestByFactor[g].time) latestByFactor[g]={time:t,source:o.source,metric:o.metric,stale_after_seconds:o.stale_after_seconds,quality_grade:o.quality_grade};
    if(o.source)sources.add(o.source);
  }
  let coverage=0,staleFactors=[],freshFactors=[];
  for(const [factor,weight] of Object.entries(FACTOR_WEIGHTS)){
    const item=latestByFactor[factor];
    const maxAge=item?.stale_after_seconds||DEFAULT_FRESHNESS_SECONDS[factor];
    const age=item?(timestamp-item.time)/1000:null;
    const qualityUsable=item&&["high","medium"].includes(String(item.quality_grade||"").toLowerCase());
    const fresh=item&&qualityUsable&&age>=0&&age<=maxAge;
    if(fresh){groups.add(factor);coverage+=weight;freshFactors.push(factor);}
    else if(item)staleFactors.push({factor,age_seconds:Number.isFinite(age)?Math.round(age):null,max_age_seconds:maxAge,quality_grade:item.quality_grade||"ungraded"});
  }
  const marketFresh=groups.has("market");
  const securityFresh=groups.has("security");
  const newest=Object.values(latestByFactor).reduce((m,x)=>Math.max(m,x.time),0);
  const ageHours=newest?(timestamp-newest)/3600000:null;
  if(identityBlocked) reasons.push("Token identity is explicitly blocked; hard stop.");
  else if(asset.identity_status!=="verified") reasons.push("Canonical token/contract verification is incomplete; research-only.");
  if(!marketFresh) reasons.push("No fresh asset-level market quote within the market freshness limit.");
  if(groups.size<4) reasons.push("Insufficient independent fresh evidence categories; minimum four required.");
  if(!securityFresh) reasons.push("Security and governance evidence is missing or stale.");
  if(staleFactors.length) reasons.push("One or more evidence categories are stale; see factor freshness details.");
  const coveragePct=Number(coverage.toFixed(1));
  let status="INSUFFICIENT EVIDENCE",action="HOLD / OBSERVE";
  if(identityBlocked){status="HARD STOP";action="BLOCK";}
  else if(marketFresh&&securityFresh&&groups.size>=4){
    status="RESEARCH QUALIFIED";
    action=asset.identity_status==="verified"?"ELIGIBLE FOR PAPER REVIEW":"RESEARCH ONLY · VERIFY IDENTITY";
    reasons.push("Evidence coverage passed the minimum research gate; this is not a return forecast or a live trade instruction.");
  }
  return {
    asset_id:asset.asset_id,symbol:asset.symbol,name:asset.name,tier:asset.research_tier,
    status,action,confidence:Number((coveragePct/100).toFixed(2)),evidence_coverage_pct:coveragePct,
    factor_weights:FACTOR_WEIGHTS,fresh_factors:freshFactors,stale_factors:staleFactors,
    evidence_categories:[...groups],source_count:sources.size,
    latest_observation_at:newest?new Date(newest).toISOString():null,
    evidence_age_hours:ageHours===null?null:Number(ageHours.toFixed(1)),reasons,
    score_type:"EVIDENCE_COVERAGE_NOT_RETURN_PROBABILITY",
    execution_mode:"PAPER_ONLY",live_execution_enabled:false
  };
}
function getLiveMarketObservations(assets,tickers) {
  const now=Date.now(),out=[],unavailable=[];
  for(const asset of assets) {
    const symbol=String(asset.symbol||"").toUpperCase();
    const q=tickers.find(x=>x.i===symbol+"_USDT")||tickers.find(x=>x.i===symbol+"_USD");
    if(!q){unavailable.push(symbol);continue;}
    const t=Number(q.t),age=t>0?now-t:Infinity;
    if(!Number.isFinite(age)||age< -30000||age>900000){unavailable.push(symbol);continue;}
    const price=q.a===null||q.a===undefined?null:Number(q.a);
    if(!Number.isFinite(price)||price<=0){unavailable.push(symbol);continue;}
    const observed_at=new Date(t).toISOString(),unit=q.i.endsWith("_USDT")?"USDT":"USD";
    const add=(metric,value,u,derived=false)=>{
      if(value===null||value===undefined||!Number.isFinite(Number(value)))return;
      out.push({asset_id:asset.asset_id,source:"Crypto.com",metric,observed_at,value:Number(value),unit:u,
        quality_grade:"medium",stale_after_seconds:900,is_derived:derived});
    };
    add("spot_price",price,unit);
    add("spot_bid",q.b===null||q.b===undefined?null:Number(q.b),unit);
    add("spot_ask",q.k===null||q.k===undefined?null:Number(q.k),unit);
    add("spot_volume_24h_usd",q.vv===null||q.vv===undefined?null:Number(q.vv),"USD");
    if(Number.isFinite(Number(q.b))&&Number(q.b)>0&&Number.isFinite(Number(q.k))&&Number(q.k)>0)
      add("spot_spread_bps",(Number(q.k)-Number(q.b))/((Number(q.k)+Number(q.b))/2)*10000,"basis_points",true);
  }
  return {observations:out,unavailable,source:"Crypto.com",retrieved_at:new Date(now).toISOString()};
}
module.exports=async function handler(req,res){
  if(req.method!=="GET") return send(res,405,{error:"Method not allowed"});
  res.setHeader("Cache-Control","s-maxage=120, stale-while-revalidate=300");
  const base=process.env.SUPABASE_URL?.replace(/\/$/,""),key=(process.env.SUPABASE_SERVICE_ROLE_KEY||process.env.SB_SECRET);
  if(!base||!key) return send(res,503,{configured:false,error:"Research database credentials are not configured",decisions:[]});
  try{
    const headers={apikey:key,Authorization:"Bearer "+key,Accept:"application/json"};
    const assetsUrl=new URL(base+"/rest/v1/atlas_assets");
    assetsUrl.searchParams.set("select","asset_id,symbol,name,research_tier,identity_status,identity_gate,enabled");
    assetsUrl.searchParams.set("enabled","eq.true");
    assetsUrl.searchParams.set("order","research_tier.asc,symbol.asc");
    const obsUrl=new URL(base+"/rest/v1/atlas_observations");
    obsUrl.searchParams.set("select","asset_id,source,metric,observed_at,value,unit,quality_grade,stale_after_seconds");
    obsUrl.searchParams.set("observed_at","gte."+new Date(now()-30*86400000).toISOString());
    obsUrl.searchParams.set("order","observed_at.desc");
    obsUrl.searchParams.set("limit","2000");
    // Two bounded, batched reads; no per-token RPC calls.
    const [ar,or,tr]=await Promise.all([
      fetch(assetsUrl,{headers,signal:timeout()}),
      fetch(obsUrl,{headers,signal:timeout()}),
      fetch("https://api.crypto.com/exchange/v1/public/get-tickers",{headers:{Accept:"application/json"},signal:timeout()}).catch(()=>null)
    ]);
    if(ar.status===429||or.status===429){
      const retry=ar.status===429?ar.headers.get("retry-after"):or.headers.get("retry-after");
      if(retry)res.setHeader("Retry-After",retry);
      return send(res,429,{error:"Database rate limit reached; wait before retrying.",decisions:[]});
    }
    if(!ar.ok||!or.ok) return send(res,502,{error:"Research read failed",upstream_statuses:[ar.status,or.status],decisions:[]});
    const [assets,observations]=await Promise.all([ar.json(),or.json()]);
    let liveMarket;
    if(!tr||!tr.ok) liveMarket={observations:[],unavailable:assets.map(a=>a.symbol),source:"Crypto.com",error:"Public ticker feed unavailable"};
    else {
      const tickerBody=await tr.json();
      liveMarket=Number(tickerBody.code)===0&&Array.isArray(tickerBody.result?.data)
        ?getLiveMarketObservations(assets,tickerBody.result.data)
        :{observations:[],unavailable:assets.map(a=>a.symbol),source:"Crypto.com",error:"Invalid public ticker response"};
    }
    const byAsset=new Map();
    for(const o of [...observations,...liveMarket.observations]){if(!o.asset_id)continue;if(!byAsset.has(o.asset_id))byAsset.set(o.asset_id,[]);byAsset.get(o.asset_id).push(o);}
    const ts=now();
    const decisions=assets.map(a=>decide(a,byAsset.get(a.asset_id)||[],ts));
    const counts=decisions.reduce((a,d)=>(a[d.status]=(a[d.status]||0)+1,a),{});
    return send(res,200,{configured:true,generated_at:new Date(ts).toISOString(),mode:"LIVE_PUBLIC_DATA_PAPER_ONLY",asset_count:assets.length,observation_count:observations.length,live_market_observation_count:liveMarket.observations.length,live_market_assets_count:assets.length-liveMarket.unavailable.length,market_provider:liveMarket,counts,decisions,
      governance:{live_execution_enabled:false,signing_enabled:false,order_submission_enabled:false,reason:"Live execution is disabled. This terminal produces research decisions only."}});
  }catch(e){return send(res,502,{error:"Decision pipeline unavailable",detail:String(e.message||e),decisions:[]});}
};
