import {createClient} from '@supabase/supabase-js'

export async function cleanTrash(client){
  const {data:paths,error}=await client.rpc('expire_trash')
  if(error)throw error
  for(let i=0;i<paths.length;i+=50){
    const batch=paths.slice(i,i+50)
    const removed=await client.storage.from('product-photos').remove(batch)
    if(removed.error)throw removed.error
    const cleared=await client.from('expired_photos').delete().in('path',batch)
    if(cleared.error)throw cleared.error
  }
  return paths.length
}

export default async function handler(req,res){
  res.setHeader('Cache-Control','no-store')
  const {CRON_SECRET,SUPABASE_SERVICE_ROLE_KEY,VITE_SUPABASE_URL}=process.env
  if(req.method!=='GET'||!CRON_SECRET||req.headers.authorization!=='Bearer '+CRON_SECRET)
    return res.status(401).end()
  if(process.env.VERCEL_ENV!=='production'||!SUPABASE_SERVICE_ROLE_KEY||!VITE_SUPABASE_URL)
    return res.status(503).end()
  try{
    const client=createClient(VITE_SUPABASE_URL,SUPABASE_SERVICE_ROLE_KEY,{auth:{persistSession:false,autoRefreshToken:false}})
    return res.status(200).json({processed:await cleanTrash(client)})
  }catch{return res.status(500).json({error:'Trash cleanup failed'})}
}
