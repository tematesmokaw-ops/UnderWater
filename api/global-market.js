// Cached public macro-market reference data. No credentials; read-only.
const timeout=()=>AbortSignal.timeout(6000);
module.exports=async function handler(req,res) {
  if(req.method!=="GET") return res.status(405).json({error:"Method not allowed"});
  res.setHeader("Cache-Control","s-maxage=300, stale-while-revalidate=900");
  try {
    const r=await fetch("https://api.coinpaprika.com/v1/global",{headers:{Accept:"application/json"},signal:timeout()});
    if(!r.ok) return res.status(502).json({source:"CoinPaprika",error:"Upstream HTTP "+r.status});
    const x=await r.json();
    const number=(v)=>Number.isFinite(Number(v))?Number(v):null;
    return res.status(200).json({
      source:"CoinPaprika",observed_at:(Number.isFinite(Number(x.last_updated))&&Number(x.last_updated)>1000000000?new Date(Number(x.last_updated)*1000).toISOString():(x.last_updated||new Date().toISOString())),
      market_cap_usd:number(x.market_cap_usd),volume_24h_usd:number(x.volume_24h_usd),
      bitcoin_dominance_percentage:number(x.bitcoin_dominance_percentage),
      cryptocurrencies_number:number(x.cryptocurrencies_number),
      markets_number:number(x.markets_number),market_cap_change_24h:number(x.market_cap_change_24h),
      volume_24h_change_24h:number(x.volume_24h_change_24h),
      disclaimer:"Aggregated global reference snapshot, not an executable quote or a trade signal."
    });
  } catch(e) {
    return res.status(502).json({source:"CoinPaprika",error:String(e.message||e)});
  }
};
