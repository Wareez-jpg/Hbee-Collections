import {readBrand} from '../server/branding.mjs'
import {sendMail} from '../server/ownerEmail.mjs'
import {simulatedUpdate} from '../server/customerUpdates.mjs'

// The browser supplies only a transition. Supabase authenticates the bearer and
// returns the saved recipient and tracking link after locking the order.
export async function fulfil(input,rpc,settings,request=fetch){
  const {action,id,expected,destination,courier,tracking}=input
  if(!['advance','retry'].includes(action))throw Error('Invalid action')
  const saved=await rpc({action,id,expected,destination,courier,tracking})
  if(!saved.claim)return {notice:saved.skipped?'skipped':null}
  let notice='skipped'
  // Simulated shipping must never reach arbitrary customers, even with a verified domain.
  if(saved.email.toLowerCase()===settings.to.toLowerCase()){
    try{
      const sent=await sendMail(settings,simulatedUpdate({...saved,brand:settings.brand}),
        'hbee/preview/'+saved.id+'/'+saved.event,request)
      notice=sent.id?'accepted':'failed'
    }catch{notice='failed'}
  }
  try{
    await rpc({action:'report',id:saved.id,destination:saved.event,claim:saved.claim,notice})
  }catch{return {notice:'unknown'}}
  return {notice}
}

export default async function handler(req,res){
  res.setHeader('Cache-Control','no-store')
  if(process.env.VERCEL_ENV==='preview'&&process.env.VERCEL_GIT_COMMIT_REF==='codex/staff-permissions')return res.status(403).end()
  const {authorization,host,origin}=req.headers
  if(req.method!=='POST'||origin!=='https://'+host||!req.headers['content-type']?.startsWith('application/json')
    ||!/^Bearer [^ ]+$/.test(authorization||''))return res.status(403).end()
  const {VITE_SUPABASE_URL:url,VITE_SUPABASE_PUBLISHABLE_KEY:apikey,HBEE_CHECKOUT_SECRET:secret,
    RESEND_API_KEY:key,HBEE_ORDER_EMAIL:to}=process.env
  if(url?.replace(/\/$/,'')!=='https://lsenghkpzjboaxjemflu.supabase.co'||!secret||!key||!to||!apikey)
    return res.status(503).end()
  async function rpc(payload){
    const response=await fetch(new URL('/rest/v1/rpc/preview_fulfil',url),{
      method:'POST',redirect:'error',signal:AbortSignal.timeout(8000),
      headers:{apikey,authorization,'Content-Type':'application/json','x-hbee-checkout':secret},
      body:JSON.stringify({payload})
    })
    if(!response.ok)throw Error('Update rejected')
    return response.json()
  }
  try{return res.status(200).json(await fulfil(req.body,rpc,{key,to:to.trim(),brand:await readBrand(url,apikey)}))}
  catch{return res.status(409).json({error:'Refresh the order and check your access.'})}
}
