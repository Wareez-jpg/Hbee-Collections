import {validDelivery,validPhone,validEmail} from '../checkoutContact.js'
import {readBrand} from '../server/branding.mjs'
import {createHmac,randomUUID} from 'node:crypto'
import {notifyOrder} from '../server/notifyOrder.mjs'

const publicShop='https://hbee-collections.vercel.app'
const uuid=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i

export function validateInput(input){
  const {attempt,buyer,items}=input||{}
  if(typeof attempt!=='string'||!uuid.test(attempt)||!buyer||!Array.isArray(items)||!items.length||items.length>50)return null
  const contact={}
  for(const [field,max] of Object.entries({name:100,phone:25,email:254,address:400,city:39,region:39})){
    const value=buyer[field]
    if(typeof value!=='string'||!value.trim()||value.trim().length>max)return null
    contact[field]=value.trim()
  }
  if(!validDelivery(contact)||!validEmail(contact.email)||!validPhone(contact.phone))return null
  if(items.some(i=>typeof i?.id!=='string'||!uuid.test(i.id)||!Number.isInteger(i.qty)||i.qty<1||i.qty>99||
    !Number.isFinite(i.price)||i.price<=0)||new Set(items.map(i=>i.id.toLowerCase())).size!==items.length)return null
  const discount=input.discount
  if(discount!=null&&(typeof discount.code!=='string'||!/^[A-Z0-9_-]{3,24}$/.test(discount.code)||!Number.isFinite(discount.amount)||discount.amount<=0))return null
  return {attempt,...(discount?{discount:{code:discount.code,amount:discount.amount}}:{}),buyer:contact,items:items.map(({id,qty,price})=>({id,qty,price}))}
}

export default async function checkout(req,res){
  res.setHeader('Cache-Control','no-store')
  if(process.env.VERCEL_ENV==='preview'&&process.env.VERCEL_GIT_COMMIT_REF==='staff-permissions')return res.status(403).end()
  const reject=(status,error)=>res.status(status).json({error})
  if(!['GET','POST'].includes(req.method))return reject(405,'method')
  if(req.method==='POST'&&(req.headers.origin!=='https://'+req.headers.host||req.headers['content-type']?.split(';',1)[0].trim().toLowerCase()!=='application/json'))
    return reject(403,'origin')
  const {VITE_SUPABASE_URL:url,VITE_SUPABASE_PUBLISHABLE_KEY:apiKey,HBEE_CHECKOUT_SECRET:secret,
    RESEND_API_KEY:key,HBEE_ORDER_EMAIL:to,VERCEL_ENV}=process.env
  if(!['production','preview'].includes(VERCEL_ENV)||url?.replace(/\/$/,'')!=='https://lsenghkpzjboaxjemflu.supabase.co'||
    !apiKey?.startsWith('sb_publishable_')||!secret||!key?.startsWith('re_')||!to?.includes('@'))return reject(503,'unavailable')
  // Non-mutating readiness check. An empty bag must reach the server-side validation guard.
  if(req.method==='GET'){
    try{await rpc({attempt:randomUUID(),items:[]})}
    catch(error){
      if(error.message==='Invalid order')return res.status(200).json({ready:true})
    }
    return reject(503,'unavailable')
  }
  const order=validateInput(req.body)
  if(!order)return reject(400,'details')
  const source=createHmac('sha256',secret).update(req.headers['x-vercel-forwarded-for']||req.headers['x-real-ip']||'unknown').digest('hex')
  async function rpc(payload){
    const response=await fetch(new URL('/rest/v1/rpc/preview_checkout',url),{
      method:'POST',redirect:'error',signal:AbortSignal.timeout(9000),
      headers:{apikey:apiKey,'Content-Type':'application/json','x-hbee-checkout':secret},
      body:JSON.stringify({payload})
    })
    const data=await response.json()
    if(!response.ok)throw Error(data.message)
    return data
  }
  let saved
  try{saved=await rpc({...order,source})}
  catch(e){
    if(e.message==='Too many attempts')return reject(429,'limit')
    if(e.message==='Check discount')return reject(409,'discount')
    if(['Check bag','query returned no rows','Changed request'].includes(e.message))return reject(409,'changed')
    return reject(503,'unavailable')
  }
  if(saved.lease){
    const result=await notifyOrder(saved,order.buyer.email,{key,to:to.trim(),brand:await readBrand(url,apiKey),from:process.env.HBEE_RECEIPT_FROM?.trim()},publicShop)
    try{
      await rpc({action:'alert',attempt:order.attempt,lease:saved.lease,provider:result.id||null})
    }catch{console.warn('Hbee email status write failed',saved.reference)}
  }
  return res.status(200).json({reference:saved.reference,subtotal:saved.subtotal,link:saved.link,discount:saved.discount_code?{code:saved.discount_code,amount:saved.discount_amount}:null})
}
