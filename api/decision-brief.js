const timeout=()=>AbortSignal.timeout(7000);
module.exports=async function handler(req,res){
 if(req.method!=="GET")return res.status(405).json({error:"GET only"});
 const base=process.env.SUPABASE_URL?.replace(/\/$/,""),key=process.env.SUPABASE_ANON_KEY||process.env.SUPABASE_PUBLISHABLE_KEY;
 if(!base||!key)return res.status(503).json({configured:false,error:"Database not configured"});
 const headers={apikey:key,Authorization:"Bearer "+key,Accept:"application/json"};
 async function get(table,query){const r=await fetch(base+"/rest/v1/"+table+"?"+query,{headers,signal:timeout()});if(!r.ok)throw new Error(table+" HTTP "+r.status);return r.json();}
 try{
  const [briefs,alerts,runs,news,protocols,protocol_observations,token_mechanisms,token_economic_observations,token_economic_events]=await Promise.all([
   get("atlas_decision_briefs","select=*&order=as_of.desc&limit=100"),
   get("atlas_alerts","select=id,asset_id,severity,title,message,triggered_at,status,sources,quality_notes&status=eq.open&order=triggered_at.desc&limit=30"),
   get("atlas_agent_runs","select=started_at,finished_at,status,assets_seen,quotes_written,briefs_written,news_written,errors,metadata&order=started_at.desc&limit=10"),
   get("atlas_news_events","select=source,title,url,published_at,asset_id,category,sentiment,relevance_score,evidence&order=published_at.desc&limit=30"),
   get("atlas_protocol_registry","select=protocol_id,protocol_name,defillama_slug,official_url,watchlist_asset_id,chain_scope,token_linkage_status,relationship_note,enabled&enabled=eq.true&order=protocol_name.asc"),
   get("atlas_protocol_observations","select=protocol_id,metric,observed_at,period_start,period_end,window_label,value,unit,source,source_url,methodology_url,methodology,quality_grade,evidence_scope,token_linkage_status&order=observed_at.desc&limit=500"),
   get("atlas_token_economic_mechanisms","select=mechanism_id,asset_id,mechanism_type,mechanism_status,beneficiary,directness,description,economic_boundary,official_source_url,secondary_source_url,holder_cashflow,holder_cashflow_evidence_url,metadata&enabled=eq.true&order=asset_id.asc,mechanism_id.asc"),
   get("atlas_token_economic_observations","select=id,mechanism_id,asset_id,metric,observed_at,period_start,period_end,value,unit,source,source_url,methodology_url,methodology,evidence_grade,observation_scope,block_height,transaction_hash,coverage,payload&order=observed_at.desc&limit=1000"),
   get("atlas_token_economic_events","select=id,asset_id,mechanism_id,chain,event_type,tx_hash,event_index,block_height,observed_at,amount,unit,source,source_url,evidence_grade,methodology,coverage,payload&order=observed_at.desc&limit=500")
  ]);
  const latest=new Map();for(const b of briefs){if(!latest.has(b.asset_id))latest.set(b.asset_id,b);}
  return res.status(200).json({configured:true,generated_at:new Date().toISOString(),briefs:[...latest.values()].sort((a,b)=>a.asset_id.localeCompare(b.asset_id)),alerts,runs,news,protocols,protocol_observations,token_mechanisms,token_economic_observations,token_economic_events,governance:{execution_mode:"PAPER_ONLY",live_execution_enabled:false,signing_enabled:false,order_submission_enabled:false}});
 }catch(e){return res.status(502).json({error:"Decision brief read failed",detail:String(e.message||e)});}
};
