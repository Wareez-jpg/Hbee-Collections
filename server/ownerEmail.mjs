import {branding,localBrand} from './branding.mjs'
import {readFileSync} from 'node:fs'
import {homedir} from 'node:os'
import {join} from 'node:path'
import {parseEnv} from 'node:util'

export function loadMailSettings(){
  const file=join(homedir(),'.hbee','resend.env')
  let settings
  try{settings=parseEnv(readFileSync(file,'utf8'))}
  catch{throw Error('Cannot read the private .hbee/resend.env file.')}
  const {RESEND_API_KEY:key,HBEE_ORDER_EMAIL:to}=settings
  if(!/^re_[a-zA-Z0-9_-]{10,}$/.test(key||''))
    throw Error('Set RESEND_API_KEY in .hbee/resend.env. Use a sending-only key.')
  if(!/^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(to||''))
    throw Error('Set HBEE_ORDER_EMAIL to your Resend account email.')
  return {key,to}
}

const format=new Intl.NumberFormat('en-NG',{style:'currency',currency:'NGN',currencyDisplay:'narrowSymbol'})
export const escapeHtml=value=>String(value).replaceAll('&','&amp;').replaceAll('<','&lt;')
  .replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'","&#39;")

// Keep customer contact and address details in the protected dashboard.
export function ownerMessage(order,items,shop,brand){
  const {name,caption}=branding(brand)
  if(order.payment!=='test'||!items.length||!/^HB-[A-F0-9]{12}$/.test(order.reference))
    throw Error('Expected a test order with items.')
  const lines=items.map(i=>[i.name+' × '+i.quantity,format.format(i.unit_price*i.quantity)])
  if(order.discount_amount>0)lines.push(['Discount · '+order.discount_code,'−'+format.format(order.discount_amount)])
  if(shop)lines.push(['Subtotal',format.format(order.subtotal)],['Delivery','To be confirmed'])
  else lines.push(['Subtotal',format.format(order.subtotal)],['Delivery',format.format(order.delivery_fee)],['Total',format.format(order.total)])
  const subject=shop?name+' — Unpaid order '+order.reference:'[TEST] '+name+' — New order '+order.reference
  const note=shop?'Unpaid preview order. No payment taken or stock reserved. Do not ship.':'Test order only. No payment was taken. Do not ship.'
  // Test orders exist only in this loopback dashboard. Never trust a URL from checkout.
  const url=(shop||'http://127.0.0.1:5232')+'/#admin/orders/'+order.reference
  const help=shop?'Sign in to the owner dashboard for the delivery details.':'Open on the test PC while the server is running. Owner sign-in required.'
  const text=[subject,note,...lines.map(row=>row.join('  ')), 'View order details: '+url,help].join('\n')
  const rows=lines.map(([label,value])=>
    '<tr><td style="padding:10px 0">'+escapeHtml(label)+'</td><td align="right">'+escapeHtml(value)+'</td></tr>').join('')
  const html='<div style="max-width:490px;margin:auto;color:#201b12;background:#fffcf5;font:16px Arial,sans-serif">'+
    '<div style="padding:24px;background:#100f0d;color:#f2ce78;text-align:center;font:24px Georgia,serif">'+escapeHtml(name)+'<br><i style="font-size:14px">'+escapeHtml(caption)+'</i></div>'+
    '<div style="padding:24px"><p style="color:#75521a">'+note+'</p><h2>New order '+order.reference+'</h2>'+
    '<table width="100%" style="border-block:1px solid #dfd3b8">'+rows+'</table>'+
    '<p style="margin:24px 0"><a href="'+url+'" style="display:inline-block;background:#f2ce78;color:#100f0d;text-decoration:none;padding:15px 24px;border-radius:7px;font-weight:bold">View order details</a></p>'+
    '<p>'+escapeHtml(help)+'</p></div></div>'
  return {subject,text,html}
}

export async function sendAlert(settings,order,items,request=fetch){
  return sendMail(settings,ownerMessage(order,items,null,settings.brand),'hbee/test-order/'+order.id,request)
}

export async function sendMail(settings,message,key,request=fetch){
  try{
    const response=await request('https://api.resend.com/emails',{
      method:'POST',redirect:'error',signal:AbortSignal.timeout(10000),
      headers:{Authorization:'Bearer '+settings.key,'Content-Type':'application/json',
        'Idempotency-Key':key},
      body:JSON.stringify({...message,from:(branding(settings.brand).name.replace(/[<>@,;:"\\]/g,'').trim()||'Shop')+' <'+(settings.from||'onboarding@resend.dev')+'>',to:[settings.to]})
    })
    if(!response.ok)return {failure:'HTTP '+response.status,retry:response.status===429||response.status>=500}
    const {id}=await response.json()
    if(typeof id==='string'&&id.length>0)return {id}
  }catch{/* Never log request headers, provider bodies or customer data. */}
  return {failure:'No confirmation',retry:true}
}

// Claim a single committed order. A lease recovers interrupted sends using the same Resend key.
export async function processAlert(db,settings,request){
  await db.query(`update owner_alerts set state='failed',failure='Check Resend logs'
    where state in ('pending','sending') and retry_at<=now()
    and (first_attempt < now()-interval '23 hours' or attempts>=4)`)
  const [alert]=(await db.query(`update owner_alerts set state='sending',
    first_attempt=coalesce(first_attempt,now()), attempts=attempts+1, retry_at=now()+interval '1 minute'
    where order_id=(select order_id from owner_alerts where state in ('pending','sending')
      and retry_at<=now() order by retry_at limit 1 for update skip locked)
    returning order_id,attempts`)).rows
  if(!alert)return
  const args=[alert.order_id]
  const [order]=(await db.query('select id,reference,payment,fulfilment,subtotal,delivery_fee,total from orders where id=$1',args)).rows
  if(order.fulfilment==='Cancelled'){
    await db.query("update owner_alerts set state='skipped' where order_id=$1",args)
    return 'skipped'
  }
  const items=(await db.query('select name,quantity,unit_price from order_items where order_id=$1 order by product_id',args)).rows
  const result=await sendAlert({...settings,brand:await localBrand(db)},order,items,request)
  const state=result.id?'accepted':result.retry&&alert.attempts<4?'pending':'failed'
  await db.query(`update owner_alerts set state=$2,provider_id=$3,failure=$4,
    accepted_at=case when $2='accepted' then now() end,
    retry_at=now()+($5::integer * interval '1 second')
    where order_id=$1 and attempts=$6 and state='sending'`,
    [alert.order_id,state,result.id||null,result.failure||null,10**alert.attempts,alert.attempts])
  return state
}
