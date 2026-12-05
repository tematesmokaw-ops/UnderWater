import "jsr:@supabase/functions-js/edge-runtime.d.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const timeout = (ms = 9000) => AbortSignal.timeout(ms);
const headers = () => ({ apikey: SERVICE_KEY, Authorization: "Bearer " + SERVICE_KEY, Accept: "application/json" });
const n = (v: unknown): number | null => { const x = Number(v); return Number.isFinite(x) ? x : null; };
const clamp = (x:number,a:number,b:number) => Math.max(a,Math.min(b,x));
const hash = (s:string) => { let h=2166136261; for(let i=0;i<s.length;i++){h^=s.charCodeAt(i);h=Math.imul(h,16777619);} return (h>>>0).toString(16).padStart(8,"0"); };

async function dbRead(path:string) {
  const r=await fetch(SUPABASE_URL+"/rest/v1/"+path,{headers:headers(),signal:timeout()});
  if(!r.ok) throw new Error("DB read "+r.status+" "+(await r.text()).slice(0,350));
  return await r.json();
}
async function dbWrite(path:string,rows:Record<string,unknown>[],conflict?:string) {
  if(!rows.length)return 0;
  let count=0;
  for(let i=0;i<rows.length;i+=100){
    const url=SUPABASE_URL+"/rest/v1/"+path+(conflict?"?on_conflict="+encodeURIComponent(conflict):"");
    const r=await fetch(url,{method:"POST",headers:{...headers(),"Content-Type":"application/json",Prefer:conflict?"resolution=merge-duplicates,return=minimal":"return=minimal"},body:JSON.stringify(rows.slice(i,i+100)),signal:timeout()});
    if(!r.ok)throw new Error("DB write "+path+" HTTP "+r.status+" "+(await r.text()).slice(0,200));
    count+=Math.min(100,rows.length-i);
  }
  return count;
}
function feedItems(xml:string,source:string){
 const blocks=xml.match(/<item[\s\S]*?<\/item>/gi)||[];
 return blocks.map(b=>{
  const pick=(tag:string)=>{const m=b.match(new RegExp("<"+tag+"[^>]*>([\\s\\S]*?)<\\/"+tag+">","i"));return m?m[1].replace(/<!\[CDATA\[|\]\]>/g,"").replace(/<[^>]+>/g," ").replace(/&amp;/g,"&").replace(/&quot;/g,'"').trim():"";};
  const title=pick("title"),url=pick("link"),date=pick("pubDate");
  return title&&url?{source,title,url,published_at:date&&Number.isFinite(Date.parse(date))?new Date(date).toISOString():null}:null;
 }).filter(Boolean) as {source:string,title:string,url:string,published_at:string|null}[];
}
function category(t:string){const s=t.toLowerCase();if(/exploit|hack|breach|vulnerab|security|drain/.test(s))return "security";if(/unlock|vesting|emission|supply|tokenomics/.test(s))return "supply";if(/governance|proposal|vote|upgrade/.test(s))return "governance";if(/partnership|integrat|launch|mainnet|adoption|customer|revenue|funding/.test(s))return "adoption";if(/listing|delist|exchange/.test(s))return "market_access";if(/lawsuit|sec |regulat|ban|court/.test(s))return "regulatory";return "general";}
function sentiment(t:string){const s=t.toLowerCase();if(/exploit|hack|breach|drain|lawsuit|delist|halt|vulnerab|investigation/.test(s))return "negative";if(/partnership|integrat|launch|mainnet|adoption|revenue|approval|listing|upgrade/.test(s))return "positive";return "unknown";}
function matches(a:any,title:string){const name=String(a.name||"").toLowerCase();const symbol=String(a.symbol||"").toUpperCase();const fullName=name.length>5&&title.toLowerCase().includes(name);const ticker=new RegExp("(^|[^A-Z0-9])"+symbol+"([^A-Z0-9]|$)").test(title);return fullName||ticker;}
function makeBrief(a:any,q:any,btc:any,eth:any,regime:string,now:string,catalysts:any[]){
 q=q||{}; const ret=n(q.c)*100,btcRet=n(btc?.c)*100,ethRet=n(eth?.c)*100,relative=ret!==null&&btcRet!==null?ret-btcRet:null,volume=n(q.vv),bid=n(q.b),ask=n(q.k);
 const spread=bid&&ask&&ask>=bid?(ask-bid)/((ask+bid)/2)*10000:null;
 const reasons:string[]=[];let verdict="WAIT / GATHER EVIDENCE",score=50,confidence="low";
 const missing=["On-chain active-wallet and retention trend","Net exchange flows and large-holder flows","Protocol fees/revenue and token value capture","Upcoming unlocks/emissions and verified circulating supply","Current audit, admin-key and governance status","Multi-venue executable liquidity and depth"];
 if(a.identity_gate===true||a.identity_status==="blocked"){verdict="HARD STOP · IDENTITY";reasons.push("Token identity is explicitly blocked in the registry.");}
 else if(!q.i){verdict="NO VERIFIED MARKET PAIR";reasons.push("No fresh exact-symbol Crypto.com spot pair was matched; market attribution is unavailable.");}
 else {
  if(regime==="RISK-OFF")reasons.push("Market regime is risk-off: BTC 24h return "+(btcRet===null?"unavailable":btcRet.toFixed(2)+"%")+".");
  else if(regime==="RISK-ON")reasons.push("Market regime is risk-on by the BTC 24h return proxy.");
  if(ret!==null&&btcRet!==null){
   if(ret<=-8&&relative!==null&&relative<=-5){verdict="REVIEW · IDIOSYNCRATIC WEAKNESS";score=clamp(50+relative*2,0,100);reasons.push("Asset is down "+ret.toFixed(2)+"% in 24h and underperforming BTC by "+relative.toFixed(2)+" percentage points. This flags token-specific selling pressure; it does not prove its cause.");}
   else if(ret<0&&btcRet<=-5&&relative!==null&&relative>-3){verdict="MARKET-LED DRAWDOWN";score=clamp(50+relative*2,0,100);reasons.push("The asset decline broadly tracks BTC; available evidence points more to market beta than isolated weakness.");}
   else if(ret>=0&&relative!==null&&relative>=5){verdict="RESEARCH · RELATIVE STRENGTH";score=clamp(50+relative*2,0,100);reasons.push("Asset is positive and outperforming BTC by "+relative.toFixed(2)+" percentage points. Check whether usage and liquidity confirm the move.");}
   else if(relative!==null&&relative<=-5){verdict="REVIEW · NEGATIVE DIVERGENCE";score=clamp(50+relative*2,0,100);reasons.push("Asset is lagging BTC by "+relative.toFixed(2)+" percentage points; investigate token-specific supply, liquidity and catalysts.");}
   else reasons.push("No decisive 24h relative-performance dislocation versus BTC.");
  }else reasons.push("BTC or asset benchmark data is unavailable; relative attribution is withheld.");
  if(spread!==null&&spread>100)reasons.push("Observed single-venue bid/ask spread is "+spread.toFixed(1)+" bps; execution liquidity may be thin.");
  if(a.identity_status!=="verified")reasons.push("Canonical token/contract identity is unverified; any conclusion remains research-only.");
  if(catalysts.length)reasons.push("Relevant headlines exist, but headline matching is a lead only; verify the primary source and actual token economics.");
  confidence="low";
 }
 return {asset_id:a.asset_id,as_of:now,regime,verdict,market_score:Number(score.toFixed(2)),relative_return_24h:relative,btc_return_24h:btcRet,eth_return_24h:ethRet,asset_return_24h:ret,volume_24h_usd:volume,spread_bps:spread,reasons,catalysts,missing_evidence:missing,confidence,execution_mode:"PAPER_ONLY"};
}
Deno.serve(async(req)=>{
 if(req.method!=="POST")return new Response(JSON.stringify({error:"POST only"}),{status:405,headers:{"Content-Type":"application/json"}});
 const supplied=req.headers.get("x-atlas-secret")||"";
 if(!supplied)return new Response(JSON.stringify({error:"Unauthorized"}),{status:401,headers:{"Content-Type":"application/json"}});
 try{
  const check=await fetch(SUPABASE_URL+"/rest/v1/rpc/atlas_validate_agent_secret",{method:"POST",headers:{...headers(),"Content-Type":"application/json"},body:JSON.stringify({candidate:supplied}),signal:timeout()});
  if(!check.ok||await check.json()!==true)return new Response(JSON.stringify({error:"Unauthorized"}),{status:401,headers:{"Content-Type":"application/json"}});
  const started=new Date().toISOString(),now=new Date().toISOString(),errors:string[]=[];
  const assetsUrl=new URL(SUPABASE_URL+"/rest/v1/atlas_assets");assetsUrl.searchParams.set("select","asset_id,symbol,name,identity_status,identity_gate,research_tier,enabled");assetsUrl.searchParams.set("enabled","eq.true");assetsUrl.searchParams.set("order","research_tier.asc,symbol.asc");
  const assets=await dbRead("atlas_assets?"+assetsUrl.searchParams.toString());
  const tr=await fetch("https://api.crypto.com/exchange/v1/public/get-tickers",{signal:timeout(),headers:{Accept:"application/json"}});
  if(!tr.ok)throw new Error("Crypto.com market feed HTTP "+tr.status);
  const tb=await tr.json();if(Number(tb.code)!==0||!Array.isArray(tb.result?.data))throw new Error("Invalid Crypto.com ticker response");
  const ticks=tb.result.data,find=(s:string)=>ticks.find((x:any)=>x.i===s+"_USDT")||ticks.find((x:any)=>x.i===s+"_USD"),btc=find("BTC"),eth=find("ETH"),btcRet=n(btc?.c);
  const regime=btcRet===null?"UNKNOWN":btcRet<=-0.03?"RISK-OFF":btcRet>=0.03?"RISK-ON":"MIXED";
  const observations:any[]=[],briefs:any[]=[],alerts:any[]=[],news:any[]=[];let matched=0;
  for(const a of assets){
   if(a.identity_gate===true||a.identity_status==="blocked"){briefs.push(makeBrief(a,null,btc,eth,regime,now,[]));continue;}
   const q=find(String(a.symbol||"").toUpperCase());
   if(!q){briefs.push(makeBrief(a,null,btc,eth,regime,now,[]));continue;}
   const ts=Number(q.t),age=ts>0?(Date.now()-ts)/1000:Infinity;
   if(age< -30||age>900){briefs.push(makeBrief(a,null,btc,eth,regime,now,[]));continue;}
   const price=n(q.a),change=n(q.c),volume=n(q.vv),bid=n(q.b),ask=n(q.k);
   if(!(price&&price>0)){briefs.push(makeBrief(a,null,btc,eth,regime,now,[]));continue;}matched++;
   const spread=bid&&ask&&ask>=bid?(ask-bid)/((ask+bid)/2)*10000:null;
   const common={asset_id:a.asset_id,source:"Crypto.com",observed_at:now,quality_grade:"medium",stale_after_seconds:900,is_derived:false,source_url:"https://exchange-developer.crypto.com/exchange/v1/docs/api/rest-single-page/",methodology:"Single-venue public spot ticker, exact instrument symbol match. Not consolidated liquidity and not contract identity verification.",coverage:{venue:"Crypto.com Exchange",instrument:q.i,identity_status:a.identity_status,age_seconds:Math.round(age)}};
   const add=(metric:string,value:number|null,unit:string,derived=false)=>{if(value!==null&&Number.isFinite(value))observations.push({...common,metric,value,unit,is_derived:derived});};
   add("spot_price",price,q.i.endsWith("_USDT")?"USDT":"USD");add("spot_change_24h_pct",change===null?null:change*100,"percent",true);add("spot_volume_24h_usd",volume,"USD");add("spot_spread_bps",spread,"basis_points",true);
   const relative=change!==null&&btcRet!==null?change*100-btcRet*100:null;
   if(change!==null&&relative!==null&&change*100<=-8&&relative<=-5){const day=now.slice(0,10);alerts.push({dedupe_key:"rel-underperform:"+a.asset_id+":"+day,rule_id:"relative_underperformance_24h",rule_version:"1",asset_id:a.asset_id,severity:relative<=-10?"warning":"watch",title:a.symbol+" underperforming BTC",message:"24h return "+(change*100).toFixed(2)+"%; relative to BTC "+relative.toFixed(2)+" percentage points. Review trigger only.",observed_value:{asset_return_pct:change*100,btc_return_pct:btcRet*100,relative_pct_points:relative},sources:["Crypto.com"],quality_notes:["Single exchange venue","24h ticker change does not establish cause"],status:"open"});}
   briefs.push(makeBrief(a,q,btc,eth,regime,now,[]));
  }
  for(const [url,source] of [["https://www.coindesk.com/arc/outboundfeeds/rss/","CoinDesk"],["https://decrypt.co/feed","Decrypt"]]){
   try{const r=await fetch(url,{signal:timeout(),headers:{Accept:"application/rss+xml, application/xml, text/xml"}});if(!r.ok)throw new Error(source+" RSS HTTP "+r.status);const items=feedItems(await r.text(),source).slice(0,40);for(const item of items){const a=assets.find((x:any)=>matches(x,item.title));news.push({content_hash:source+":"+hash(source+"|"+item.url),source,title:item.title.slice(0,500),url:item.url,published_at:item.published_at||now,asset_id:a?.asset_id||null,category:category(item.title),sentiment:sentiment(item.title),relevance_score:a?0.65:0.15,evidence:{matching:"headline_keyword",methodology:"RSS headline classification only; no causal claim",feed:url}});}}
   catch(e){errors.push(String((e as Error).message||e));}
  }
  const byAsset=new Map<string,any[]>();for(const item of news){if(item.asset_id){if(!byAsset.has(item.asset_id))byAsset.set(item.asset_id,[]);byAsset.get(item.asset_id)!.push({source:item.source,title:item.title,url:item.url,published_at:item.published_at,category:item.category,sentiment:item.sentiment,classification:"headline lead only"});}}
  for(const b of briefs){b.catalysts=(byAsset.get(b.asset_id)||[]).slice(0,5);if(b.catalysts.length)b.reasons.push("Headline matches found: "+b.catalysts.length+". Treat as leads; causal attribution is not established.");}
  const newsWritten=await dbWrite("atlas_news_events",news,"content_hash");
  const quotesWritten=await dbWrite("atlas_observations",observations,"asset_id,source,metric,observed_at");
  const briefsWritten=await dbWrite("atlas_decision_briefs",briefs,"asset_id,as_of");
  const alertsCreated=await dbWrite("atlas_alerts",alerts,"dedupe_key");
  const run={started_at:started,finished_at:new Date().toISOString(),status:errors.length?"partial":"success",assets_seen:assets.length,quotes_written:quotesWritten,briefs_written:briefsWritten,news_written:newsWritten,errors,metadata:{matched_quotes:matched,market_provider:"Crypto.com",news_sources:["CoinDesk","Decrypt"],market_regime:regime,alerts_created:alertsCreated,execution_mode:"PAPER_ONLY"}};
  await dbWrite("atlas_agent_runs",[run]);
  return new Response(JSON.stringify({ok:true,...run,market_regime:regime,source:"LIVE_PUBLIC_DATA",execution:"PAPER_ONLY"}),{headers:{"Content-Type":"application/json"}});
 }catch(e){return new Response(JSON.stringify({ok:false,error:String((e as Error).message||e)}),{status:502,headers:{"Content-Type":"application/json"}});}
});
