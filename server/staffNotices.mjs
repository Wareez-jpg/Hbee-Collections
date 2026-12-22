import {readBrand} from './branding.mjs'
import {escapeHtml,sendMail} from './ownerEmail.mjs'

const labels={products:'Products and inventory',orders:'Orders and customer details',discounts:'Discount codes',diagnostics:'System diagnostics'}

export function staffNotice(message,brand){
  const title=message.revoked?'Staff access revoked':'Staff permissions changed'
  const removed=message.removed.map(key=>labels[key]).filter(Boolean).join(', ')
  const content=message.revoked?'Your access to the staff dashboard was revoked.':
    'Access was removed for the following areas: '+removed+'.'
  const date=new Date(message.created_at).toLocaleString('en-GB',{timeZone:'Africa/Lagos',dateStyle:'medium',timeStyle:'short'})+' WAT'
  const help='If you were not expecting this change, contact the business owner directly.'
  return {
    subject:brand.name+' — '+title,
    text:[brand.name,title,date,content,help].join('\n\n'),
    html:'<div style="background:#fffaf2;color:#251c12;max-width:520px;margin:auto;font:16px/1.6 Arial,sans-serif">'+
      '<div style="text-align:center;background:#191611;color:#f5ce75;padding:24px;font:26px Georgia,serif">'+escapeHtml(brand.name)+'</div>'+
      '<div style="padding:26px"><h1 style="font:28px Georgia,serif">'+title+'</h1><small>'+escapeHtml(date)+'</small>'+
      '<p>'+escapeHtml(content)+'</p><p>'+help+'</p></div></div>'
  }
}

// No recipient, sender or notice text comes from the browser.
export async function sendStaffNotices(service,env=process.env,request=fetch){
  const key=env.RESEND_API_KEY,from=(env.HBEE_STAFF_FROM||env.HBEE_RECEIPT_FROM||'').trim()
  const testInbox=env.HBEE_ORDER_EMAIL?.trim().toLowerCase()
  if(env.VERCEL_ENV!=='production'||!key||!/^[-a-z0-9._+]+@[-a-z0-9.]+\.[a-z]{2,}$/i.test(from||testInbox||''))return false
  const deadline=Date.now()+15000
  let brand
  for(let i=0;i<20&&Date.now()<deadline;i++){
    const {data:item,error}=await service.rpc('staff_mail',{})
    if(error)return false
    if(!item)return true
    // Resend's test sender can only reach the account inbox. Never redirect another person's notice.
    if(!from&&item.recipient.toLowerCase()!==testInbox)continue
    brand??=await readBrand(env.VITE_SUPABASE_URL,env.SUPABASE_SERVICE_ROLE_KEY,request)
    const result=await sendMail({key,from,to:item.recipient,brand},staffNotice(item,brand),'staff-'+item.id,request)
    if(!result.id){if(result.retry)return false;continue}
    const ack=await service.rpc('staff_mail',{delivered:item.id})
    if(ack.error)return false
  }
  return false
}
