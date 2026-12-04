// Read-only public spot quotes for the ATLAS paper simulator.
// No exchange credentials, account access, signing, or order endpoints.
const timeout=()=>AbortSignal.timeout(6000);
const MAX_AGE_MS=120000;
module.exports=async function handler(req,res) {
  if(req.method!=="GET") return res.status(405).json({error:"Method not allowed"});
  res.setHeader("Cache-Control","no-store, max-age=0");
  try {
    const upstream=await fetch("https://api.crypto.com/exchange/v1/public/get-tickers",{
      headers:{Accept:"application/json"},signal:timeout()
    });
    if(!upstream.ok) return res.status(502).json({ok:false,source:"Crypto.com",error:"Public ticker request failed: HTTP "+upstream.status});
    const body=await upstream.json();
    if(Number(body.code)!==0||!Array.isArray(body.result?.data))
      return res.status(502).json({ok:false,source:"Crypto.com",error:body.message||"Unexpected public ticker response"});
    const requested=String(req.query?.symbols||"").split(",").filter(Boolean).slice(0,40);
    const allow=requested.length?new Set(requested):null;
    const now=Date.now();
    const data=body.result.data.filter(x=>!allow||allow.has(x.i)).map(x=>{
      const t=Number(x.t);
      const rawAge=t>0?now-t:null;
      const age=rawAge!==null&&rawAge>=-30000?Math.max(0,rawAge):null;
      const n=v=>v===null||v===undefined||v===""?null:(Number.isFinite(Number(v))?Number(v):null);
      return {
        instrument:x.i||null,price:n(x.a),change_24h_pct:n(x.c)===null?null:n(x.c)*100,
        high_24h:n(x.h),low_24h:n(x.l),bid:n(x.b),ask:n(x.k),volume_24h_usd:n(x.vv),
        observed_at:t>0?new Date(t).toISOString():null,age_seconds:age===null?null:Math.round(age/1000),
        fresh:age!==null&&age<=MAX_AGE_MS
      };
    }).filter(x=>x.instrument);
    const fresh_count=data.filter(x=>x.fresh&&x.price>0&&x.bid>0&&x.ask>0).length;
    return res.status(200).json({
      ok:true,source:"Crypto.com Exchange public market data",retrieved_at:new Date(now).toISOString(),
      max_quote_age_seconds:MAX_AGE_MS/1000,count:data.length,fresh_count,data,
      limitations:"Venue-specific quotes; not consolidated market depth. A fresh last-trade timestamp does not guarantee executable size."
    });
  } catch(e) {
    return res.status(502).json({ok:false,source:"Crypto.com",error:String(e.message||e)});
  }
};
