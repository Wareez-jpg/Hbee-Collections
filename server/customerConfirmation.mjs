import {branding} from './branding.mjs'
// Server-only template for the future payment handler. No sending endpoint.
// Both records must come from trusted server storage after provider verification.
// A browser redirect, order creation, or a fulfilment change is never proof of payment.
export function customerConfirmation(order,verification){
  if(order?.payment!=='paid' || order.fulfilment==='Cancelled' ||
     !order.id || !order.payment_reference || !verification?.verified_at ||
     verification.status!=='success' || verification.order_id!==order.id ||
     verification.reference!==order.payment_reference ||
     verification.currency!==order.currency || order.currency!=='NGN' ||
     !Number.isSafeInteger(verification.amount_minor) || verification.amount_minor<=0 ||
     verification.amount_minor!==Math.round(Number(order.total)*100) ||
     !/^HB-[A-F0-9]{12}$/.test(order.reference))return null

  const {name}=branding(order.brand)
  const total=new Intl.NumberFormat('en-NG',{style:'currency',currency:'NGN'}).format(order.total)
  return {
    to:[order.email],
    subject:name+' — Order successful · '+order.reference,
    text:[
      'Thank you for choosing '+name+'.',
      'Your payment of '+total+' has been verified. Your order is confirmed.',
      'Order reference: '+order.reference,
      'Please keep this reference for any questions about your order.'
    ].join('\n\n')
  }
}
