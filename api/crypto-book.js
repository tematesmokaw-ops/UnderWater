// Read-only Crypto.com spot order book for depth-aware paper fills.
const timeout=()=>AbortSignal.timeout(6000);
module.exports=async function handler(req,res) {
  if(req.method!=="GET") return res.status(405).json({error:"Method not allowed"});
  const instrument=String(req.query?.instrument||"").toUpperCase();
  if(!/^[A-Z0-9]{2,20}_(USDT|USD)$/.test(instrument))
    return res.status(400).json({error:"Invalid spot instrument"});
  res.setHeader("Cache-Control","no-store, max-age=0");
  try {
    const url=new URL("https://api.crypto.com/exchange/v1/public/get-book");
    url.searchParams.set("instrument_name",instrument);
    url.searchParams.set("depth","50");
    const r=await fetch(url,{headers:{Accept:"application/json"},signal:timeout()});
    if(!r.ok) return res.status(502).json({error:"Public order-book request failed: HTTP "+r.status});
    const body=await r.json();
    if(Number(body.code)!==0||!Array.isArray(body.result?.data)||!body.result.data[0])
      return res.status(502).json({error:body.message||"Order-book data unavailable"});
    const book=body.result.data[0],now=Date.now(),t=Number(book.t),age=t>0?now-t:Infinity;
    if(!Number.isFinite(age)||age< -30000||age>15000)
      return res.status(503).json({error:"Order book is stale",age_seconds:Number.isFinite(age)?Math.round(age/1000):null});
    const levels=a=>(Array.isArray(a)?a:[]).map(x=>({price:Number(x[0]),quantity:Number(x[1]),orders:Number(x[2]||0)}))
      .filter(x=>Number.isFinite(x.price)&&x.price>0&&Number.isFinite(x.quantity)&&x.quantity>0);
    const bids=levels(book.bids),asks=levels(book.asks);
    if(!bids.length||!asks.length) return res.status(503).json({error:"No usable bid/ask depth"});
    const bestBid=bids[0].price,bestAsk=asks[0].price,mid=(bestBid+bestAsk)/2;
    const depth=(side,pct)=>side.filter(x=>Math.abs(x.price/mid-1)<=pct).reduce((sum,x)=>sum+x.price*x.quantity,0);
    return res.status(200).json({
      ok:true,source:"Crypto.com Exchange public order book",instrument,observed_at:new Date(t).toISOString(),
      age_seconds:Math.round(age/1000),best_bid:bestBid,best_ask:bestAsk,
      spread_bps:(bestAsk-bestBid)/mid*10000,
      bid_depth_usd_1pct:depth(bids,0.01),ask_depth_usd_1pct:depth(asks,0.01),
      bid_depth_usd_2pct:depth(bids,0.02),ask_depth_usd_2pct:depth(asks,0.02),
      bids,asks,depth_levels:50,
      limitation:"Single-venue displayed depth snapshot; orders can cancel or move before a hypothetical fill."
    });
  } catch(e) {
    return res.status(502).json({error:String(e.message||e)});
  }
};
