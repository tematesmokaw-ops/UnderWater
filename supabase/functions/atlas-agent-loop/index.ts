import "jsr:@supabase/functions-js/edge-runtime.d.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const timeout = (ms = 9000) => AbortSignal.timeout(ms);
const headers = () => ({ apikey: SERVICE_KEY, Authorization: "Bearer " + SERVICE_KEY, Accept: "application/json" });
const n = (v: unknown): number | null => { const x = Number(v); return Number.isFinite(x) ? x : null; };
const clamp = (x:number,a:number,b:number) => Math.max(a,Math.min(b,x));
const hash = (s:string) => { let h=2166136261; for(let i=0;i<s.length;i++){h^=s.charCodeAt(i);h=Math.imul(h,16777619);} return (h>>>0).toString(16).padStart(8,"0"); };
const DERIVATIVE_ASSETS = [
 {asset_id:"btc",symbol:"BTC"},{asset_id:"eth",symbol:"ETH"},{asset_id:"link",symbol:"LINK"},
 {asset_id:"near",symbol:"NEAR"},{asset_id:"sol",symbol:"SOL"},{asset_id:"tao",symbol:"TAO"},
 {asset_id:"vvv",symbol:"VVV"},{asset_id:"cro",symbol:"CRO"},{asset_id:"dot",symbol:"DOT"},
 {asset_id:"hbar",symbol:"HBAR"},{asset_id:"inj",symbol:"INJ"},{asset_id:"ondo",symbol:"ONDO"},
 {asset_id:"render",symbol:"RENDER"},{asset_id:"virtual",symbol:"VIRTUAL"}
];
const HOLDER_TOKENS = [
 {asset_id:"link",symbol:"LINK",chain:"Ethereum",contract:"0x514910771AF9Ca656af840dff83E8264EcF986CA",explorer:"https://eth.blockscout.com"},
 {asset_id:"ondo",symbol:"ONDO",chain:"Ethereum",contract:"0xfAbA6f8e4a5E8Ab82F62fe7C39859FA577269BE3",explorer:"https://eth.blockscout.com"},
 {asset_id:"vvv",symbol:"VVV",chain:"Base",contract:"0xacfE6019Ed1A7Dc6f7B508C02d1b04ec88cC21bf",explorer:"https://base.blockscout.com"}
];

const FUNDAMENTAL_PROTOCOLS = [
 {protocol_id:"chainlink",watchlist_asset_id:"link",symbol:"LINK",name:"Chainlink",slug:"chainlink",relationship:"Project-level Chainlink fees/revenue are protocol context only; not LINK-holder revenue or proof of token value capture."},
 {protocol_id:"near-protocol",watchlist_asset_id:"near",symbol:"NEAR",name:"NEAR Protocol",slug:"near-protocol",relationship:"Aggregated NEAR ecosystem metrics may include NEAR Intents and Near Perps; not automatically attributable to NEAR token holders."},
 {protocol_id:"render-network-bme",watchlist_asset_id:"render",symbol:"RENDER",name:"Render Network BME",slug:"render-network-bme",relationship:"Current Solana RENDER BME project metrics; excludes legacy Ethereum RNDR. Gross service fees are not token-holder revenue. Only independently verified token burns may be linked to RENDER."},
 {protocol_id:"venice",watchlist_asset_id:"vvv",symbol:"VVV",name:"Venice",slug:"venice",relationship:"Venice project metrics are protocol context. On-chain buy-and-burn is distinct from off-chain subscriptions, API revenue and DIEM credits; gross fees are not VVV-holder revenue."},
 {protocol_id:"ondo-finance",watchlist_asset_id:"ondo",symbol:"ONDO",name:"Ondo Finance",slug:"ondo-finance",relationship:"Parent protocol aggregates multiple RWA products and chains. Gross fees are not ONDO token-holder revenue or evidence of token value capture."}
];

async function dbRead(path:string) {
  const r=await fetch(SUPABASE_URL+"/rest/v1/"+path,{headers:headers(),signal:timeout()});
  if(!r.ok) throw new Error("DB read "+r.status+" "+(await r.text()).slice(0,350));
  return await r.json();
}
async function dbInsertOnly(path:string,rows:Record<string,unknown>[],conflict:string) {
 if(!rows.length)return 0;
 let inserted=0;
 for(let i=0;i<rows.length;i+=100){
  const url=SUPABASE_URL+"/rest/v1/"+path+"?on_conflict="+encodeURIComponent(conflict);
  const r=await fetch(url,{method:"POST",headers:{...headers(),"Content-Type":"application/json",Prefer:"resolution=ignore-duplicates,return=representation"},body:JSON.stringify(rows.slice(i,i+100)),signal:timeout()});
  if(!r.ok)throw new Error("DB insert "+path+" HTTP "+r.status+" "+(await r.text()).slice(0,200));
  const result=await r.json();if(Array.isArray(result))inserted+=result.length;
 }
 return inserted;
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
async function collectDerivatives(){
 const latest=await dbRead("atlas_observations?select=observed_at,payload&source=eq.Binance+Futures&metric=eq.funding_rate_last_pct&order=observed_at.desc&limit=1");
 const last=Date.parse(latest?.[0]?.observed_at||"");
 if(latest?.[0]?.payload?.collector_version===12&&Number.isFinite(last)&&Date.now()-last<12*60*60*1000)
  return {rows:[],skipped:true,reason:"Latest Binance Futures snapshot is less than 12 hours old.",pairs:0,unavailable:[],errors:[]};
 const errors:string[]=[],rows:any[]=[];
 try{
  const er=await fetch("https://fapi.binance.com/fapi/v1/exchangeInfo",{headers:{Accept:"application/json"},signal:timeout()});
  if(!er.ok)throw new Error("Binance Futures exchangeInfo HTTP "+er.status);
  const info=await er.json();
  let fundingIntervals:any[]=[];
  try{const fir=await fetch("https://fapi.binance.com/fapi/v1/fundingInfo",{headers:{Accept:"application/json"},signal:timeout()});if(fir.ok)fundingIntervals=await fir.json();else errors.push("Binance fundingInfo HTTP "+fir.status+"; default 8h interval used unless overridden.");}catch(e){errors.push("Binance fundingInfo: "+String((e as Error).message||e)+"; default 8h interval used unless overridden.");}
  const intervalMap=new Map<string,number>((fundingIntervals||[]).map((x:any)=>[x.symbol,Number(x.fundingIntervalHours)]));
  const tradable=new Set((info.symbols||[]).filter((x:any)=>x.status==="TRADING"&&x.contractType==="PERPETUAL"&&x.quoteAsset==="USDT").map((x:any)=>x.symbol));
  const candidates=DERIVATIVE_ASSETS.filter(x=>tradable.has(x.symbol+"USDT"));
  const unavailable=DERIVATIVE_ASSETS.filter(x=>!tradable.has(x.symbol+"USDT")).map(x=>x.symbol);
  const results=await Promise.all(candidates.map(async p=>{
   const symbol=p.symbol+"USDT";
   const endpoints=[
    "https://fapi.binance.com/fapi/v1/premiumIndex?symbol="+symbol,
    "https://fapi.binance.com/futures/data/openInterestHist?symbol="+symbol+"&period=1h&limit=1",
    "https://fapi.binance.com/fapi/v1/ticker/24hr?symbol="+symbol
   ];
   const data=await Promise.all(endpoints.map(async url=>{
    try{const r=await fetch(url,{headers:{Accept:"application/json"},signal:timeout()});if(!r.ok)throw new Error("HTTP "+r.status);return await r.json();}
    catch(e){return {__error:String((e as Error).message||e)};}
   }));
   const [funding,oiResponse,ticker]=data,oi=Array.isArray(oiResponse)?oiResponse[oiResponse.length-1]:oiResponse,localErrors=data.filter(x=>x?.__error).map(x=>symbol+": "+x.__error);
   const observedAt=new Date().toISOString(),written:any[]=[];
   const rate=Number(funding?.lastFundingRate),mark=Number(funding?.markPrice),interest=Number(oi?.sumOpenInterest),interestUsd=Number(oi?.sumOpenInterestValue),quoteVolume=Number(ticker?.quoteVolume),intervalHours=Number(intervalMap.get(symbol)||8),normalized8h=Number.isFinite(rate)?rate*100*8/intervalHours:NaN;
   const base={asset_id:p.asset_id,source:"Binance Futures",observed_at:observedAt,unit:"",quality_grade:"medium",stale_after_seconds:21600,is_derived:false,
    source_url:"https://developers.binance.com/docs/derivatives/usds-margined-futures/market-data/rest-api",
    methodology:"Single-venue Binance USDⓈ-M perpetual contract. Exact exchange ticker match only; not canonical token-contract verification. Funding is the last published interval rate; 8h normalization is linearly prorated from the contract funding interval (Binance default 8h unless fundingInfo overrides). Open interest uses the latest 1h aggregate; futures volume is rolling 24h quote volume.",
    coverage:{venue:"Binance USDⓈ-M",contract:symbol,quote_asset:"USDT",asset_contract_identity:"not_verified_by_exchange_symbol",next_funding_time:funding?.nextFundingTime||null,funding_interval_hours:intervalHours},
    payload:{collector_version:12,symbol,mark_price:Number.isFinite(mark)?mark:null,last_funding_rate_raw:Number.isFinite(rate)?rate:null,funding_interval_hours:intervalHours,next_funding_time:funding?.nextFundingTime||null,open_interest_raw:Number.isFinite(interest)?interest:null,open_interest_usd:Number.isFinite(interestUsd)?interestUsd:null,open_interest_time:oi?.timestamp||null,perpetual_quote_volume_24h_usd:Number.isFinite(quoteVolume)?quoteVolume:null}};
   if(Number.isFinite(rate)){written.push({...base,metric:"funding_rate_last_pct",value:rate*100,unit:"percent",is_derived:true});written.push({...base,metric:"funding_rate_8h_normalized_pct",value:normalized8h,unit:"percent",is_derived:true});}
   if(Number.isFinite(interestUsd)){written.push({...base,metric:"open_interest_usd",value:interestUsd,unit:"USD"});}
   if(Number.isFinite(quoteVolume)){written.push({...base,metric:"perpetual_quote_volume_24h_usd",value:quoteVolume,unit:"USD"});}
   return {symbol:p.symbol,rows:written,errors:localErrors};
  }));
  for(const x of results){rows.push(...x.rows);errors.push(...x.errors);}
  return {rows,skipped:false,pairs:candidates.length,unavailable,errors,requests:2+candidates.length*3};
 }catch(e){errors.push(String((e as Error).message||e));return {rows,skipped:false,pairs:0,unavailable:DERIVATIVE_ASSETS.map(x=>x.symbol),errors,requests:2};}
}

async function collectHolderSnapshots(){
 const ids=HOLDER_TOKENS.map(x=>x.asset_id);
 const [latest,latestSnapshots]=await Promise.all([
  dbRead("atlas_observations?select=asset_id,observed_at,payload,value&source=eq.Blockscout&metric=eq.holder_snapshot_status&asset_id=in.("+ids.join(",")+")&order=observed_at.desc&limit=3"),
  dbRead("atlas_observations?select=asset_id,observed_at,payload&source=eq.Blockscout&metric=eq.top10_holder_concentration_pct&asset_id=in.("+ids.join(",")+")&order=observed_at.desc&limit=3")
 ]);
 const latestByAsset=new Map<string,any>(),fresh=new Map<string,{at:number,ttl:number}>();
 for(const x of latestSnapshots){if(!latestByAsset.has(x.asset_id))latestByAsset.set(x.asset_id,x);}
 for(const x of latest){const t=Date.parse(x.observed_at||"");if(x.payload?.collector_version===3&&Number.isFinite(t)){const ttl=Number(x.value)===1?23*60*60*1000:60*60*1000;fresh.set(x.asset_id,{at:t,ttl});}}
 const nowMs=Date.now();
 const staleTokens=HOLDER_TOKENS.filter(p=>{const f=fresh.get(p.asset_id);return !f||nowMs-f.at>=f.ttl;});
 if(!staleTokens.length)return {rows:[],skipped:true,tokens:0,total_tokens:ids.length,errors:[],unavailable:[]};
 const errors:string[]=[],unavailable:string[]=[],rows:any[]=[];
 const toBig=(v:any)=>{try{return BigInt(String(v??"0"));}catch{return 0n;}};
 const sumBig=(xs:bigint[])=>xs.reduce((a,b)=>a+b,0n);
 const pctRaw=(part:bigint,total:bigint)=>total>0n?Number(part*1000000n/total)/10000:null;
 const changeRaw=(current:bigint,previous:bigint)=>previous>0n?Number((current-previous)*10000n/previous)/100:null;
 const exchangeLabel=(a:any)=>{
  const tags=Array.isArray(a?.public_tags)?a.public_tags.map((x:any)=>typeof x==="string"?x:(x?.label||x?.name||"")):[];
  const s=[a?.name,a?.metadata?.name,...tags].filter(Boolean).join(" ").toLowerCase();
  return /(binance|coinbase|kraken|okx|bybit|kucoin|gate\.io|bitget|crypto\.com|gemini|bitstamp|mexc|upbit|bithumb)/i.test(s);
 };
 const results=await Promise.all(staleTokens.map(async p=>{
  const root=p.explorer+"/api/v2/tokens/"+p.contract;
  const observedAt=new Date().toISOString();
  try{
   const [tokenRes,holdersRes,transfersRes]=await Promise.all([
    fetch(root,{headers:{Accept:"application/json"},signal:timeout()}),
    fetch(root+"/holders?items_count=50",{headers:{Accept:"application/json"},signal:timeout()}),
    fetch(root+"/transfers?items_count=100",{headers:{Accept:"application/json"},signal:timeout()}).catch(()=>null)
   ]);
   if(!tokenRes.ok||!holdersRes.ok)throw new Error("Blockscout token/holders HTTP "+tokenRes.status+"/"+holdersRes.status);
   const token=await tokenRes.json(),holderBody=await holdersRes.json(),holders=Array.isArray(holderBody.items)?holderBody.items:[];
   const supplyRaw=toBig(token.total_supply),decimals=Number(token.decimals??18),scale=10**decimals;
   if(supplyRaw<=0n||!Number.isFinite(scale)||scale<=0||holders.length===0)throw new Error("Blockscout returned no usable supply or holder list");
   const parsed=holders.map((h:any,i:number)=>{
    const address=h.address||{},raw=toBig(h.value??h.token_balance);
    return {rank:i+1,address:address.hash||h.address_hash||"",name:address.name||null,is_contract:address.is_contract===true,balance_raw:raw.toString(),balance_tokens:Number(raw)/scale,share_pct:pctRaw(raw,supplyRaw)};
   }).filter((h:any)=>h.address);
   const top10=parsed.slice(0,10),top50=parsed.slice(0,50);
   const top10Raw=sumBig(top10.map((h:any)=>toBig(h.balance_raw))),top50Raw=sumBig(top50.map((h:any)=>toBig(h.balance_raw)));
   const contractRaw=sumBig(top50.filter((h:any)=>h.is_contract).map((h:any)=>toBig(h.balance_raw)));
   const eoaRaw=sumBig(top50.filter((h:any)=>!h.is_contract).map((h:any)=>toBig(h.balance_raw)));
   const previous=latestByAsset.get(p.asset_id)?.payload?.top_holders||[];
   const prevByAddress=new Map(previous.map((h:any)=>[h.address,toBig(h.balance_raw)]));
   const common=top50.filter((h:any)=>prevByAddress.has(h.address));
   const currentCommonRaw=sumBig(common.map((h:any)=>toBig(h.balance_raw)));
   const previousCommonRaw=sumBig(common.map((h:any)=>prevByAddress.get(h.address) as bigint));
   const commonChange=common.length>=10?changeRaw(currentCommonRaw,previousCommonRaw):null;
   const transferBody=transfersRes?.ok?await transfersRes.json().catch(()=>({items:[]})):{items:[]};
   const transferItems=Array.isArray(transferBody.items)?transferBody.items:[];
   const cutoff=nowMs-24*60*60*1000;
   let recentCount=0,largeCount=0,largeRaw=0n,exchangeInRaw=0n,exchangeOutRaw=0n,exchangeLabelCount=0;
   const largeTransfers:any[]=[];
   for(const tr of transferItems){
    const time=Date.parse(tr.timestamp||"");
    if(!Number.isFinite(time)||time<cutoff)continue;
    recentCount++;
    const amount=toBig(tr.total?.value??tr.value),transferDecimals=Number(tr.total?.decimals??tr.token?.decimals??decimals),factor=10**transferDecimals;
    const amountTokens=Number(amount)/factor;
    const isLarge=amount*1000n>=supplyRaw;
    const from=tr.from||{},to=tr.to||{},fromExchange=exchangeLabel(from),toExchange=exchangeLabel(to);
    if(isLarge){largeCount++;largeRaw+=amount;largeTransfers.push({timestamp:tr.timestamp,transaction_hash:tr.transaction_hash||null,amount_tokens:amountTokens,from:from.hash||null,from_label:from.name||null,to:to.hash||null,to_label:to.name||null});}
    if(fromExchange||toExchange){exchangeLabelCount++;if(toExchange)exchangeInRaw+=amount;if(fromExchange)exchangeOutRaw+=amount;}
   }
   const sampleTruncated=transferItems.length>=100;
   const payload={collector_version:3,chain:p.chain,contract_address:p.contract,total_supply_tokens:Number(supplyRaw)/scale,top_holders:top50,holder_sample_count:parsed.length,holder_sample_limit:50,
    transfer_sample:{sampled_at:observedAt,window_hours:24,returned_items:transferItems.length,recent_items_24h:recentCount,sample_truncated:sampleTruncated,large_transfer_threshold_pct_supply:0.1,large_transfer_count_24h:largeCount,large_transfer_volume_pct_supply_24h:pctRaw(largeRaw,supplyRaw),exchange_labeled_transfer_count_24h:exchangeLabelCount,exchange_labeled_inflow_pct_supply_24h:pctRaw(exchangeInRaw,supplyRaw),exchange_labeled_outflow_pct_supply_24h:pctRaw(exchangeOutRaw,supplyRaw),exchange_labeled_netflow_pct_supply_24h:pctRaw(exchangeInRaw-exchangeOutRaw,supplyRaw),large_transfers:largeTransfers.slice(0,20)}};
   const smallPayload={collector_version:3,chain:p.chain,contract_address:p.contract,holder_sample_count:parsed.length,holder_sample_limit:50,transfer_sample:payload.transfer_sample,common_holder_count:common.length};
   const base={asset_id:p.asset_id,source:"Blockscout",observed_at:observedAt,unit:"",quality_grade:"medium",stale_after_seconds:86400,is_derived:false,source_url:root,
    methodology:"Top-holder balances are a daily sample of the 50 largest addresses divided by token total supply, not circulating supply. Includes exchange, bridge, treasury, locked and contract addresses. Holder counts are explorer-reported addresses, not unique people, active users, retained users or cohort retention. Transfer data is the latest 100 explorer records, filtered to 24h; it is a sample, not complete exchange flows. Explorer labels are used only when explicitly present.",
    coverage:{chain:p.chain,contract_address:p.contract,holder_sample_count:parsed.length,holder_sample_limit:50,transfer_sample_count:transferItems.length,transfer_sample_truncated:sampleTruncated,exchange_label_count:exchangeLabelCount,common_holder_count:common.length},
    payload:smallPayload};
   const written:any[]=[
    {...base,metric:"holder_snapshot_status",value:1,unit:"status",quality_grade:"high",stale_after_seconds:86400,payload:{collector_version:3,status:"success",chain:p.chain,contract_address:p.contract}},
    {...base,metric:"top10_holder_concentration_pct",value:pctRaw(top10Raw,supplyRaw),unit:"percent",payload},
    {...base,metric:"top50_holder_concentration_pct",value:pctRaw(top50Raw,supplyRaw),unit:"percent"},
    {...base,metric:"top50_contract_holder_concentration_pct",value:pctRaw(contractRaw,supplyRaw),unit:"percent"},
    {...base,metric:"top50_eoa_holder_concentration_pct",value:pctRaw(eoaRaw,supplyRaw),unit:"percent"}
   ];
   const holderCount=Number(token.holders_count);
   if(Number.isFinite(holderCount))written.push({...base,metric:"holder_count",value:holderCount,unit:"addresses",quality_grade:"low",methodology:base.methodology+" This is an explorer address count, not a unique-user count, active-user measure or retention cohort."});
   if(commonChange!==null)written.push({...base,metric:"top50_common_holder_balance_change_24h_pct",value:commonChange,unit:"percent",quality_grade:common.length>=25?"medium":"low",payload:{...smallPayload,common_holder_count:common.length,common_holder_coverage_pct:common.length/50*100}});
   written.push({...base,metric:"sampled_large_transfer_count_24h",value:largeCount,unit:"transfers",quality_grade:"low"});
   written.push({...base,metric:"sampled_large_transfer_volume_pct_supply_24h",value:pctRaw(largeRaw,supplyRaw)??0,unit:"percent",quality_grade:"low"});
   if(exchangeLabelCount>0){
    written.push({...base,metric:"sampled_exchange_netflow_pct_supply_24h",value:pctRaw(exchangeInRaw-exchangeOutRaw,supplyRaw),unit:"percent",quality_grade:"low"});
    written.push({...base,metric:"sampled_exchange_inflow_pct_supply_24h",value:pctRaw(exchangeInRaw,supplyRaw),unit:"percent",quality_grade:sampleTruncated?"low":"medium"});
    written.push({...base,metric:"sampled_exchange_outflow_pct_supply_24h",value:pctRaw(exchangeOutRaw,supplyRaw),unit:"percent",quality_grade:sampleTruncated?"low":"medium"});
   }
   return {asset_id:p.asset_id,rows:written,error:null};
  }catch(e){const message=p.symbol+": "+String((e as Error).message||e);const statusRow={asset_id:p.asset_id,source:"Blockscout",metric:"holder_snapshot_status",observed_at:observedAt,value:0,unit:"status",quality_grade:"low",stale_after_seconds:3600,is_derived:false,source_url:root,methodology:"Blockscout holder snapshot failed; retry after one hour. No holder or exchange inference is made from the failure.",coverage:{chain:p.chain,contract_address:p.contract,holder_sample_count:0,transfer_sample_count:0},payload:{collector_version:3,status:"error",chain:p.chain,contract_address:p.contract,error:message}};return {asset_id:p.asset_id,rows:[statusRow],error:message};}
 }));
 for(const x of results){rows.push(...x.rows);if(x.error){errors.push(x.error);unavailable.push(x.asset_id);}}
 return {rows,skipped:false,tokens:staleTokens.length,total_tokens:HOLDER_TOKENS.length,errors,unavailable};
}

async function collectFundamentals(){
 const ids=FUNDAMENTAL_PROTOCOLS.map(x=>x.protocol_id);
 const latest=await dbRead("atlas_protocol_observations?select=protocol_id,observed_at,payload&metric=eq.protocol_fees_24h_usd&protocol_id=in.("+ids.join(",")+")&order=observed_at.desc&limit="+ids.length);
 const fresh=new Map<string,number>();
 for(const x of latest){const t=Date.parse(x.observed_at||"");if(x.payload?.collector_version===10&&Number.isFinite(t))fresh.set(x.protocol_id,Math.max(fresh.get(x.protocol_id)||0,t));}
 const ageMs=12*60*60*1000,nowMs=Date.now();
 if(ids.every(id=>fresh.has(id)&&nowMs-fresh.get(id)!<ageMs))
  return {rows:[],skipped:true,reason:"All curated protocol evidence snapshots are less than 12 hours old.",protocols:ids.length,errors:[],warnings:[]};
 const errors:string[]=[],rows:any[]=[];
 const results=await Promise.all(FUNDAMENTAL_PROTOCOLS.map(async p=>{
  const urls=[
   "https://api.llama.fi/protocol/"+p.slug,
   "https://api.llama.fi/summary/fees/"+p.slug+"?dataType=dailyFees",
   "https://api.llama.fi/summary/fees/"+p.slug+"?dataType=dailyRevenue",
   "https://api.llama.fi/summary/fees/"+p.slug+"?dataType=dailyHoldersRevenue"
  ];
  const responses=await Promise.all(urls.map(async url=>{
   try{const r=await fetch(url,{headers:{Accept:"application/json"},signal:timeout()});if(!r.ok)throw new Error("HTTP "+r.status+" from "+new URL(url).hostname);return await r.json();}
   catch(e){return {__error:String((e as Error).message||e)};}
  }));
  const [protocol,fees,revenue,holders]=responses;
  const localErrors=responses.filter(x=>x?.__error).map(x=>p.symbol+": "+x.__error);
  const warnings:string[]=[];
  const fees24=Number(fees?.total24h),revenue24=Number(revenue?.total24h),holders24=Number(holders?.total24h);
  const revenueExceedsFees=Number.isFinite(fees24)&&Number.isFinite(revenue24)&&revenue24>fees24*1.05;
  const holdersExceedRevenue=Number.isFinite(revenue24)&&Number.isFinite(holders24)&&holders24>revenue24*1.05;
  if(revenueExceedsFees)warnings.push(p.symbol+": 24h revenue exceeds 24h fees; revenue observations downgraded pending reconciliation.");
  if(holdersExceedRevenue)warnings.push(p.symbol+": 24h holders revenue exceeds 24h protocol revenue; holder-capture observations downgraded.");
  const tvlSeries=Array.isArray(protocol?.tvl)?protocol.tvl:[];
  const tvl=Number(tvlSeries.at(-1)?.totalLiquidityUSD);
  const observedAt=new Date().toISOString();
  const metrics=[
   ["protocol_tvl_usd",Number.isFinite(tvl)?tvl:null,"latest_snapshot",null,protocol?.methodologyURL||null,protocol?.methodology||null],
   ["protocol_fees_24h_usd",fees?.total24h,"rolling_24h",86400000,fees?.methodologyURL||fees?.methodologyUrl||null,fees?.methodology||null],
   ["protocol_fees_7d_usd",fees?.total7d,"rolling_7d",604800000,fees?.methodologyURL||fees?.methodologyUrl||null,fees?.methodology||null],
   ["protocol_fees_30d_usd",fees?.total30d,"rolling_30d",2592000000,fees?.methodologyURL||fees?.methodologyUrl||null,fees?.methodology||null],
   ["protocol_revenue_24h_usd",revenue?.total24h,"rolling_24h",86400000,revenue?.methodologyURL||revenue?.methodologyUrl||null,revenue?.methodology||null],
   ["protocol_revenue_7d_usd",revenue?.total7d,"rolling_7d",604800000,revenue?.methodologyURL||revenue?.methodologyUrl||null,revenue?.methodology||null],
   ["protocol_revenue_30d_usd",revenue?.total30d,"rolling_30d",2592000000,revenue?.methodologyURL||revenue?.methodologyUrl||null,revenue?.methodology||null],
   ["protocol_holders_revenue_24h_usd",holders?.total24h,"rolling_24h",86400000,holders?.methodologyURL||holders?.methodologyUrl||null,holders?.methodology||null],
   ["protocol_holders_revenue_7d_usd",holders?.total7d,"rolling_7d",604800000,holders?.methodologyURL||holders?.methodologyUrl||null,holders?.methodology||null],
   ["protocol_holders_revenue_30d_usd",holders?.total30d,"rolling_30d",2592000000,holders?.methodologyURL||holders?.methodologyUrl||null,holders?.methodology||null]
  ];
  let written=0;
  for(const [metric,rawValue,windowLabel,durationMs,methodologyUrl,providerMethodology] of metrics){
   if(rawValue===null||rawValue===undefined)continue;
   const value=Number(rawValue);if(!Number.isFinite(value))continue;
   const reconciliationWarning=(String(metric)==="protocol_revenue_24h_usd"&&revenueExceedsFees)||(String(metric)==="protocol_holders_revenue_24h_usd"&&(revenueExceedsFees||holdersExceedRevenue));
   const sourceIndex=String(metric)==="protocol_tvl_usd"?0:String(metric).includes("holders_revenue")?3:String(metric).includes("revenue")?2:1;
   const sourceUrl=urls[sourceIndex];
   const periodStart=typeof durationMs==="number"?new Date(Date.parse(observedAt)-durationMs).toISOString():null;
   rows.push({
    protocol_id:p.protocol_id,metric,observed_at:observedAt,period_start:periodStart,period_end:observedAt,
    window_label:windowLabel,value,unit:"USD",source:"DeFiLlama",source_url:sourceUrl,methodology_url:methodologyUrl,
    methodology:"DeFiLlama public API; "+windowLabel+". Protocol-level metric only. This observation is not assigned to a token asset and is not proof of token-holder value capture. "+p.relationship+(reconciliationWarning?" Reconciliation warning: "+warnings.join(" "):""),
    quality_grade:reconciliationWarning?"low":"medium",stale_after_seconds:172800,
    evidence_scope:"protocol_level",token_asset_id:null,token_linkage_status:"not_established",
    coverage:{protocol:p.name,protocol_slug:p.slug,watchlist_context_asset_id:p.watchlist_asset_id,relationship:p.relationship,evidence_scope:"protocol_level",token_linkage_status:"not_established"},
    payload:{collector_version:10,protocol:p.name,protocol_slug:p.slug,window_label:windowLabel,provider_methodology:providerMethodology,project_relationship:p.relationship,reconciliation_warning:reconciliationWarning?warnings.join(" "):null}
   });
   written++;
  }
  return {protocol_id:p.protocol_id,symbol:p.symbol,rows_written:written,errors:localErrors,warnings};
 }));
 for(const result of results)errors.push(...result.errors);
 const warnings=results.flatMap(x=>x.warnings||[]);
 return {rows,skipped:false,protocols:FUNDAMENTAL_PROTOCOLS.length,rows_written:rows.length,errors,warnings,results};
}

function makeBrief(a:any,q:any,btc:any,eth:any,regime:string,now:string,catalysts:any[]){
 q=q||{}; const ret=n(q.c)*100,btcRet=n(btc?.c)*100,ethRet=n(eth?.c)*100,relative=ret!==null&&btcRet!==null?ret-btcRet:null,volume=n(q.vv),bid=n(q.b),ask=n(q.k);
 const spread=bid&&ask&&ask>=bid?(ask-bid)/((ask+bid)/2)*10000:null;
 const reasons:string[]=[];let verdict="WAIT / GATHER EVIDENCE",score=50,confidence="low";
 const missing=["On-chain active-wallet and retention trend","Net exchange flows and large-holder flows","Protocol fees/revenue and token value capture","Upcoming unlocks/emissions and verified circulating supply","Current audit, admin-key and governance status","Multi-venue executable liquidity and depth"];
 if(a.identity_gate===true||a.identity_status==="blocked"){verdict="HARD STOP · IDENTITY";reasons.push("Token identity is explicitly blocked in the registry.");}
 else if(a.identity_status!=="verified"){verdict="IDENTITY UNVERIFIED · RESEARCH ONLY";reasons.push("Canonical contract or native-asset identity has not been confirmed from a first-party source. Symbol-only market attribution is disabled.");}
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
  const [volumeHistory,marketHistory]=await Promise.all([
   dbRead("atlas_observations?select=asset_id,metric,observed_at&source=eq.Crypto.com&metric=in.(spot_volume_24h_usd,spot_change_24h_pct)&order=observed_at.desc&limit=200"),
   dbRead("atlas_observations?select=asset_id,metric,observed_at&source=eq.Crypto.com&metric=in.(spot_price,spot_spread_bps)&order=observed_at.desc&limit=200")
  ]);
  const volumeSnapshotAt=new Map<string,number>(),marketSnapshotAt=new Map<string,number>();
  for(const x of volumeHistory){const t=Date.parse(x.observed_at||"");const k=x.asset_id+"|"+x.metric;if(Number.isFinite(t))volumeSnapshotAt.set(k,Math.max(volumeSnapshotAt.get(k)||0,t));}
  for(const x of marketHistory){const t=Date.parse(x.observed_at||"");const k=x.asset_id+"|"+x.metric;if(Number.isFinite(t))marketSnapshotAt.set(k,Math.max(marketSnapshotAt.get(k)||0,t));}
  const shouldStoreAt=(map:Map<string,number>,assetId:string,metric:string,intervalMs:number)=>{const k=assetId+"|"+metric,last=map.get(k)||0;if(!last||Date.now()-last>=intervalMs){map.set(k,Date.now());return true;}return false;};
  for(const a of assets){
   if(a.identity_gate===true||a.identity_status==="blocked"){briefs.push(makeBrief(a,null,btc,eth,regime,now,[]));continue;}
   if(a.identity_status!=="verified"){briefs.push(makeBrief(a,null,btc,eth,regime,now,[]));continue;}
   const q=find(String(a.symbol||"").toUpperCase());
   if(!q){briefs.push(makeBrief(a,null,btc,eth,regime,now,[]));continue;}
   const ts=Number(q.t),age=ts>0?(Date.now()-ts)/1000:Infinity;
   if(age< -30||age>900){briefs.push(makeBrief(a,null,btc,eth,regime,now,[]));continue;}
   const price=n(q.a),change=n(q.c),volume=n(q.vv),bid=n(q.b),ask=n(q.k);
   if(!(price&&price>0)){briefs.push(makeBrief(a,null,btc,eth,regime,now,[]));continue;}matched++;
   const spread=bid&&ask&&ask>=bid?(ask-bid)/((ask+bid)/2)*10000:null;
   const common={asset_id:a.asset_id,source:"Crypto.com",observed_at:now,quality_grade:"medium",stale_after_seconds:900,is_derived:false,source_url:"https://exchange-developer.crypto.com/exchange/v1/docs/api/rest-single-page/",methodology:"Single-venue public spot ticker, exact instrument symbol match. Not consolidated liquidity and not contract identity verification.",coverage:{venue:"Crypto.com Exchange",instrument:q.i,identity_status:a.identity_status,age_seconds:Math.round(age)}};
   const add=(metric:string,value:number|null,unit:string,derived=false)=>{if(value===null||!Number.isFinite(value))return;let sampling=null;if(metric==="spot_volume_24h_usd"||metric==="spot_change_24h_pct"){if(!shouldStoreAt(volumeSnapshotAt,a.asset_id,metric,23*60*60*1000))return;sampling=24;}else if(metric==="spot_price"||metric==="spot_spread_bps"){if(!shouldStoreAt(marketSnapshotAt,a.asset_id,metric,55*60*1000))return;sampling=1;}observations.push({...common,metric,value,unit,is_derived:derived,...(sampling?{payload:{sampling_interval_hours:sampling}}:{})});};
   add("spot_price",price,q.i.endsWith("_USDT")?"USDT":"USD");add("spot_change_24h_pct",change===null?null:change*100,"percent",true);add("spot_volume_24h_usd",volume,"USD");add("spot_spread_bps",spread,"basis_points",true);
   const relative=change!==null&&btcRet!==null?change*100-btcRet*100:null;
   if(change!==null&&relative!==null&&change*100<=-8&&relative<=-5){const day=now.slice(0,10);alerts.push({dedupe_key:"rel-underperform:"+a.asset_id+":"+day,rule_id:"relative_underperformance_24h",rule_version:"1",asset_id:a.asset_id,severity:relative<=-10?"warning":"watch",title:a.symbol+" underperforming BTC",message:"24h return "+(change*100).toFixed(2)+"%; relative to BTC "+relative.toFixed(2)+" percentage points. Review trigger only.",observed_value:{asset_return_pct:change*100,btc_return_pct:btcRet*100,relative_pct_points:relative},sources:["Crypto.com"],quality_notes:["Single exchange venue","24h ticker change does not establish cause"],status:"open"});}
   briefs.push(makeBrief(a,q,btc,eth,regime,now,[]));
  }
  const feedResults=await Promise.all([["https://www.coindesk.com/arc/outboundfeeds/rss/","CoinDesk"],["https://decrypt.co/feed","Decrypt"]].map(async([url,source])=>{
   try{
    const r=await fetch(url,{signal:timeout(),headers:{Accept:"application/rss+xml, application/xml, text/xml"}});
    if(!r.ok)throw new Error(source+" RSS HTTP "+r.status);
    return {source,url,items:feedItems(await r.text(),source).slice(0,40),error:null};
   }catch(e){return {source,url,items:[],error:String((e as Error).message||e)};}
  }));
  for(const feed of feedResults){
   if(feed.error){errors.push(feed.error);continue;}
   for(const item of feed.items){
    const a=assets.find((x:any)=>matches(x,item.title));
    news.push({content_hash:feed.source+":"+hash(feed.source+"|"+item.url),source:feed.source,title:item.title.slice(0,500),url:item.url,published_at:item.published_at||now,asset_id:a?.asset_id||null,category:category(item.title),sentiment:sentiment(item.title),relevance_score:a?0.65:0.15,evidence:{matching:"headline_keyword",methodology:"RSS headline classification only; no causal claim",feed:feed.url}});
   }
  }
  const fundamentals=await collectFundamentals();
  errors.push(...(fundamentals.errors||[]));
  const derivatives=await collectDerivatives();
  errors.push(...(derivatives.errors||[]));
  const holders=await collectHolderSnapshots();
  errors.push(...(holders.errors||[]));
  let tokenEconomics:any={observations_written:0,warnings:[],error:null};
  try{
   const economicsResponse=await fetch(SUPABASE_URL+"/functions/v1/atlas-token-economics",{method:"POST",headers:{...headers(),"Content-Type":"application/json","x-atlas-secret":supplied},body:"{}",signal:timeout(30000)});
   const economicsBody=await economicsResponse.json();
   if(!economicsResponse.ok||economicsBody?.ok!==true)throw new Error(economicsBody?.error||"Token economics collector HTTP "+economicsResponse.status);
   tokenEconomics=economicsBody;
  }catch(e){tokenEconomics.error=String((e as Error).message||e);errors.push("Token economics collector: "+tokenEconomics.error);}

  const byAsset=new Map<string,any[]>();for(const item of news){if(item.asset_id){if(!byAsset.has(item.asset_id))byAsset.set(item.asset_id,[]);byAsset.get(item.asset_id)!.push({source:item.source,title:item.title,url:item.url,published_at:item.published_at,category:item.category,sentiment:item.sentiment,classification:"headline lead only"});}}
  for(const b of briefs){b.catalysts=(byAsset.get(b.asset_id)||[]).slice(0,5);if(b.catalysts.length)b.reasons.push("Headline matches found: "+b.catalysts.length+". Treat as leads; causal attribution is not established.");}
  const newsWritten=await dbInsertOnly("atlas_news_events",news,"content_hash");
  const latestBriefs=await dbRead("atlas_decision_briefs?select=asset_id,as_of&order=as_of.desc&limit=100");
  const briefLatestAt=new Map<string,number>();
  for(const x of latestBriefs){const t=Date.parse(x.as_of||"");if(Number.isFinite(t))briefLatestAt.set(x.asset_id,Math.max(briefLatestAt.get(x.asset_id)||0,t));}
  const briefsToWrite=briefs.filter(x=>{const t=briefLatestAt.get(x.asset_id)||0;return !t||Date.now()-t>=60*60*1000;});
  const quotesWritten=await dbWrite("atlas_observations",observations,"asset_id,source,metric,observed_at");
  const fundamentalsWritten=await dbWrite("atlas_protocol_observations",fundamentals.rows||[],"protocol_id,metric,observed_at");
  const derivativesWritten=await dbWrite("atlas_observations",derivatives.rows||[],"asset_id,source,metric,observed_at");
  const holderRowsWritten=await dbWrite("atlas_observations",holders.rows||[],"asset_id,source,metric,observed_at");
  const briefsWritten=await dbWrite("atlas_decision_briefs",briefsToWrite,"asset_id,as_of");
  const alertsCreated=await dbInsertOnly("atlas_alerts",alerts,"dedupe_key");
  const finishedAt=new Date().toISOString();
  const rssErrors=errors.filter(x=>/RSS|CoinDesk|Decrypt/i.test(x));
  const providerHealth=[
   {provider:"Crypto.com",status:matched<assets.filter((x:any)=>x.identity_status==="verified"&&x.identity_gate!==true).length?"partial":"success",requests_made:1,rows_written:quotesWritten,http_429_count:0,retry_count:0,error_summary:null,metadata:{matched_quotes:matched,eligible_assets:assets.filter((x:any)=>x.identity_status==="verified"&&x.identity_gate!==true).length}},
   {provider:"CoinDesk + Decrypt RSS",status:rssErrors.length?"partial":"success",requests_made:2,rows_written:newsWritten,http_429_count:rssErrors.filter(x=>/429/.test(x)).length,retry_count:0,error_summary:rssErrors.join(" | ").slice(0,500)||null,metadata:{items_seen:news.length}},
   {provider:"DefiLlama",status:fundamentals.skipped?"skipped":(fundamentals.errors||[]).length||(fundamentals.warnings||[]).length?"partial":"success",requests_made:fundamentals.requests||0,rows_written:fundamentalsWritten,http_429_count:(fundamentals.errors||[]).filter((x:string)=>/429/.test(x)).length,retry_count:0,error_summary:[...(fundamentals.errors||[]),...(fundamentals.warnings||[])].join(" | ").slice(0,500)||null,metadata:{protocols:fundamentals.protocols||0,skipped:Boolean(fundamentals.skipped)}},
   {provider:"Binance Futures",status:derivatives.skipped?"skipped":(derivatives.errors||[]).length?"partial":"success",requests_made:derivatives.requests||0,rows_written:derivativesWritten,http_429_count:(derivatives.errors||[]).filter((x:string)=>/429/.test(x)).length,retry_count:0,error_summary:(derivatives.errors||[]).join(" | ").slice(0,500)||null,metadata:{pairs:derivatives.pairs||0,unavailable:derivatives.unavailable||[],skipped:Boolean(derivatives.skipped)}},
   {provider:"Blockscout",status:holders.skipped?"skipped":(holders.errors||[]).length?"partial":"success",requests_made:holders.requests||0,rows_written:holderRowsWritten,http_429_count:(holders.errors||[]).filter((x:string)=>/429/.test(x)).length,retry_count:0,error_summary:(holders.errors||[]).join(" | ").slice(0,500)||null,metadata:{tokens:holders.tokens||0,unavailable:holders.unavailable||[],skipped:Boolean(holders.skipped)}},
   {provider:"Token economics RPCs",status:tokenEconomics.error?"failed":(tokenEconomics.warnings||[]).length?"partial":"success",requests_made:1,rows_written:(tokenEconomics.observations_written||0)+(tokenEconomics.events_written||0),http_429_count:(tokenEconomics.warnings||[]).filter((x:string)=>/429/.test(x)).length,retry_count:0,error_summary:([tokenEconomics.error,...(tokenEconomics.warnings||[])].filter(Boolean).join(" | ")).slice(0,500)||null,metadata:{observations_written:tokenEconomics.observations_written||0,events_written:tokenEconomics.events_written||0,sources:tokenEconomics.sources||[]}}
  ];
  const providerRuns=providerHealth.map(p=>({provider:p.provider,job_name:"atlas-agent-loop",started_at:started,finished_at:finishedAt,status:p.status,requests_made:p.requests_made||0,rows_written:p.rows_written||0,http_429_count:p.http_429_count||0,retry_count:p.retry_count||0,error_summary:p.error_summary,metadata:p.metadata||{}}));
  const providerRunsWritten=await dbWrite("atlas_provider_runs",providerRuns);
  const runStatus=errors.length||providerHealth.some(p=>p.status==="partial"||p.status==="failed")?"partial":"success";
  const run={started_at:started,finished_at:finishedAt,status:runStatus,assets_seen:assets.length,quotes_written:quotesWritten,briefs_written:briefsWritten,news_written:newsWritten,errors,metadata:{provider_runs_written:providerRunsWritten,provider_health:providerHealth,matched_quotes:matched,market_provider:"Crypto.com",news_sources:["CoinDesk","Decrypt"],market_regime:regime,alerts_created:alertsCreated,fundamentals_protocols:fundamentals.protocols||0,fundamentals_written:fundamentalsWritten,briefs_considered:briefs.length,briefs_skipped:briefs.length-briefsToWrite.length,fundamentals_skipped:Boolean(fundamentals.skipped),fundamentals_errors:fundamentals.errors||[],fundamentals_warnings:fundamentals.warnings||[],derivatives_pairs:derivatives.pairs||0,derivatives_written:derivativesWritten,derivatives_skipped:Boolean(derivatives.skipped),derivatives_unavailable:derivatives.unavailable||[],derivatives_errors:derivatives.errors||[],holder_tokens:holders.tokens||0,holder_rows_written:holderRowsWritten,holder_skipped:Boolean(holders.skipped),holder_unavailable:holders.unavailable||[],holder_errors:holders.errors||[],token_economics_written:tokenEconomics.observations_written||0,token_economics_events_written:tokenEconomics.events_written||0,token_economics_warnings:tokenEconomics.warnings||[],token_economics_error:tokenEconomics.error||null,execution_mode:"PAPER_ONLY"}};
  await dbWrite("atlas_agent_runs",[run]);
  return new Response(JSON.stringify({ok:true,...run,market_regime:regime,source:"LIVE_PUBLIC_DATA",execution:"PAPER_ONLY"}),{headers:{"Content-Type":"application/json"}});
 }catch(e){return new Response(JSON.stringify({ok:false,error:String((e as Error).message||e)}),{status:502,headers:{"Content-Type":"application/json"}});}
});
