const timeout=()=>AbortSignal.timeout(6000);
module.exports=async function handler(req,res) {
  if(req.method!=="GET") return res.status(405).json({error:"Method not allowed"});
  const base=process.env.SUPABASE_URL?.replace(/\/$/,""),key=(process.env.SUPABASE_SERVICE_ROLE_KEY||process.env.SB_SECRET);
  if(!base||!key) return res.status(503).json({configured:false,error:"Database not connected yet",data:[]});
  res.setHeader("Cache-Control","s-maxage=900, stale-while-revalidate=3600");
  const u=new URL(base+"/rest/v1/atlas_observations");
  u.searchParams.set("select","source,metric,observed_at,value,unit,payload");
  u.searchParams.set("order","observed_at.desc");
  u.searchParams.set("limit","500");
  const r=await fetch(u,{headers:{apikey:key,Authorization:"Bearer "+key},signal:timeout()});
  if(!r.ok) return res.status(502).json({error:"Database query failed"});
  const data=await r.json();
  return res.status(200).json({configured:true,count:data.length,data});
};
