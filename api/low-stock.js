import {sendStaffNotices} from '../server/staffNotices.mjs'
import {readBrand} from '../server/branding.mjs'
import {createClient} from '@supabase/supabase-js'
import {createHash} from 'node:crypto'
import {isPlaceholder} from '../storefront.js'
import {sendMail} from '../server/ownerEmail.mjs'

export async function stockDigest(client,settings,request){
  const {data,error}=await client.rpc('stock_digest')
  if(error)throw error
  const skipped=data.filter(p=>isPlaceholder(p.name))
  const items=data.filter(p=>!isPlaceholder(p.name))
  if(skipped.length){
    const result=await client.from('stock_notices').delete().in('event_id',skipped.map(p=>p.event_id))
    if(result.error)throw result.error
  }
  if(!items.length)return 0
  const text=['These pieces are at or below your stock warning level.',...items.map(p=>p.name+' — '+p.stock+' left'),
    'Review inventory at https://hbee-collections.vercel.app/#admin'].join('\n')
  const id=createHash('sha256').update(JSON.stringify(items)).digest('hex')
  const message={subject:(settings.brand?.name||'Shop')+' — Low stock',text}
  const send=()=>sendMail(settings,message,'hbee/stock/'+id,request)
  let result=await send()
  if(result.retry)result=await send()
  if(!result.id)throw Error('Low stock email unavailable')
  const marked=await client.from('stock_notices').update({accepted:true}).in('event_id',items.map(p=>p.event_id))
  if(marked.error)throw marked.error
  return items.length
}

export default async function handler(req,res){
  res.setHeader('Cache-Control','no-store')
  const {CRON_SECRET,SUPABASE_SERVICE_ROLE_KEY,VITE_SUPABASE_URL,VERCEL_ENV,RESEND_API_KEY,HBEE_ORDER_EMAIL}=process.env
  if(req.method!=='GET'||!CRON_SECRET||req.headers.authorization!=='Bearer '+CRON_SECRET)return res.status(401).end()
  if(VERCEL_ENV!=='production'||!SUPABASE_SERVICE_ROLE_KEY||!VITE_SUPABASE_URL||!RESEND_API_KEY)return res.status(503).end()
  try{
    const client=createClient(VITE_SUPABASE_URL,SUPABASE_SERVICE_ROLE_KEY,{auth:{persistSession:false,autoRefreshToken:false}})
    await sendStaffNotices(client).catch(()=>false)
    if(!HBEE_ORDER_EMAIL)return res.status(503).end()
    return res.status(200).json({alerts:await stockDigest(client,{brand:await readBrand(VITE_SUPABASE_URL,SUPABASE_SERVICE_ROLE_KEY),key:RESEND_API_KEY,to:HBEE_ORDER_EMAIL.trim()})})
  }catch{return res.status(500).json({error:'Stock digest unavailable'})}
}
