// ATLAS decision terminal: deterministic research triage, never an order router.
const timeout=AbortSignal.timeout(9000);
const CACHE_SECONDS=120;
const now=()=>Date.now();
function send(res,status,body){return res.status(status).json(body);}
function groupMetric(metric){
  const m=String(metric||"").toLowerCase();
  if(/price|market_cap|volume|spread|depth|liquidity/.test(m)) return "market";
  if(/active_wallet|active_address|transaction|user|holder/.test(m)) return "adoption";
  if(/fee|revenue|tvl|protocol_volume|stablecoin/.test(m)) return "economics";
  if(/commit|contributor|release|github|developer/.test(m)) return "development";
  if(/unlock|circulating_supply|emission|supply/.test(m)) return "supply";
  if(/audit|exploit|admin|security|governance/.test(m)) return "security";
  if(/funding|open_interest|liquidation|basis/.test(m)) return "derivatives";
  return null;
}
function decide(asset, observations, timestamp){
  const reasons=[], groups=new Set(), sources=new Set();
  let newest=0;
  for(const o of observations){
    const t=Date.parse(o.observed_at||"");
    if(!Number.isFinite(t)) continue;
    newest=Math.max(newest,t);
    const g=groupMetric(o.metric);
    if(g){groups.add(g); if(o.source)sources.add(o.source);}
  }
  const ageHours=newest?(timestamp-newest)/3600000:null;
  const stale=ageHours===null||ageHours>72;
  const identityBlocked=asset.identity_gate===true || asset.identity_status==="blocked";
  if(identityBlocked) reasons.push("Token identity is explicitly blocked; hard stop.");
  else if(asset.identity_status!=="verified") reasons.push("Canonical token/contract verification is incomplete; research-only, never execution-eligible.");
  if(stale) reasons.push("No sufficiently recent asset-level evidence (72-hour freshness limit).");
  if(groups.size<4) reasons.push("Insufficient independent evidence categories; minimum four required.");
  if(!groups.has("market")) reasons.push("No current asset-specific market/liquidity evidence.");
  if(!groups.has("security")) reasons.push("Security and governance evidence is missing.");
  const confidence=Math.min(1,groups.size/7)*(sources.size>=2?1:0.75)*(stale?0.25:1);
  let status="INSUFFICIENT EVIDENCE";
  let action="HOLD / OBSERVE";
  if(identityBlocked){status="HARD STOP";action="BLOCK";}
  else if(!stale && groups.size>=4 && groups.has("market") && groups.has("security")){
    status="RESEARCH QUALIFIED";
    action="ELIGIBLE FOR PAPER REVIEW";
    reasons.push("Research gate passed; separate portfolio, liquidity and paper-fill checks still required.");
  }
  return {
    asset_id:asset.asset_id,symbol:asset.symbol,name:asset.name,tier:asset.research_tier,
    status,action,confidence:Number(confidence.toFixed(2)),evidence_categories:[...groups],
    source_count:sources.size,latest_observation_at:newest?new Date(newest).toISOString():null,
    evidence_age_hours:ageHours===null?null:Number(ageHours.toFixed(1)),reasons,
    execution_mode:"PAPER_ONLY",live_execution_enabled:false
  };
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
    const [ar,or]=await Promise.all([
      fetch(assetsUrl,{headers,signal:timeout}),
      fetch(obsUrl,{headers,signal:timeout})
    ]);
    if(ar.status===429||or.status===429){
      const retry=ar.status===429?ar.headers.get("retry-after"):or.headers.get("retry-after");
      if(retry)res.setHeader("Retry-After",retry);
      return send(res,429,{error:"Database rate limit reached; wait before retrying.",decisions:[]});
    }
    if(!ar.ok||!or.ok) return send(res,502,{error:"Research read failed",upstream_statuses:[ar.status,or.status],decisions:[]});
    const [assets,observations]=await Promise.all([ar.json(),or.json()]);
    const byAsset=new Map();
    for(const o of observations){if(!o.asset_id)continue;if(!byAsset.has(o.asset_id))byAsset.set(o.asset_id,[]);byAsset.get(o.asset_id).push(o);}
    const ts=now();
    const decisions=assets.map(a=>decide(a,byAsset.get(a.asset_id)||[],ts));
    const counts=decisions.reduce((a,d)=>(a[d.status]=(a[d.status]||0)+1,a),{});
    return send(res,200,{configured:true,generated_at:new Date(ts).toISOString(),mode:"LIVE_PUBLIC_DATA_PAPER_ONLY",asset_count:assets.length,observation_count:observations.length,counts,decisions,
      governance:{live_execution_enabled:false,signing_enabled:false,order_submission_enabled:false,reason:"Live execution is disabled. This terminal produces research decisions only."}});
  }catch(e){return send(res,502,{error:"Decision pipeline unavailable",detail:String(e.message||e),decisions:[]});}
};
