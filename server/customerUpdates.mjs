import {branding} from './branding.mjs'
import {customerConfirmation} from './customerConfirmation.mjs'

const escape=value=>String(value).replaceAll('&','&amp;').replaceAll('<','&lt;')
  .replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'","&#39;")
const money=value=>new Intl.NumberFormat('en-NG',{style:'currency',currency:'NGN',maximumFractionDigits:2,minimumFractionDigits:0}).format(value)
const messages={
  Received:['Order successful','Thank you for choosing {shop}. Your payment has been verified and your order is confirmed.'],
  Shipped:['Your order is on its way','Your jewellery has been handed to the courier.'],
  Delivered:['Your order was delivered','Thank you for shopping with {shop}.'],
  Cancelled:['Your order was cancelled','This order has been cancelled. This message does not confirm a refund.'],
  Refunded:['Refund confirmed','Your refund has been verified.']
}

// Only used by the local test harness and by the verification gate below.
// All checkout text is escaped. No admin URL or personal data belongs in the link.
function render(order,event,link,preview,simulation=false){
  const {name,caption}=branding(order.brand)
  const [heading,template]=simulation?['Test update · '+event,'This is an unpaid checkout test. No parcel has been sent and no payment was taken.']:messages[event]
  const copy=template.replace('{shop}',()=>name)
  const ref=order.reference
  const disclaimer=preview?'PREVIEW ONLY · TEST ORDER · NO PAYMENT OR EMAIL':''
  const tracking=['Shipped','Delivered'].includes(event)&&order.tracking?(order.courier?order.courier+' · ':'')+'Courier tracking number: '+order.tracking:''
  const rows=order.order_items.map(i=>[i.name+' × '+i.quantity,money(i.quantity*i.unit_price)])
  if(simulation){
    const discount=order.order_items.reduce((sum,i)=>sum+Math.round(i.unit_price*100)*i.quantity,0)-Math.round(order.subtotal*100)
    if(discount>0)rows.push(['Discount','−'+money(discount/100)])
  }
  if(simulation)rows.push(['Subtotal',money(order.subtotal)])
  else rows.push(['Delivery',money(order.delivery_fee)],[event==='Received'?'Total paid':event==='Refunded'?'Refund amount':'Order total',money(order.total)])
  const lines=rows.map(([label,amount])=>'<tr><td style="padding:10px 0">'+escape(label)+'</td><td align="right">'+escape(amount)+'</td></tr>').join('')
  const subject=(preview?'[PREVIEW] ':'')+name+' — '+heading+' · '+ref
  const text=[disclaimer,heading,copy,'Order reference: '+ref,tracking,...rows.map(row=>row.join('  ')),
    'Track my order: '+link,'Keep this link private.'].filter(Boolean).join('\n\n')
  const html=`<div style="max-width:480px;margin:auto;font:15px/1.5 Arial,sans-serif;background:#fffcf5;color:#201b12">
    ${preview?'<div style="text-align:center;padding:9px;background:#f5e8c9;font-size:12px">'+disclaimer+'</div>':''}
    <div style="text-align:center;padding:22px 10px;background:#100f0d;color:#f2ce78;font:26px Georgia,serif">
      ${escape(name)}<br><i style="font-size:14px">${escape(caption)}</i></div>
    <div style="text-align:center;padding:20px">
      <h1 style="font:30px Georgia,serif">${heading}</h1><p>${escape(copy)}</p>
      <p>Order <strong>${escape(ref)}</strong></p>
      ${tracking?'<p>'+escape(tracking)+'</p>':''}
      <table width="100%" style="text-align:left;border-top:1px solid #dfd3b8;border-bottom:1px solid #dfd3b8">${lines}</table>
      <p><a href="${escape(link)}" target="_blank" rel="noreferrer" style="display:block;border-radius:8px;padding:14px;background:#f2ce78;color:#201b12;text-decoration:none;font-weight:bold">Track my order →</a></p>
      <small>Keep this link private. Use your order reference when contacting ${escape(name)}.</small>
    </div></div>`
  return {subject,text,html}
}

export function trackingUrl(origin,token){
  if(!/^[a-f0-9]{64}$/.test(token))throw Error('Missing tracking token')
  const url=new URL(origin)
  if(url.origin!==origin || (url.protocol!=='https:'&&url.hostname!=='127.0.0.1'))throw Error('Invalid store origin')
  return origin+'/#track/'+token
}

// The preview has no recipient and never calls a mail provider.
export function previewUpdates(order,token,origin){
  if(order.payment!=='test'||new URL(origin).hostname!=='127.0.0.1')throw Error('Test orders only')
  const link=trackingUrl(origin,token)
  return Object.keys(messages).map(event=>({event,...render(order,event,link,true)}))
}

// For the future payment worker only. Supply immutable server records, never browser fields.
// A cancellation is not proof of a refund. Only full verified refunds are supported.
export function verifiedUpdate(order,proof,event,token,origin){
  if(!Object.hasOwn(messages,event)||!order?.order_items?.length||!order.email||
     !/^HB-[A-F0-9]{12}$/.test(order.reference)||!order.id||!origin?.startsWith('https://'))return null
  if(event==='Refunded'){
    if(order.payment!=='refunded'||!order.payment_reference||!proof?.verified_at||
       proof.status!=='refunded'||!proof.refund_id||proof.order_id!==order.id||
       proof.reference!==order.payment_reference||proof.currency!=='NGN'||order.currency!=='NGN'||
       !Number.isSafeInteger(proof.amount_minor)||proof.amount_minor<=0||
       proof.amount_minor!==Math.round(Number(order.total)*100))return null
  }else{
    if(order.fulfilment!==event)return null
    if(event==='Cancelled'){
      if(!['paid','pending','failed'].includes(order.payment))return null
    }else if(!customerConfirmation(order,proof))return null
  }
  const content=render(order,event,trackingUrl(origin,token),false)
  return {key:'customer/'+order.id+'/'+event,message:{...content,to:[order.email]}}
}

// Local inbox uses the unique (order_id, status) history as its permanent record.
// Generate only the selected notice and never attach a recipient or call Resend.
export function localNotice(order,event,token,origin){
  if(order?.payment!=='test'||!['Shipped','Delivered','Cancelled'].includes(event)||
     !order.order_events.some(entry=>entry.status===event)||
     new URL(origin).hostname!=='127.0.0.1')return null
  return render(order,event,trackingUrl(origin,token),true)
}

export function simulatedUpdate(saved){
  if(!['Shipped','Delivered','Cancelled'].includes(saved.event))throw Error('Invalid preview event')
  return render({...saved,order_items:saved.items},saved.event,
    trackingUrl('https://hbee-collections.vercel.app',saved.link),false,true)
}
