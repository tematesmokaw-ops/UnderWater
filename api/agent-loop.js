// ATLAS autonomous research loop. Live public market data; research-only decisions.
const BASE=()=>process.env.SUPABASE_URL?.replace(/\/$/,"");
const KEY=()=>process.env.SUPABASE_SERVICE_ROLE_KEY||process.env.SB_SECRET;
const timeout=()=>AbortSignal.timeout(9000);
const jsonHeaders=()=>({apikey:KEY(),Authorization:"Bearer "+KEY(),Accept:"application/json"});
async function read(url){const r=await fetch(url,{headers:jsonHeaders(),signal:timeout()});if(!r.ok)throw new Error("Supabase read HTTP "+r.status);return r.json();}
async function write(path,rows,conflict){if(!rows.length)return 0;let count=0;for(let i=0;i<rows.length;i+=100){const url=BASE()+"/rest/v1/"+path+(conflict?"?on_conflict="+encodeURIComponent(conflict):"");const r=await fetch(url,{method:"POST",headers:{...jsonHeaders(),"Content-Type":"application/json",Prefer:conflict?"resolution=merge-duplicates,return=minimal":"return=minimal"},body:JSON.stringify(rows.slice(i,i+100)),signal:timeout()});if(!r.ok)throw new Error(path+" write HTTP "+r.status+": "+(await r.text()).slice(0,250));count+=Math.min(100,rows.length-i);}return count;}
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const num=x=>{const n=Number(x);return Number.isFinite(n)?n:null;};
const slug=s=>String(s||"").toLowerCase().replace(/[^a-z0-9]+/g,"_");
function hash(s){let h=2166136261;for(let i=0;i<s.length;i++){h^=s.charCodeAt(i);h=Math.imul(h,16777619);}return (h>>>0).toString(16).padStart(8,"0");}
function parseFeed(xml,source){const out=[];const blocks=xml.match(/<item[\\s\\S]*?<\\/item>/gi)||[];for(const b of blocks){const pick=t=>{const m=b.match(new RegExp("<"+t+"[^>]*>([\\s\\S]*?)<\\/"+t+">","i"));return m?m[1].replace(/<!\\[CDATA\\[|\\]\\]>/g,"").replace(/<[^>]+>/g," ").replace(/&amp;/g,"&").replace(/&quot;/g,'"').replace(/&#39;/g,"'").trim():"";};const title=pick("title"),url=pick("link"),date=pick("pubDate");if(title&&url)out.push({source,title,url,published_at:date&&Number.isFinite(Date.parse(date))?new Date(date).toISOString():null});}return out;}
function category(t){const s=t.toLowerCase();if(/exploit|hack|breach|vulnerab|security|drain/.test(s))return "security";if(/unlock|vesting|emission|supply|tokenomics/.test(s))return "supply";if(/governance|proposal|vote|upgrade/.test(s))return "governance";if(/partnership|integrat|launch|mainnet|adoption|customer|revenue|funding/.test(s))return "adoption";if(/listing|delist|exchange/.test(s))return "market_access";if(/lawsuit|sec |regulat|ban|court/.test(s))return "regulatory";return "general";}
function sentiment(t){const s=t.toLowerCase();if(/exploit|hack|breach|drain|lawsuit|delist|halt|vulnerab|investigation/.test(s))return "negative";if(/partnership|integrat|launch|mainnet|adoption|revenue|approval|listing|upgrade/.test(s))return "positive";return "unknown";}
function matchesAsset(item,news){const n=item.name.toLowerCase(),sym=item.symbol.toUpperCase();const t=" "+news.title.toLowerCase()+" ";return (n.length>3&&t.includes(n))||new RegExp("(^|[^A-Z0-9])"+sym+"([^A-Z0-9]|$)","i").test(news.title);}
function makeBrief(a,q,btc,eth,regime,catalysts,now){
 const ret=num(q.c),btcRet=num(btc?.c),ethRet=num(eth?.c),rel=ret!==null&&btcRet!==null?ret-btcRet:null,vol=num(q.vv),bid=num(q.b),ask=num(q.k);
 const spread=bid>0&&ask>0&&ask>=bid?(ask-bid)/((ask+bid)/2)*10000:null;
 const reasons=[],missing=["On-chain active-wallet and retention trend","Net exchange flows and large-holder flows","Protocol fees/revenue and token value capture","Upcoming unlocks/emissions and verified circulating supply","Current audit, admin-key and governance status","Multi-venue executable liquidity and depth"];
 let verdict="WAIT / GATHER EVIDENCE",score=50,confidence="low";
 if(a.identity_gate===true||a.identity_status==="blocked"){verdict="HARD STOP · IDENTITY";reasons.push("Token identity is explicitly blocked in the registry.");}
 else {
  if(regime==="RISK-OFF")reasons.push("Market regime is risk-off: BTC 24h return is "+(btcRet===null?"unavailable":btcRet.toFixed(2)+"%")+".");
  else if(regime==="RISK-ON")reasons.push("Market regime is risk-on by the BTC 24h return proxy.");
  if(ret!==null&&btcRet!==null){
   if(ret<=-8&&rel<=-5){verdict="REVIEW · IDIOSYNCRATIC WEAKNESS";score=clamp(50+rel*2,0,100);reasons.push("Asset is down "+ret.toFixed(2)+"% in 24h and underperforming BTC by "+rel.toFixed(2)+" percentage points. This flags token-specific selling pressure; it does not prove its cause.");}
   else if(ret<0&&btcRet<=-5&&rel>-3){verdict="MARKET-LED DRAWDOWN";score=clamp(50+rel*2,0,100);reasons.push("The asset decline is broadly tracking BTC; available evidence points more to market beta than isolated weakness.");}
   else if(ret>=0&&rel>=5){verdict="RESEARCH · RELATIVE STRENGTH";score=clamp(50+rel*2,0,100);reasons.push("Asset is positive and outperforming BTC by "+rel.toFixed(2)+" percentage points. Check whether usage and liquidity confirm the move.");}
   else if(rel<=-5){verdict="REVIEW · NEGATIVE DIVERGENCE";score=clamp(50+rel*2,0,100);reasons.push("Asset is lagging BTC by "+rel.toFixed(2)+" percentage points; investigate token-specific supply, liquidity and catalysts.");}
   else {reasons.push("No decisive 24h relative-performance dislocation versus BTC.");}
  } else reasons.push("BTC or asset benchmark data is unavailable; relative attribution is withheld.");
  if(spread!==null&&spread>100)reasons.push("Observed single-venue bid/ask spread is "+spread.toFixed(1)+" bps; execution liquidity may be thin.");
  if(a.identity_status!=="verified")reasons.push("Canonical token/contract identity is unverified; any conclusion remains research-only.");
  if(catalysts.length)reasons.push("Relevant headlines exist, but headline matching is a lead only; verify the primary source and actual token economics.");
  if(ret!==null&&btcRet!==null&&spread!==null)confidence="medium";
 }
 return {asset_id:a.asset_id,as_of:now,regime,verdict,market_score:Number(score.toFixed(2)),relative_return_24h:rel,btc_return_24h:btcRet,eth_return_24h:ethRet,asset_return_24h:ret,volume_24h_usd:vol,spread_bps:spread,reasons,catalysts,missing_evidence:missing,confidence,execution_mode:"PAPER_ONLY"};
}
module.exports=async function handler(req,res){
 if(req.method!=="POST")return res.status(405).json({error:"POST only"});
 if(!process.env.ATLAS_AGENT_SECRET||req.headers.authorization!=="Bearer "+process.env.ATLAS_AGENT_SECRET)return res.status(401).json({error:"Unauthorized"});
 if(!BASE()||!KEY())return res.status(503).json({error:"Research database is not configured"});
 const started=new Date().toISOString(),now=new Date().toISOString(),errors=[];
 try{
  const u=new URL(BASE()+"/rest/v1/atlas_assets");u.searchParams.set("select","asset_id,symbol,name,identity_status,identity_gate,research_tier,enabled");u.searchParams.set("enabled","eq.true");u.searchParams.set("order","research_tier.asc,symbol.asc");
  const assets=await read(u),tickerRes=await fetch("https://api.crypto.com/exchange/v1/public/get-tickers",{signal:timeout(),headers:{Accept:"application/json"}});
  if(!tickerRes.ok)throw new Error("Crypto.com market feed HTTP "+tickerRes.status);
  const tb=await tickerRes.json();if(Number(tb.code)!==0||!Array.isArray(tb.result?.data))throw new Error("Invalid Crypto.com ticker response");
  const ticks=tb.result.data,find=s=>ticks.find(x=>x.i===s+"_USDT")||ticks.find(x=>x.i===s+"_USD"),btc=find("BTC"),eth=find("ETH");
  const btcRet=num(btc?.c),regime=btcRet===null?"UNKNOWN":btcRet<=-3?"RISK-OFF":btcRet>=3?"RISK-ON":"MIXED";
  const observations=[],briefs=[],alertRows=[];let matched=0;
  for(const a of assets){
   const q=find(String(a.symbol||"").toUpperCase());if(!q)continue;
   const ts=Number(q.t),age=ts>0?(Date.now()-ts)/1000:Infinity;if(age< -30||age>900)continue;
   const price=num(q.a),change=num(q.c),volume=num(q.vv),bid=num(q.b),ask=num(q.k);if(!(price>0))continue;matched++;
   const spread=bid>0&&ask>0&&ask>=bid?(ask-bid)/((ask+bid)/2)*10000:null;
   const common={asset_id:a.asset_id,source:"Crypto.com",observed_at:now,quality_grade:"medium",stale_after_seconds:900,is_derived:false,source_url:"https://exchange-developer.crypto.com/exchange/v1/docs/api/rest-single-page/",methodology:"Single-venue public spot ticker, exact instrument symbol match. Not consolidated liquidity and not contract identity verification.",coverage:{venue:"Crypto.com Exchange",instrument:q.i,identity_status:a.identity_status,age_seconds:Math.round(age)}};
   const add=(metric,value,unit,derived=false)=>{if(value!==null&&value!==undefined&&Number.isFinite(Number(value)))observations.push({...common,metric,value:Number(value),unit,is_derived:derived});};
   add("spot_price",price,q.i.endsWith("_USDT")?"USDT":"USD");add("spot_change_24h_pct",change*100,"percent",true);add("spot_volume_24h_usd",volume,"USD");add("spot_spread_bps",spread,"basis_points",true);
   const relative=change!==null&&btcRet!==null?change*100-btcRet*100:null;
   const severe=change!==null&&relative!==null&&change*100<=-8&&relative<=-5;
   if(severe){const day=now.slice(0,10);alertRows.push({dedupe_key:"rel-underperform:"+a.asset_id+":"+day,rule_id:"relative_underperformance_24h",rule_version:"1",asset_id:a.asset_id,severity:relative<=-10?"warning":"watch",title:a.symbol+" underperforming BTC",message:"24h return "+(change*100).toFixed(2)+"%; relative to BTC "+relative.toFixed(2)+" percentage points. This is a review trigger, not a buy/sell signal.",observed_value:{asset_return_pct:change*100,btc_return_pct:btcRet*100,relative_pct_points:relative},sources:["Crypto.com"],quality_notes:["Single exchange venue","24h ticker change is not a causal explanation"],status:"open"});}
   const base=makeBrief(a,q,btc,eth,regime,[],now);base.relative_return_24h=relative;briefs.push(base);
  }
  // Two independent public RSS feeds. Headlines are stored as leads, never treated as verified causes.
  const newsRows=[];
  for(const [url,source] of [["https://www.coindesk.com/arc/outboundfeeds/rss/","CoinDesk"],["https://decrypt.co/feed","Decrypt"]]){
   try{const r=await fetch(url,{signal:timeout(),headers:{Accept:"application/rss+xml, application/xml, text/xml"}});if(!r.ok)throw new Error(source+" RSS HTTP "+r.status);const items=parseFeed(await r.text(),source).slice(0,40);
    for(const n of items){const a=assets.find(x=>matchesAsset(x,n));const published=n.published_at||now;const key=hash(source+"|"+n.url);newsRows.push({content_hash:source+":"+key,source,title:n.title.slice(0,500),url:n.url,published_at:published,asset_id:a?.asset_id||null,category:category(n.title),sentiment:sentiment(n.title),relevance_score:a?0.65:0.15,evidence:{matching:"headline_keyword",methodology:"RSS headline classification only; no causal claim",feed:url}});}
   }catch(e){errors.push(String(e.message||e));}
  }
  const newsWritten=await write("atlas_news_events",newsRows,"content_hash");
  const catalystsByAsset=new Map();for(const n of newsRows){if(n.asset_id){if(!catalystsByAsset.has(n.asset_id))catalystsByAsset.set(n.asset_id,[]);catalystsByAsset.get(n.asset_id).push({source:n.source,title:n.title,url:n.url,published_at:n.published_at,category:n.category,sentiment:n.sentiment,classification:"headline lead only"});}}
  for(const b of briefs){b.catalysts=(catalystsByAsset.get(b.asset_id)||[]).slice(0,5);if(b.catalysts.length)b.reasons.push("Headline matches found: "+b.catalysts.length+". Treat as leads; causal attribution is not established.");}
  const quotesWritten=await write("atlas_observations",observations,"asset_id,source,metric,observed_at");
  const briefsWritten=await write("atlas_decision_briefs",briefs,"asset_id,as_of");
  const alertsWritten=await write("atlas_alerts",alertRows,"dedupe_key");
  const run={started_at:started,finished_at:new Date().toISOString(),status:errors.length?"partial":"success",assets_seen:assets.length,quotes_written:quotesWritten,briefs_written:briefsWritten,news_written:newsWritten,errors,metadata:{matched_quotes:matched,market_provider:"Crypto.com",news_sources:["CoinDesk","Decrypt"],market_regime:regime,alerts_created:alertsWritten,execution_mode:"PAPER_ONLY"}};
  await write("atlas_agent_runs",[run]);
  return res.status(200).json({ok:true,...run,market_regime:regime,alerts_created:alertsWritten,source:"LIVE_PUBLIC_DATA",execution:"PAPER_ONLY"});
 }catch(e){const run={started_at:started,finished_at:new Date().toISOString(),status:"failed",assets_seen:0,quotes_written:0,briefs_written:0,news_written:0,errors:[String(e.message||e)],metadata:{execution_mode:"PAPER_ONLY"}};try{await write("atlas_agent_runs",[run]);}catch{}return res.status(502).json({ok:false,error:String(e.message||e)});}
};
