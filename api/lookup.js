const CHAINS = {
  ethereum:{id:1,host:"https://eth.blockscout.com",label:"Ethereum",native_symbol:"ETH"},
  base:{id:8453,host:"https://base.blockscout.com",label:"Base",native_symbol:"ETH"},
  arbitrum:{id:42161,host:"https://arbitrum.blockscout.com",label:"Arbitrum",native_symbol:"ETH"},
  optimism:{id:10,host:"https://optimism.blockscout.com",label:"Optimism",native_symbol:"ETH"},
  polygon:{id:137,host:"https://polygon.blockscout.com",label:"Polygon",native_symbol:"POL"},
  avalanche:{id:43114,host:"https://avalanche.blockscout.com",label:"Avalanche",native_symbol:"AVAX"},
};
const timeout=ms=>AbortSignal.timeout(ms);
async function get(url,ms=4500){
  const r=await fetch(url,{headers:{accept:"application/json","user-agent":"ATLAS-Research/1.0 (+https://atlas-meta-scout.vercel.app)"},signal:timeout(ms)});
  if(!r.ok)throw new Error("HTTP "+r.status+" from "+new URL(url).hostname);
  return r.json();
}
const safe=async(url,ms)=>{try{return await get(url,ms)}catch(e){return {__error:String(e.message||e)}}};
const SB_URL=process.env.SUPABASE_URL||process.env.NEXT_PUBLIC_SUPABASE_URL;
const SB_KEY=process.env.SUPABASE_ANON_KEY||process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const safeDb=async(path)=>{try{
  if(!SB_URL||!SB_KEY)throw new Error("Supabase read configuration unavailable");
  const url=SB_URL.replace(/\/$/,"")+"/rest/v1/"+path;
  const r=await fetch(url,{headers:{apikey:SB_KEY,Authorization:"Bearer "+SB_KEY,accept:"application/json"},signal:timeout(5000)});
  if(!r.ok)throw new Error("Supabase HTTP "+r.status);
  return await r.json();
}catch(e){return {__error:String(e.message||e)}}};
const err=x=>x&&x.__error?x.__error:null;
const flag=v=>v==null?null:(String(v)==="1"||v===true);
const n=x=>{const v=Number(x);return Number.isFinite(v)?v:null};
function formatUnits(raw,decimals=18){if(raw==null)return null;try{const d=Math.min(36,Math.max(0,Number(decimals)||0)),s=BigInt(String(raw)).toString();if(!d)return s;const p=s.padStart(d+1,"0"),whole=p.slice(0,-d),frac=p.slice(-d).replace(/0+$/,"");return whole+(frac?"."+frac:"");}catch{return String(raw);}}
const norm=s=>String(s||"").toLowerCase().replace(/[^a-z0-9]/g,"");
const slug=s=>String(s||"").toLowerCase().replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"").slice(0,70);
const chainForDex=id=>({ethereum:"ethereum",base:"base",arbitrum:"arbitrum",optimism:"optimism",polygon:"polygon",avalanche:"avalanche",solana:"solana"}[String(id||"").toLowerCase()]||null);
const PROTOCOL_MAP = {
  "ethereum:0x514910771af9ca656af840dff83e8264ecf986ca": {slug:"chainlink",name:"Chainlink",symbol:"LINK",relationship:"Exact LINK contract maps to Chainlink as protocol research context only. Chainlink network fees/revenue are not LINK-holder cash flow or proof of token value capture."},
  "ethereum:0xfaba6f8e4a5e8ab82f62fe7c39859fa577269be3": {slug:"ondo-finance",name:"Ondo Finance",symbol:"ONDO",relationship:"Exact ONDO contract maps to Ondo Finance as protocol research context only. Parent-protocol metrics span multiple RWA products and chains; gross fees are not ONDO-holder revenue or proof of token value capture."},
  "base:0xacfe6019ed1a7dc6f7b508c02d1b04ec88cc21bf": {slug:"venice",name:"Venice",symbol:"VVV",relationship:"Exact VVV contract maps to Venice as protocol research context only. Project activity and revenue are not automatically equivalent to VVV-holder value capture."},
  "solana:rndrizKT3MK1iimdxRdWabcF7Zg7AR5T4nud4EkHBof": {slug:"render-network-bme",name:"Render Network BME",symbol:"RENDER",relationship:"Exact Solana RENDER mint maps to Render Network BME as protocol research context only; legacy Ethereum RNDR is excluded. Gross job fees are not RENDER-holder cash flow. Burn evidence must be verified separately on-chain."}
};
const protocolMappingFor=(chainKey,address)=>PROTOCOL_MAP[(chainKey||"")+":"+(chainKey==="solana"?address:String(address||"").toLowerCase())]||null;
function send(res,status,body){res.setHeader("Content-Type","application/json; charset=utf-8");res.setHeader("Cache-Control","private, no-store");return res.status(status).json(body);}
async function walletEvm(address,chain){
  const base=chain.host;
  const [account,tx,transfers,tokens]=await Promise.all([
    safe(base+"/api/v2/addresses/"+address),
    safe(base+"/api/v2/addresses/"+address+"/transactions"),
    safe(base+"/api/v2/addresses/"+address+"/token-transfers?type=ERC-20"),
    safe(base+"/api/v2/addresses/"+address+"/tokens?type=ERC-20")
  ]);
  const items=Array.isArray(tx?.items)?tx.items:[];
  const days=[...new Set(items.map(x=>x.timestamp?.slice(0,10)).filter(Boolean))].sort();
  const counterparties=new Map();
  for(const t of transfers?.items||[]){
    const from=t.from?.hash?.toLowerCase(),to=t.to?.hash?.toLowerCase();
    const other=from===address.toLowerCase()?to:from;
    if(other)counterparties.set(other,(counterparties.get(other)||0)+1);
  }
  const tokenBalances=Array.isArray(tokens?.items)?tokens.items.slice(0,20).map(x=>({symbol:x.token?.symbol,name:x.token?.name,balance:formatUnits(x.value,x.token?.decimals),decimals:x.token?.decimals,token:x.token?.address_hash})): [];
  return {
    address,chain:chain.label,native_balance:formatUnits(account?.coin_balance,18),native_symbol:chain.native_symbol||"ETH",
    transactions_sampled:items.length,validated_transactions_with_timestamp:items.filter(x=>!!x.timestamp).length,active_days_in_sample:items.length>0&&days.length===0?null:days.length,activity_dates:days,
    latest_transaction:items[0]?.timestamp||null,top_counterparties:[...counterparties].sort((a,b)=>b[1]-a[1]).slice(0,10).map(([address,transfers])=>({address,transfers})),
    token_balances:tokenBalances,
    provider_errors:{account:err(account),transactions:err(tx),token_transfers:err(transfers),token_balances:err(tokens)},
    coverage:"Recent indexed explorer sample only (up to 50 transactions/transfers); active days are not network-wide retention."
  };
}
async function walletSol(address){
  const rpc="https://api.mainnet-beta.solana.com";
  const post=async(method,params)=>{const r=await fetch(rpc,{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({jsonrpc:"2.0",id:1,method,params}),signal:timeout(9000)});if(!r.ok)throw new Error("Solana RPC HTTP "+r.status);const j=await r.json();if(j.error)throw new Error(j.error.message||"Solana RPC error");return j.result;};
  const [sigs,tokens,bal]=await Promise.all([
    post("getSignaturesForAddress",[address,{limit:50}]),
    post("getTokenAccountsByOwner",[address,{programId:"TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA"},{encoding:"jsonParsed"}]),
    post("getBalance",[address])
  ]);
  const dates=[...new Set((sigs||[]).map(x=>new Date(x.blockTime*1000).toISOString().slice(0,10)))].sort();
  return {address,chain:"Solana",native_balance:(bal?.value||0)/1e9,native_symbol:"SOL",transactions_sampled:(sigs||[]).length,active_days_in_sample:dates.length,activity_dates:dates,latest_transaction:sigs?.[0]?.blockTime?new Date(sigs[0].blockTime*1000).toISOString():null,token_balances:(tokens?.value||[]).slice(0,20).map(x=>({mint:x.account.data.parsed.info.mint,amount:x.account.data.parsed.info.tokenAmount.uiAmountString})),coverage:"Recent 50 signatures and current SPL token accounts from public Solana RPC; not full-history retention."};
}
async function tokenLookup(address){
  const pairsData=await safe("https://api.dexscreener.com/latest/dex/tokens/"+address);
  const addressEquals=(candidate,chainId)=>String(chainId||"").toLowerCase()==="solana"?String(candidate||"")===address:String(candidate||"").toLowerCase()===address.toLowerCase();
  const pairs=(pairsData?.pairs||[]).filter(p=>addressEquals(p.baseToken?.address,p.chainId)||addressEquals(p.quoteToken?.address,p.chainId));
  pairs.sort((a,b)=>(n(b.liquidity?.usd)||0)-(n(a.liquidity?.usd)||0));
  const p=pairs[0]||null;
  if(!p)return {kind:"token",address,found:false,error:err(pairsData)||"No exact contract match found on DexScreener. Confirm chain and address."};
  const baseIsToken=addressEquals(p.baseToken.address,p.chainId);
  const token=baseIsToken?p.baseToken:p.quoteToken;
  const chainKey=chainForDex(p.chainId),chain=chainKey==="solana"?{id:null,host:null,label:"Solana"}:(chainKey?CHAINS[chainKey]:null);
  const protocolMapping=protocolMappingFor(chainKey,address);
  const protocolSlug=protocolMapping?.slug||null;
  const [protocolRegistryResult,protocolObservationsResult,contract,holders,tokenInfo,transfers,securityResult,perp,oi,oiHist,repoSearch]=await Promise.all([
    protocolSlug?safeDb("atlas_protocol_registry?select=protocol_id,protocol_name,defillama_slug,official_url,watchlist_asset_id,chain_scope,token_linkage_status,relationship_note,linkage_evidence_url&defillama_slug=eq."+encodeURIComponent(protocolSlug)+"&enabled=eq.true&limit=1"):Promise.resolve([]),
    protocolSlug?safeDb("atlas_protocol_observations?select=protocol_id,metric,observed_at,period_start,period_end,window_label,value,unit,source,source_url,methodology_url,quality_grade,evidence_scope,token_linkage_status&protocol_id=eq."+encodeURIComponent(protocolSlug)+"&order=observed_at.desc&limit=100"):Promise.resolve([]),
    chain?.id?safe("https://sourcify.dev/server/v2/contract/"+chain.id+"/"+address+"?fields=match,creationMatch,chainId,address,metadata"):Promise.resolve(null),
    chain?.host?safe(chain.host+"/api/v2/tokens/"+address+"/holders?items_count=50"):Promise.resolve(null),
    chain?.host?safe(chain.host+"/api/v2/tokens/"+address):Promise.resolve(null),
    chain?.host?safe(chain.host+"/api/v2/tokens/"+address+"/transfers?items_count=50"):Promise.resolve(null),
    chain?.id?safe("https://api.gopluslabs.io/api/v1/token_security/"+chain.id+"?contract_addresses="+address.toLowerCase()):(chainKey==="solana"?safe("https://api.gopluslabs.io/api/v1/solana/token_security?contract_addresses="+address):Promise.resolve(null)),
    safe("https://fapi.binance.com/fapi/v1/premiumIndex?symbol="+encodeURIComponent(token.symbol.toUpperCase()+"USDT")),
    safe("https://fapi.binance.com/fapi/v1/openInterest?symbol="+encodeURIComponent(token.symbol.toUpperCase()+"USDT")),
    safe("https://fapi.binance.com/futures/data/openInterestHist?symbol="+encodeURIComponent(token.symbol.toUpperCase()+"USDT")+"&period=1d&limit=7"),
    safe("https://api.github.com/search/repositories?q="+encodeURIComponent(token.name+" crypto blockchain")+"&sort=updated&per_page=5")
  ]);
  const protocolRegistry=Array.isArray(protocolRegistryResult)?protocolRegistryResult[0]||null:null;
  const protocolObservations=Array.isArray(protocolObservationsResult)?protocolObservationsResult:[];
  const protocolOk=!!(protocolMapping&&protocolRegistry&&protocolRegistry.protocol_id===protocolSlug);
  const latestMetric=(metric,windowLabel)=>{const row=protocolObservations.find(x=>x.metric===metric&&x.window_label===windowLabel);return row?n(row.value):null;};
  const securityData=securityResult&&!securityResult.__error?(securityResult.result?.[address.toLowerCase()]||securityResult.result?.[address]||null):null;
  const security={available:!!securityData,provider:"GoPlus Security",open_source:flag(securityData?.is_open_source),proxy:flag(securityData?.is_proxy),honeypot:flag(securityData?.is_honeypot),cannot_buy:flag(securityData?.cannot_buy),cannot_sell_all:flag(securityData?.cannot_sell_all),mintable:flag(securityData?.is_mintable??securityData?.mintable?.status),freezable:flag(securityData?.freezable?.status),closable:flag(securityData?.closable?.status),non_transferable:flag(securityData?.non_transferable),metadata_mutable:flag(securityData?.metadata_mutable?.status??securityData?.metadata_mutable),buy_tax_pct:n(securityData?.buy_tax)==null?null:n(securityData.buy_tax)*100,sell_tax_pct:n(securityData?.sell_tax)==null?null:n(securityData.sell_tax)*100,transfer_tax_pct:n(securityData?.transfer_tax)==null?null:n(securityData.transfer_tax)*100,holder_count:n(securityData?.holder_count),creator_address:securityData?.creator_address||null,creator_share_pct:n(securityData?.creator_percent)==null?null:n(securityData.creator_percent)*100,top_holders:(securityData?.holders||[]).slice(0,5).map(h=>({address:h.address,tag:h.tag||null,share_pct:n(h.percent)==null?null:n(h.percent)*100,is_contract:h.is_contract===1,is_locked:h.is_locked===1})),provider_error:err(securityResult),note:"Automated risk intelligence, not a third-party audit or a guarantee of safety."};
  const holderItems=Array.isArray(holders?.items)?holders.items:[];
  const totalSupply=n(tokenInfo?.total_supply);
  const top10Raw=holderItems.slice(0,10).reduce((s,h)=>s+(n(h.value)||0),0);
  const transferItems=Array.isArray(transfers?.items)?transfers.items:[];
  const nowMs=Date.now(),active24=new Set(),active7d=new Set(),exchangeNet={in:0,out:0,count:0};
  const exchangeName=/binance|coinbase|kraken|okx|bybit|kucoin|bitfinex|crypto\.com|gate\.io|bitget/i;
  const topTransfers=transferItems.slice(0,15).map(t=>({from:t.from?.hash,to:t.to?.hash,from_label:t.from?.name||null,to_label:t.to?.name||null,amount:formatUnits(t.total?.value,t.token?.decimals)??null,token:t.token?.symbol||token.symbol,timestamp:t.timestamp||null})).sort((a,b)=>(Number(b.amount)||0)-(Number(a.amount)||0));
  for(const t of transferItems){const when=Date.parse(t.timestamp||0),from=t.from?.hash,to=t.to?.hash;if(when>nowMs-86400000){if(from)active24.add(from);if(to)active24.add(to);}if(when>nowMs-7*86400000){if(from)active7d.add(from);if(to)active7d.add(to);}const fromEx=exchangeName.test(t.from?.name||""),toEx=exchangeName.test(t.to?.name||"");if(fromEx||toEx){const amount=n(formatUnits(t.total?.value,t.token?.decimals))||0;if(fromEx&&!toEx)exchangeNet.out+=amount;if(toEx&&!fromEx)exchangeNet.in+=amount;exchangeNet.count++;}}
  const top10Pct=totalSupply&&totalSupply>0?top10Raw/totalSupply*100:null;
  const repo=(repoSearch?.items||[]).find(x=>!x.fork)||null;
  let commits30d=null;
  if(repo){const c=await safe("https://api.github.com/repos/"+repo.full_name+"/commits?since="+encodeURIComponent(new Date(Date.now()-30*86400000).toISOString())+"&per_page=100");if(Array.isArray(c))commits30d=c.length;}
  const dailyOI=Array.isArray(oiHist)?oiHist:[];let oiChange=null;
  if(dailyOI.length>=2){const first=n(dailyOI[0].sumOpenInterestValue),last=n(dailyOI[dailyOI.length-1].sumOpenInterestValue);if(first&&last)oiChange=(last/first-1)*100;}
  return {
    kind:"token",found:true,address,token:{name:token.name,symbol:token.symbol,chain:p.chainId,chain_name:chain?.label||p.chainId},
    market:{price_usd:n(p.priceUsd),liquidity_usd:n(p.liquidity?.usd),fdv_usd:n(p.fdv),market_cap_usd:n(p.marketCap),volume_24h_usd:n(p.volume?.h24),volume_7d_usd:null,change_24h_pct:n(p.priceChange?.h24),change_6h_pct:n(p.priceChange?.h6),pair:p.url,dex:p.dexId,created_at:p.pairCreatedAt?new Date(p.pairCreatedAt).toISOString():null},
    protocol:{matched:!!protocolOk,evidence_scope:protocolOk?"protocol_level":null,token_linkage_status:protocolOk?(protocolRegistry.token_linkage_status||"not_established"):null,value_capture_status:protocolOk?"not_established":null,name:protocolOk?protocolRegistry.protocol_name:null,slug:protocolOk?protocolRegistry.defillama_slug:null,relationship:protocolOk?protocolRegistry.relationship_note:null,official_url:protocolOk?protocolRegistry.official_url:null,chain_scope:protocolOk?protocolRegistry.chain_scope:null,tvl_usd:protocolOk?latestMetric("protocol_tvl_usd","latest_snapshot"):null,chain_tvl:null,fees_24h_usd:protocolOk?latestMetric("protocol_fees_24h_usd","rolling_24h"):null,fees_7d_usd:protocolOk?latestMetric("protocol_fees_7d_usd","rolling_7d"):null,fees_30d_usd:protocolOk?latestMetric("protocol_fees_30d_usd","rolling_30d"):null,revenue_24h_usd:protocolOk?latestMetric("protocol_revenue_24h_usd","rolling_24h"):null,revenue_7d_usd:protocolOk?latestMetric("protocol_revenue_7d_usd","rolling_7d"):null,revenue_30d_usd:protocolOk?latestMetric("protocol_revenue_30d_usd","rolling_30d"):null,holders_revenue_24h_usd:protocolOk?latestMetric("protocol_holders_revenue_24h_usd","rolling_24h"):null,holders_revenue_7d_usd:protocolOk?latestMetric("protocol_holders_revenue_7d_usd","rolling_7d"):null,holders_revenue_30d_usd:protocolOk?latestMetric("protocol_holders_revenue_30d_usd","rolling_30d"):null,source:protocolOk?"Scheduled DeFiLlama historical evidence feed":"No exact curated mapping",data_status:protocolOk?(protocolObservations.length?"available":"waiting_for_first_snapshot"):"not_mapped",latest_observed_at:protocolOk?protocolObservations[0]?.observed_at||null:null,snapshot_count:protocolOk?protocolObservations.length:0,history:protocolOk?protocolObservations:[],warning:protocolOk?"PROTOCOL CONTEXT ONLY — NOT TOKEN VALUE CAPTURE. These are scheduled historical snapshots, not live API values; protocol fees and revenue do not establish token-holder cash flow. "+protocolRegistry.relationship_note:"No project metrics are attributed from token name alone. Only exact chain + contract mappings are accepted."},
    holders:{sampled:holderItems.length,total_supply:tokenInfo?.total_supply||null,top10_share_pct:top10Pct,top_holders:holderItems.slice(0,10).map(h=>({address:h.address?.hash||null,quantity:h.value,share_pct:n(h.value)&&totalSupply?n(h.value)/totalSupply*100:null})),source:chain?"Blockscout explorer":"Unavailable for this chain",coverage:"Top-holder endpoint address sample only; not unique users, active users or retention. Labels/exchange attribution may be absent."},
    activity:{transfers_sampled:transferItems.length,unique_addresses_24h_sample:active24.size,unique_addresses_7d_sample:active7d.size,labelled_exchange_transfers_sample:exchangeNet.count,labelled_exchange_in_sample:exchangeNet.in,labelled_exchange_out_sample:exchangeNet.out,largest_recent_transfers:topTransfers,source:chain?"Blockscout indexed token transfers":"Unavailable for this chain",coverage:"Recent 50 indexed token transfers only. Distinct addresses are sampled addresses, not unique people, active-user cohorts or retention. Exchange-labelled transfers are not complete centralized-exchange netflows or market-wide flows.",provider_error:err(transfers)},
    derivatives:{binance_symbol:token.symbol.toUpperCase()+"USDT",funding_rate:n(perp?.lastFundingRate),open_interest_contracts:n(oi?.openInterest),open_interest_usd:n(perp?.markPrice)&&n(oi?.openInterest)?n(perp.markPrice)*n(oi.openInterest):null,open_interest_change_7d_pct:oiChange,source:"Binance USD-M public futures endpoints",availability:err(perp)||err(oi)||null},
    security,
    contract:{verified:!!(contract&&!contract.__error&&(contract.match||contract.creationMatch)||tokenInfo?.is_verified),match:contract?.match|| (tokenInfo?.is_verified?"explorer_verified":null),creation_match:contract?.creationMatch||null,chain_id:chain?.id||null,source:"Sourcify API v2 + Blockscout token metadata",audit_status:"not independently verified",note:"Source-code verification is not a security audit. Audit scope and findings require a primary audit report."},
    development:{repository:repo?repo.full_name:null,url:repo?.html_url||null,stars:repo?.stargazers_count??null,updated_at:repo?.updated_at||null,commits_30d:commits30d,source:"GitHub public API",note:"Repository matching is heuristic; verify the official repository before relying on activity."},
    unlocks:{status:"not_available_from_a reliable free keyless API",next_unlock:null,emissions:null,note:"No unlock date is inferred. Tokenomist API access is paid; verify project vesting documentation and public schedules."},
    evidence_gaps:[...(!protocolOk?["No exact curated chain + contract mapping to a DeFiLlama protocol; project economics intentionally withheld"]:[]),...(!holderItems.length?["Top-holder concentration unavailable"]:[]),...(transferItems.length===0?["Token transfer activity sample unavailable"]:[]),...(!contract||contract.__error?["Contract verification lookup unavailable"]:[]),...(!repo?["Official development repository not identified"]:[]),"Daily active-wallet growth and retention require a chain-specific indexed dataset; DEX pair data is not a substitute.","Exchange netflows require labelled exchange wallets; raw transfers alone cannot establish exchange flows.","Unlock/emission calendar requires primary vesting data or a licensed provider."],
    sources:[{name:"DexScreener",url:"https://dexscreener.com"},{name:"DeFiLlama",url:"https://api-docs.defillama.com/"},{name:"Sourcify",url:"https://docs.sourcify.dev/docs/api/"},{name:"GoPlus Security",url:"https://docs.gopluslabs.io/reference/api-overview"},{name:"GitHub",url:"https://docs.github.com/en/rest"}]
  };
}
module.exports=async function handler(req,res){
  if(req.method!=="POST")return send(res,405,{error:"POST only"});
  const q=String(req.body?.q||"").trim(),type=String(req.body?.type||"auto"),chainName=String(req.body?.chain||"ethereum").toLowerCase();
  if(!q||q.length>128)return send(res,400,{error:"Paste a token contract or wallet address (max 128 characters)."});
  const evm=/^0x[a-fA-F0-9]{40}$/.test(q),sol=/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(q);
  if(!evm&&!sol)return send(res,400,{error:"Address format not recognised. Supports EVM 0x addresses and Solana base58 addresses."});
  try{
    if(type==="auto"){
      if(sol){
        const tokenResult=await tokenLookup(q);
        if(tokenResult.found)return send(res,200,{ok:true,...tokenResult,analyzed_at:new Date().toISOString(),safety:"Read-only public data. No wallet connection, signing or order submission."});
        const wallet=await walletSol(q);
        return send(res,200,{ok:true,kind:"wallet",...wallet,analyzed_at:new Date().toISOString(),safety:"Read-only public-chain lookup. No wallet connection or signing."});
      }
      const selected=CHAINS[chainName]||CHAINS.ethereum;
      const metadata=await safe(selected.host+"/api/v2/addresses/"+q);
      if(metadata&&!metadata.__error&&metadata.is_contract===false){
        const wallet=await walletEvm(q,selected);
        return send(res,200,{ok:true,kind:"wallet",...wallet,analyzed_at:new Date().toISOString(),safety:"Read-only public-chain lookup. No wallet connection or signing."});
      }
      const tokenResult=await tokenLookup(q);
      if(!tokenResult.found)return send(res,404,{ok:false,...tokenResult,error:"No token market pair found. If this is a wallet, choose Wallet mode; if it is an unlisted contract, verify its chain and market sources."});
      return send(res,200,{ok:true,...tokenResult,analyzed_at:new Date().toISOString(),safety:"Read-only public data. No wallet connection, signing or order submission."});
    }
    if(type==="wallet"){
      const result=sol?await walletSol(q):await walletEvm(q,CHAINS[chainName]||CHAINS.ethereum);
      return send(res,200,{ok:true,kind:"wallet",...result,analyzed_at:new Date().toISOString(),safety:"Read-only public-chain lookup. No wallet connection or signing."});
    }
    if(type==="token"){
      const result=await tokenLookup(q);
      if(!result.found)return send(res,404,{ok:false,...result});
      return send(res,200,{ok:true,...result,analyzed_at:new Date().toISOString(),safety:"Read-only public data. No wallet connection, signing or order submission."});
    }
    return send(res,400,{error:"type must be auto, token or wallet"});
  }catch(e){return send(res,502,{error:"Lookup failed",detail:String(e.message||e)});}
};