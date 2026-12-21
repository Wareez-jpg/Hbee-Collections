import {branding} from './branding.mjs'
import {trackingUrl} from './customerUpdates.mjs'
import {escapeHtml,sendMail} from './ownerEmail.mjs'

const currency=new Intl.NumberFormat('en-NG',{style:'currency',currency:'NGN'})
const mailbox=/^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i

// Only the server's committed unpaid checkout result can supply the lines and totals.
export async function sendUnpaidReceipt(saved,email,{key,to,from,brand},request=fetch){
  const {name,caption}=branding(brand)
  if(!saved.lease||!saved.id||!/^HB-[A-F0-9]{12}$/.test(saved.reference))return
  if(!mailbox.test(email))return {skipped:'invalid address'}
  // Without a verified sending domain, Resend permits only the account inbox.
  if(from){
    if(!mailbox.test(from)||/@resend\.dev$/i.test(from))return {skipped:'invalid sender'}
  }else if(email.toLowerCase()!==to.toLowerCase())return {skipped:'test inbox only'}

  const link=saved.link?trackingUrl('https://hbee-collections.vercel.app',saved.link):null
  const action=link?'<p><a style="display:block;text-align:center;background:#f2ce78;color:#201b12;border-radius:8px;padding:14px;text-decoration:none;font-weight:bold" href="'+link+'">Track my order →</a></p><small>Keep this link private.</small>':''
  const subject=name+' — Order received · '+saved.reference
  const note='Thank you for choosing '+name+'. This preview order is unpaid. No payment was taken, no items were reserved and nothing will be shipped.'
  const lines=saved.items.map(i=>i.name+' × '+i.quantity+' — '+currency.format(i.unit_price*i.quantity))
  if(saved.discount_amount>0)lines.push('Discount · '+saved.discount_code+' −'+currency.format(saved.discount_amount))
  const subtotal='Subtotal · '+currency.format(saved.subtotal)
  const help='Please keep your reference for enquiries. Delivery fees are not included.'
  const text=[subject,note,...lines,subtotal,help,link?"Track my order: "+link+" (private link)":""].join('\n\n')
  const html='<div style="max-width:500px;margin:auto;background:#fffcf5;color:#201b12;font:16px/1.5 Arial,sans-serif">'+
    '<div style="padding:24px;background:#100f0d;color:#f2ce78;text-align:center;font:24px Georgia,serif">'+escapeHtml(name)+'<br><i style="font-size:14px">'+escapeHtml(caption)+'</i></div>'+
    '<div style="padding:24px"><h2>Order received</h2><strong>'+saved.reference+'</strong><p>'+escapeHtml(note)+'</p>'+
    lines.map(line=>'<p>'+escapeHtml(line)+'</p>').join('')+
    '<hr><strong>'+subtotal+'</strong><p>'+help+'</p>'+action+'</div></div>'
  return sendMail({key,to:email,from,brand},{subject,text,html},'hbee/unpaid-receipt/'+saved.id,request)
}
