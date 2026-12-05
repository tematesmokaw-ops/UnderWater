// ATLAS decision terminal: deterministic research triage, never an order router.
const timeout=()=>AbortSignal.timeout(6000);
const CACHE_SECONDS=120;
const now=()=>Date.now();
function formatUsd(v){return "$"+Math.round(Number(v)||0).toLocaleString("en-US");}
function send(res,status,body){return res.status(status).json(body);}
const FACTOR_WEIGHTS={market:18,adoption:18,economics:18,supply:12,security:12,development:8,derivatives:6,macro:4,catalysts:4};
const DEFAULT_FRESHNESS_SECONDS={market:900,adoption:172800,economics:604800,supply:2592000,security:2592000,development:1209600,derivatives:900,macro:604800,catalysts:172800};
function groupMetric(metric){
  const m=String(metric||"").toLowerCase();
  if(/price|return|change_24h|change_pct|market_cap|volume|spread|depth|liquidity|order_book/.test(m)) return "market";
  if(/holder_concentration|top[0-9]+_holder|holder_balance_change|large_transfer|exchange.*flow|netflow|whale/.test(m)) return "supply";
  if(/active_wallet|active_address|transaction|user|holder_count|retention|cohort/.test(m)) return "adoption";
  if(/fee|revenue|tvl|protocol_volume|stablecoin|token_capture|buyback|staking_reward/.test(m)) return "economics";
  if(/commit|contributor|release|github|developer|integration|sdk/.test(m)) return "development";
  if(/unlock|circulating_supply|emission|supply|vesting|fdv/.test(m)) return "supply";
  if(/audit|exploit|admin|security|governance|contract_verified|multisig/.test(m)) return "security";
  if(/funding|open_interest|liquidation|basis|long_short/.test(m)) return "derivatives";
  if(/yield|treasury|credit|real_rate|dxy|fomc|macro|etf_flow|btc_dominance|credit_spread/.test(m)) return "macro";
  if(/news|sentiment|social|mentions|catalyst|headline|event_risk/.test(m)) return "catalysts";
  return null;
}
function buildMetricEvidence(observations,timestamp){
 const byMetric=new Map();
 for(const o of observations){
  const metric=String(o.metric||"");
  const t=Date.parse(o.observed_at||"");
  const value=Number(o.value);
  if(!metric||!Number.isFinite(t)||o.value===null||o.value===undefined||!Number.isFinite(value))continue;
  if(!byMetric.has(metric))byMetric.set(metric,[]);
  byMetric.get(metric).push({time:t,value,unit:o.unit||"",source:o.source||"unknown",quality_grade:o.quality_grade||"ungraded",stale_after_seconds:o.stale_after_seconds||null,payload:o.payload||null,coverage:o.coverage||null,methodology:o.methodology||null});
 }
 const nearestPrior=(history,targetMs,toleranceMs)=>{
  const latest=history[0];
  return history.slice(1).map(x=>({...x,distance:Math.abs((latest.time-x.time)-targetMs)})).filter(x=>x.distance<=toleranceMs).sort((a,b)=>a.distance-b.distance)[0]||null;
 };
 const pct=(latest,prior)=>prior&&prior.value!==0?Number(((latest.value/prior.value-1)*100).toFixed(2)):null;
 const out=[];
 for(const [metric,history] of byMetric){
  history.sort((a,b)=>b.time-a.time);
  const latest=history[0],p24=nearestPrior(history,86400000,8*3600000),p7=nearestPrior(history,7*86400000,36*3600000),p30=nearestPrior(history,30*86400000,3*86400000);
  out.push({factor:groupMetric(metric),metric,value:latest.value,unit:latest.unit,source:latest.source,quality_grade:latest.quality_grade,
   observed_at:new Date(latest.time).toISOString(),age_hours:Number(((timestamp-latest.time)/3600000).toFixed(1)),
   change_24h_pct:pct(latest,p24),comparison_24h_at:p24?new Date(p24.time).toISOString():null,
   change_7d_pct:pct(latest,p7),comparison_7d_at:p7?new Date(p7.time).toISOString():null,
   change_30d_pct:pct(latest,p30),comparison_30d_at:p30?new Date(p30.time).toISOString():null,payload:metric==="top10_holder_concentration_pct"?latest.payload:null,coverage:latest.coverage,methodology:latest.methodology});
 }
 return out.filter(x=>x.factor).sort((a,b)=>(a.factor||"").localeCompare(b.factor||"")||a.metric.localeCompare(b.metric));
}
function decide(asset, observations, timestamp){
  const reasons=[], groups=new Set(), sources=new Set(), latestByFactor={};
  const metricEvidence=buildMetricEvidence(observations,timestamp);
  const metricByName=new Map(metricEvidence.map(x=>[x.metric,x]));
  const driverSignals=[];
  const lowQuality=metricEvidence.filter(m=>String(m.quality_grade||"").toLowerCase()==="low");
  if(lowQuality.length){
    const names=lowQuality.map(m=>m.metric.replace(/_/g," ")).slice(0,4).join(", ");
    driverSignals.push({type:"data_quality_warning",severity:"warning",metric:"quality_grade",message:lowQuality.length+" low-quality observation(s) are excluded from trusted evidence: "+names+(lowQuality.length>4?" and others":"")+". Resolve provider reconciliation before using these figures directionally."});
  }
  const identityBlocked=asset.identity_gate===true || asset.identity_status==="blocked";
  for(const o of observations){
    const t=Date.parse(o.observed_at||"");
    if(!Number.isFinite(t)) continue;
    const g=groupMetric(o.metric);
    if(!g) continue;
    const current=latestByFactor[g],usable=["high","medium"].includes(String(o.quality_grade||"").toLowerCase()),currentUsable=current&&["high","medium"].includes(String(current.quality_grade||"").toLowerCase());
    if(!current||t>current.time||(t===current.time&&usable&&!currentUsable)) latestByFactor[g]={time:t,source:o.source,metric:o.metric,stale_after_seconds:o.stale_after_seconds,quality_grade:o.quality_grade};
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
  const top10Holders=metricByName.get("top10_holder_concentration_pct");
  const top50Balance=metricByName.get("top50_common_holder_balance_change_24h_pct");
  const exchangeNet=metricByName.get("sampled_exchange_netflow_pct_supply_24h");
  const largeTransfer=metricByName.get("sampled_large_transfer_volume_pct_supply_24h");
  if(top10Holders?.change_24h_pct!==null&&top10Holders?.change_24h_pct>=2)
    driverSignals.push({type:"holder_concentration_rising",severity:"warning",metric:"top10_holder_concentration_pct",change_pct:top10Holders.change_24h_pct,message:"Top-10 holder concentration rose "+top10Holders.change_24h_pct.toFixed(2)+"% versus the prior daily snapshot. This includes exchange, treasury, bridge and locked contracts; inspect identities before interpreting it as whale accumulation."});
  if(top50Balance&&top50Balance.quality_grade==="medium"&&top50Balance.value>=2)
    driverSignals.push({type:"large_holders_increasing",severity:"watch",metric:"top50_common_holder_balance_change_24h_pct",change_pct:top50Balance.value,message:"The matched top-50 holder addresses increased their combined balance by "+top50Balance.value.toFixed(2)+"% over the sampled 24h window. This is a holder-balance change, not proof of smart-money buying."});
  if(top50Balance&&top50Balance.quality_grade==="medium"&&top50Balance.value<=-2)
    driverSignals.push({type:"large_holders_reducing",severity:"warning",metric:"top50_common_holder_balance_change_24h_pct",change_pct:top50Balance.value,message:"The matched top-50 holder addresses reduced their combined balance by "+Math.abs(top50Balance.value).toFixed(2)+"% over the sampled 24h window. Verify transfer destinations and entity labels."});
  if(exchangeNet&&exchangeNet.quality_grade==="medium"&&exchangeNet.value>=0.1)
    driverSignals.push({type:"sampled_exchange_inflow",severity:"warning",metric:"sampled_exchange_netflow_pct_supply_24h",change_pct:exchangeNet.value,message:"Explorer-labelled exchange addresses received a sampled net inflow equal to "+exchangeNet.value.toFixed(3)+"% of total supply. The latest-100 transfer sample is not a complete exchange-flow feed."});
  if(exchangeNet&&exchangeNet.quality_grade==="medium"&&exchangeNet.value<=-0.1)
    driverSignals.push({type:"sampled_exchange_outflow",severity:"watch",metric:"sampled_exchange_netflow_pct_supply_24h",change_pct:exchangeNet.value,message:"Explorer-labelled exchange addresses had a sampled net outflow equal to "+Math.abs(exchangeNet.value).toFixed(3)+"% of total supply. This does not prove accumulation; verify label coverage and counterparties."});
  if(largeTransfer&&largeTransfer.value>=0.5)
    driverSignals.push({type:"large_transfer_activity",severity:"warning",metric:"sampled_large_transfer_volume_pct_supply_24h",change_pct:largeTransfer.value,message:"The sampled large transfers represent "+largeTransfer.value.toFixed(2)+"% of total supply over the last 24h. Review the disclosed transfer sample; do not infer direction from volume alone."});
  const feeTrend=metricByName.get("protocol_fees_7d_usd");
  const revenueTrend=metricByName.get("protocol_revenue_7d_usd");
  const holdersRevenueTrend=metricByName.get("protocol_holders_revenue_7d_usd");
  const fee30=metricByName.get("protocol_fees_30d_usd");
  const revenue30=metricByName.get("protocol_revenue_30d_usd");
  const holdersRevenue30=metricByName.get("protocol_holders_revenue_30d_usd");
  const price24=metricByName.get("spot_change_24h_pct");
  const tvlTrend=metricByName.get("protocol_tvl_usd");
  const funding8=metricByName.get("funding_rate_8h_normalized_pct");
  const spotVolume=metricByName.get("spot_volume_24h_usd");
  const derivativesVolume=metricByName.get("perpetual_quote_volume_24h_usd");
  const oiTrend=metricByName.get("open_interest_usd");
  const feesWithoutCapture7=!!(feeTrend&&feeTrend.value>0&&revenueTrend&&holdersRevenueTrend&&revenueTrend.value===0&&holdersRevenueTrend.value===0);
  const feesWithoutCapture30=!!(fee30&&fee30.value>0&&revenue30&&holdersRevenue30&&revenue30.value===0&&holdersRevenue30.value===0);
  if(feesWithoutCapture7&&feesWithoutCapture30){
    driverSignals.push({type:"fees_without_reported_holder_capture",severity:"warning",metric:"protocol_holders_revenue_7d_usd",message:"DeFiLlama reports "+formatUsd(feeTrend.value)+" in 7d gross protocol fees and "+formatUsd(fee30.value)+" over 30d, but reports $0 protocol revenue and $0 holders revenue in both windows. Gross fees indicate product activity, not token-holder cash flow; verify the protocol methodology and token rights before treating fees as a token catalyst."});
  }
  if(funding8&&funding8.value>=0.05){
    driverSignals.push({type:"elevated_positive_funding",severity:"warning",metric:"funding_rate_8h_normalized_pct",message:"8h-normalized funding is elevated at "+funding8.value.toFixed(3)+"%. Long positions are paying shorts; long-side positioning may be crowded. This is a leverage-risk clue, not a price forecast."});
  }
  if(funding8&&funding8.value<=-0.05){
    driverSignals.push({type:"elevated_negative_funding",severity:"watch",metric:"funding_rate_8h_normalized_pct",message:"8h-normalized funding is strongly negative at "+funding8.value.toFixed(3)+"%. Short positions are paying longs; short-side positioning may be crowded. This is not proof of an imminent squeeze."});
  }
  if(feeTrend?.change_7d_pct!==null&&feeTrend?.change_7d_pct>=15&&price24&&price24.value<=0){
    driverSignals.push({type:"fees_price_divergence",severity:"watch",metric:"protocol_fees_7d_usd",change_pct:feeTrend.change_7d_pct,message:"Rolling 7-day protocol fees are up "+feeTrend.change_7d_pct.toFixed(1)+"% versus the snapshot from roughly 7 days earlier while the token's observed 24h price change is flat or negative. Research lead, not a buy signal."});
  }
  if(revenueTrend?.change_7d_pct!==null&&revenueTrend?.change_7d_pct>=15&&price24&&price24.value<=0){
    driverSignals.push({type:"revenue_price_divergence",severity:"watch",metric:"protocol_revenue_7d_usd",change_pct:revenueTrend.change_7d_pct,message:"Rolling 7-day protocol revenue is up "+revenueTrend.change_7d_pct.toFixed(1)+"% versus the snapshot from roughly 7 days earlier while the token's observed 24h price change is flat or negative. Verify value capture."});
  }
  if(tvlTrend?.change_7d_pct!==null&&tvlTrend?.change_7d_pct<=-15){
    driverSignals.push({type:"tvl_contraction",severity:"warning",metric:"protocol_tvl_usd",change_pct:tvlTrend.change_7d_pct,message:"Protocol TVL is down "+Math.abs(tvlTrend.change_7d_pct).toFixed(1)+"% versus the snapshot from roughly 7 days earlier. Check whether this reflects withdrawals, asset-price beta or methodology changes."});
  }
  if(funding8&&funding8.value<=0.01&&spotVolume?.change_24h_pct!==null&&derivativesVolume?.change_24h_pct!==null&&spotVolume?.change_24h_pct>derivativesVolume?.change_24h_pct){
    driverSignals.push({type:"spot_led_volume",severity:"watch",metric:"funding_rate_8h_normalized_pct",change_pct:spotVolume.change_24h_pct-derivativesVolume.change_24h_pct,message:"8h-normalized funding is at or below 0.01%, while the sampled spot venue's 24h volume growth exceeds Binance perpetual quote-volume growth by "+(spotVolume.change_24h_pct-derivativesVolume.change_24h_pct).toFixed(1)+" percentage points. Spot-led demand candidate; venues differ and this does not prove net accumulation."});
  }
  if(funding8&&funding8.value<=0.01&&oiTrend?.change_24h_pct!==null&&oiTrend?.change_24h_pct<=-15){
    driverSignals.push({type:"low_funding_oi_contraction",severity:"watch",metric:"open_interest_usd",change_pct:oiTrend.change_24h_pct,message:"8h-normalized funding is at or below 0.01% and Binance perpetual open interest is down "+Math.abs(oiTrend.change_24h_pct).toFixed(1)+"% versus roughly 24h earlier. Possible leverage reduction, not proof of a liquidation flush."});
  }
  if(oiTrend?.change_24h_pct!==null&&oiTrend?.change_24h_pct>=15&&price24&&price24.value<0){
    driverSignals.push({type:"oi_rises_price_falls",severity:"warning",metric:"open_interest_usd",change_pct:oiTrend.change_24h_pct,message:"Binance perpetual open interest is up "+oiTrend.change_24h_pct.toFixed(1)+"% while the observed 24h spot price change is negative. Could reflect new shorts or hedging; directional intent is unknown."});
  }
  if(price24&&Number.isFinite(price24.value))reasons.push("Observed single-venue 24h spot change: "+price24.value.toFixed(2)+"%. This is price context, not a causal explanation.");
  return {
    asset_id:asset.asset_id,symbol:asset.symbol,name:asset.name,tier:asset.research_tier,
    status,action,confidence:Number((coveragePct/100).toFixed(2)),evidence_coverage_pct:coveragePct,
    factor_weights:FACTOR_WEIGHTS,fresh_factors:freshFactors,stale_factors:staleFactors,
    evidence_categories:[...groups],factor_evidence:metricEvidence,driver_signals:driverSignals,holder_snapshot:top10Holders?.payload||null,source_count:sources.size,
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
    add("spot_change_24h_pct",q.c===null||q.c===undefined?null:Number(q.c)*100,"percent",true);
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
    const holderUrl=new URL(base+"/rest/v1/atlas_observations");
    holderUrl.searchParams.set("select","asset_id,source,metric,observed_at,value,unit,quality_grade,stale_after_seconds,payload,coverage,methodology");
    holderUrl.searchParams.set("source","eq.Blockscout");
    holderUrl.searchParams.set("metric","in.(top10_holder_concentration_pct,top50_holder_concentration_pct,top50_contract_holder_concentration_pct,top50_eoa_holder_concentration_pct,holder_count,top50_common_holder_balance_change_24h_pct,sampled_large_transfer_count_24h,sampled_large_transfer_volume_pct_supply_24h,sampled_exchange_netflow_pct_supply_24h,sampled_exchange_inflow_pct_supply_24h,sampled_exchange_outflow_pct_supply_24h)");
    holderUrl.searchParams.set("observed_at","gte."+new Date(now()-8*86400000).toISOString());
    holderUrl.searchParams.set("order","observed_at.desc");
    holderUrl.searchParams.set("limit","500");
    const newsUrl=new URL(base+"/rest/v1/atlas_news_events");
    newsUrl.searchParams.set("select","asset_id,source,title,url,published_at,category,sentiment,relevance_score,evidence");
    newsUrl.searchParams.set("published_at","gte."+new Date(now()-7*86400000).toISOString());
    newsUrl.searchParams.set("order","published_at.desc");
    newsUrl.searchParams.set("limit","200");
    const fundUrl=new URL(base+"/rest/v1/atlas_observations");
    fundUrl.searchParams.set("select","asset_id,source,metric,observed_at,value,unit,quality_grade,stale_after_seconds");
    fundUrl.searchParams.set("metric","like.protocol_*");
    fundUrl.searchParams.set("observed_at","gte."+new Date(now()-8*86400000).toISOString());
    fundUrl.searchParams.set("order","observed_at.desc");
    fundUrl.searchParams.set("limit","1000");
    const volumeUrl=new URL(base+"/rest/v1/atlas_observations");
    volumeUrl.searchParams.set("select","asset_id,source,metric,observed_at,value,unit,quality_grade,stale_after_seconds,payload");
    volumeUrl.searchParams.set("source","eq.Crypto.com");
    volumeUrl.searchParams.set("metric","in.(spot_volume_24h_usd,spot_change_24h_pct)");
    volumeUrl.searchParams.set("observed_at","gte."+new Date(now()-8*86400000).toISOString());
    volumeUrl.searchParams.set("order","observed_at.desc");
    volumeUrl.searchParams.set("limit","1000");
    const derivativesUrl=new URL(base+"/rest/v1/atlas_observations");
    derivativesUrl.searchParams.set("select","asset_id,source,metric,observed_at,value,unit,quality_grade,stale_after_seconds,payload");
    derivativesUrl.searchParams.set("source","eq.Binance Futures");
    derivativesUrl.searchParams.set("metric","in.(funding_rate_last_pct,funding_rate_8h_normalized_pct,open_interest_usd,perpetual_quote_volume_24h_usd)");
    derivativesUrl.searchParams.set("observed_at","gte."+new Date(now()-8*86400000).toISOString());
    derivativesUrl.searchParams.set("order","observed_at.desc");
    derivativesUrl.searchParams.set("limit","1000");
    const obsUrl=new URL(base+"/rest/v1/atlas_observations");
    obsUrl.searchParams.set("select","asset_id,source,metric,observed_at,value,unit,quality_grade,stale_after_seconds");
    obsUrl.searchParams.set("observed_at","gte."+new Date(now()-2*86400000).toISOString());
    obsUrl.searchParams.set("metric","not.like.protocol_*");
    obsUrl.searchParams.set("order","observed_at.desc");
    obsUrl.searchParams.set("limit","2000");
    // Bounded batched reads; slow-factor history is isolated from high-frequency market observations.
    const [ar,or,fr,vr,dr,hr,nr,tr]=await Promise.all([
      fetch(assetsUrl,{headers,signal:timeout()}),
      fetch(obsUrl,{headers,signal:timeout()}),
      fetch(fundUrl,{headers,signal:timeout()}),
      fetch(volumeUrl,{headers,signal:timeout()}),
      fetch(derivativesUrl,{headers,signal:timeout()}),
      fetch(holderUrl,{headers,signal:timeout()}),
      fetch(newsUrl,{headers,signal:timeout()}),
      fetch("https://api.crypto.com/exchange/v1/public/get-tickers",{headers:{Accept:"application/json"},signal:timeout()}).catch(()=>null)
    ]);
    if(ar.status===429||or.status===429||fr.status===429||vr.status===429||dr.status===429||hr.status===429||nr.status===429){
      const retry=ar.status===429?ar.headers.get("retry-after"):or.status===429?or.headers.get("retry-after"):fr.status===429?fr.headers.get("retry-after"):vr.status===429?vr.headers.get("retry-after"):dr.status===429?dr.headers.get("retry-after"):hr.status===429?hr.headers.get("retry-after"):nr.headers.get("retry-after");
      if(retry)res.setHeader("Retry-After",retry);
      return send(res,429,{error:"Database rate limit reached; wait before retrying.",decisions:[]});
    }
    if(!ar.ok||!or.ok||!fr.ok||!vr.ok||!dr.ok||!hr.ok||!nr.ok) return send(res,502,{error:"Research read failed",upstream_statuses:[ar.status,or.status,fr.status,vr.status,dr.status,hr.status,nr.status],decisions:[]});
    const [assets,observations,fundamentals,volumeHistory,derivativesHistory,holderHistory,news]=await Promise.all([ar.json(),or.json(),fr.json(),vr.json(),dr.json(),hr.json(),nr.json()]);
    let liveMarket;
    if(!tr||!tr.ok) liveMarket={observations:[],unavailable:assets.map(a=>a.symbol),source:"Crypto.com",error:"Public ticker feed unavailable"};
    else {
      const tickerBody=await tr.json();
      liveMarket=Number(tickerBody.code)===0&&Array.isArray(tickerBody.result?.data)
        ?getLiveMarketObservations(assets,tickerBody.result.data)
        :{observations:[],unavailable:assets.map(a=>a.symbol),source:"Crypto.com",error:"Invalid public ticker response"};
    }
    const byAsset=new Map(),mergedObservations=new Map();
    for(const o of [...fundamentals,...volumeHistory,...derivativesHistory,...holderHistory,...observations,...liveMarket.observations]){
      if(!o.asset_id)continue;
      const key=[o.asset_id,o.metric,o.observed_at].join("|");
      if(!mergedObservations.has(key))mergedObservations.set(key,o);
    }
    for(const o of mergedObservations.values()){if(!byAsset.has(o.asset_id))byAsset.set(o.asset_id,[]);byAsset.get(o.asset_id).push(o);}
    const newsByAsset=new Map();
    for(const item of news){if(!item.asset_id)continue;if(!newsByAsset.has(item.asset_id))newsByAsset.set(item.asset_id,[]);newsByAsset.get(item.asset_id).push({source:item.source,title:item.title,url:item.url,published_at:item.published_at,category:item.category,sentiment:item.sentiment,relevance_score:item.relevance_score,classification:"headline match only; verify source and causality"});}
    const ts=now();
    const decisions=assets.map(a=>{const d=decide(a,byAsset.get(a.asset_id)||[],ts);d.headline_leads=(newsByAsset.get(a.asset_id)||[]).slice(0,5);if(d.headline_leads.length)d.reasons.push("Headline matches found: "+d.headline_leads.length+". They are leads, not proof of cause.");return d;});
    const btcAsset=assets.find(a=>String(a.symbol||"").toUpperCase()==="BTC");
    const btcEvidence=btcAsset?buildMetricEvidence(byAsset.get(btcAsset.asset_id)||[],ts).find(m=>m.metric==="spot_change_24h_pct"):null;
    const btcReturn=btcEvidence&&Number.isFinite(Number(btcEvidence.value))?Number(btcEvidence.value):null;
    for(const d of decisions){
      const own=d.factor_evidence.find(m=>m.metric==="spot_change_24h_pct");
      d.relative_to_btc_24h_pct=null;
      if(d.symbol==="BTC"&&btcReturn!==null){d.relative_to_btc_24h_pct=0;continue;}
      if(btcReturn===null||!own||!Number.isFinite(Number(own.value)))continue;
      const relative=Number(own.value)-btcReturn;
      d.relative_to_btc_24h_pct=Number(relative.toFixed(2));
      if(relative<=-3)d.driver_signals.push({type:"btc_relative_underperformance",severity:"warning",metric:"spot_change_24h_pct",change_pct:relative,message:"Underperformed BTC by "+Math.abs(relative).toFixed(2)+" percentage points over 24h. This is relative weakness; check liquidity, catalysts and fundamentals before interpreting it."});
      else if(relative>=3)d.driver_signals.push({type:"btc_relative_strength",severity:"watch",metric:"spot_change_24h_pct",change_pct:relative,message:"Outperformed BTC by "+relative.toFixed(2)+" percentage points over 24h. Check whether spot volume and protocol fundamentals confirm the relative strength."});
      else if(btcReturn<=-3&&Number(own.value)<0){
        d.driver_signals.push({type:"market_beta_alignment",severity:"watch",metric:"spot_change_24h_pct",change_pct:relative,message:"Token fell "+Number(own.value).toFixed(2)+"% while BTC fell "+btcReturn.toFixed(2)+"%; the gap is "+relative.toFixed(2)+" percentage points. The move is broadly market-aligned on this snapshot, so current data does not show material token-specific underperformance. Broad crypto risk appetite is a plausible contributor, not a proven cause."});
        d.reasons.push("The 24h decline broadly tracked BTC (within 3 percentage points); available data points more to market beta than isolated token weakness.");
      }
    }
    const counts=decisions.reduce((a,d)=>(a[d.status]=(a[d.status]||0)+1,a),{});
    return send(res,200,{configured:true,generated_at:new Date(ts).toISOString(),mode:"LIVE_PUBLIC_DATA_PAPER_ONLY",asset_count:assets.length,observation_count:mergedObservations.size,fundamental_observation_count:fundamentals.length,volume_observation_count:volumeHistory.length,derivative_observation_count:derivativesHistory.length,holder_observation_count:holderHistory.length,news_count:news.length,live_market_observation_count:liveMarket.observations.length,live_market_assets_count:assets.length-liveMarket.unavailable.length,market_provider:liveMarket,counts,decisions,
      governance:{live_execution_enabled:false,signing_enabled:false,order_submission_enabled:false,reason:"Live execution is disabled. This terminal produces research decisions only."}});
  }catch(e){return send(res,502,{error:"Decision pipeline unavailable",detail:String(e.message||e),decisions:[]});}
};
