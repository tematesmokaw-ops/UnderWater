const WATCHLIST = new Set(["BTC_USDT","ETH_USDT","CRO_USDT","SOL_USDT","XRP_USDT","ADA_USDT","DOGE_USDT","LINK_USDT"]);
const timeout = AbortSignal.timeout(9500);
module.exports = async function handler(req,res) {
  if(req.method!=="GET") return res.status(405).json({error:"Method not allowed"});
  res.setHeader("Cache-Control","public, s-maxage=15, stale-while-revalidate=30");
  res.setHeader("X-ATLAS-Mode","read-only-market-data");
  try {
    const response = await fetch("https://api.crypto.com/exchange/v1/public/get-tickers", {
      headers:{Accept:"application/json","User-Agent":"ATLAS-Research/1.0"}, signal:timeout
    });
    if(!response.ok) return res.status(502).json({ok:false,error:"Crypto.com market-data upstream returned HTTP "+response.status});
    const body = await response.json();
    if(Number(body.code)!==0 || !Array.isArray(body.result?.data)) {
      return res.status(502).json({ok:false,error:"Unexpected Crypto.com market-data response"});
    }
    const now=Date.now();
    const data=body.result.data.filter(x=>WATCHLIST.has(x.i)).map(x=>{
      const price=Number(x.a),change=Number(x.c),bid=Number(x.b),ask=Number(x.k),volume=Number(x.vv),ts=Number(x.t);
      return {
        instrument:x.i,
        price:Number.isFinite(price)?price:null,
        change_24h_pct:Number.isFinite(change)?change*100:null,
        high_24h:Number.isFinite(Number(x.h))?Number(x.h):null,
        low_24h:Number.isFinite(Number(x.l))?Number(x.l):null,
        bid:Number.isFinite(bid)?bid:null,
        ask:Number.isFinite(ask)?ask:null,
        volume_24h_usd:Number.isFinite(volume)?volume:null,
        observed_at:Number.isFinite(ts)?new Date(ts).toISOString():new Date().toISOString(),
        age_seconds:Number.isFinite(ts)?Math.max(0,Math.round((now-ts)/1000)):null
      };
    });
    return res.status(200).json({ok:true,source:"Crypto.com Exchange public REST API",mode:"read-only",count:data.length,server_time:new Date().toISOString(),data});
  } catch(error) {
    return res.status(502).json({ok:false,error:"Crypto.com market data unavailable",reason:error?.name||"upstream_error",code:error?.cause?.code||null});
  }
};
