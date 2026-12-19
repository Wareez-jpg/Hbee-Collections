import {createHmac,randomUUID} from 'node:crypto'
import {sendMail,ownerMessage} from '../server/ownerEmail.mjs'

import {sendUnpaidReceipt} from '../server/unpaidReceipt.mjs'

const publicShop='https://hbee-collections.vercel.app'
const uuid=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i

export function validateInput(input){
  const {attempt,buyer,items}=input||{}
  if(!uuid.test(attempt)||!buyer||!Array.isArray(items)||!items.length||items.length>50)return null
  const contact={}
  for(const [field,max] of Object.entries({name:100,phone:25,email:254,address:400,city:39,region:39})){
    const value=buyer[field]
    if(typeof value!=='string'||!value.trim()||value.trim().length>max)return null
    contact[field]=value.trim()
  }
  if(contact.address.length<5||!/^\S+@[^@\s]+\.[^@\s]+$/.test(contact.email)||
    !/^[+0-9 ()-]+$/.test(contact.phone)||!/^\d{7,15}$/.test(contact.phone.replace(/\D/g,'')))return null
  if(items.some(i=>!i||!uuid.test(i.id)||!Number.isInteger(i.qty)||i.qty<1||i.qty>99||
    !Number.isFinite(i.price)||i.price<=0)||new Set(items.map(i=>i.id)).size!==items.length)return null
  return {attempt,buyer:contact,items:items.map(({id,qty,price})=>({id,qty,price}))}
}

export default async function checkout(req,res){
  res.setHeader('Cache-Control','no-store')
  const reject=(status,error)=>res.status(status).json({error})
  if(!['GET','POST'].includes(req.method))return reject(405,'method')
  if(req.method==='POST'&&(req.headers.origin!=='https://'+req.headers.host||!req.headers['content-type']?.startsWith('application/json')))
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
    if(['Check bag','query returned no rows','Changed request'].includes(e.message))return reject(409,'changed')
    return reject(503,'unavailable')
  }
  if(saved.lease){
    try{
      const message=ownerMessage({...saved,payment:'test'},saved.items,publicShop)
      const [result]=await Promise.all([
        sendMail({key,to},message,'hbee/unpaid/'+saved.id),
        sendUnpaidReceipt(saved,order.buyer.email,{key,to,from:process.env.HBEE_RECEIPT_FROM}).catch(()=>null)
      ])
      await rpc({action:'alert',attempt:order.attempt,lease:saved.lease,provider:result.id||null})
    }catch{/* A committed order is still visible in the dashboard. Never log buyer data. */}
  }
  return res.status(200).json({reference:saved.reference,subtotal:saved.subtotal})
}
