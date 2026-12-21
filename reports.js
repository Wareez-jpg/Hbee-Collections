export const isPaid=o=>o.payment==='paid'&&!o.preview_only
export const isSale=o=>isPaid(o)&&o.fulfilment==='Delivered'
export const isPreview=o=>o.preview_only||o.payment==='test'
export function paymentLabel(o){
  if(isPreview(o))return 'Unpaid · Test order'
  if(isPaid(o))return 'Paid'
  return o.payment==='refunded'?'Refunded':'Unpaid'
}

// Match the existing overview's device-local delivery dates.
function day(value){
  const date=new Date(value)
  return [date.getFullYear(),date.getMonth()+1,date.getDate()].map(n=>String(n).padStart(2,'0')).join('-')
}

export function reportRows(orders,preview,from='',to='',now=new Date()){
  const rows=[]
  for(const order of orders){
    if(preview?!isPreview(order):!isSale(order))continue
    const time=preview?order.created_at:order.order_events.find(e=>e.status==='Delivered')?.created_at
    if(!time||!Number.isFinite(Date.parse(time))||new Date(time)>now)continue
    const date=day(time)
    if((from&&date<from)||(to&&date>to))continue
    rows.push({date,order})
  }
  return rows.sort((a,b)=>b.date.localeCompare(a.date))
}

function csvCell(value){
  let text=String(value??'')
  if(/^\s*[=+@-]/.test(text))text="'"+text
  return '"'+text.replaceAll('"','""')+'"'
}
export function reportCsv(rows,preview){
  const header=[preview?'Test order date':'Delivery date','Order reference','Payment','Fulfilment','Pieces','Quantity','Discount code','Discount (NGN)','Merchandise (NGN)','Delivery (NGN)','Total (NGN)']
  const data=rows.map(({date,order:o})=>[date,o.reference,paymentLabel(o),o.fulfilment,
    o.order_items.map(i=>i.name+' × '+i.quantity).join(' | '),
    o.order_items.reduce((n,i)=>n+Number(i.quantity),0),o.discount_code,Number(o.discount_amount||0).toFixed(2),Number(o.subtotal).toFixed(2),
    o.preview_only?'Unquoted':Number(o.delivery_fee).toFixed(2),
    o.preview_only?'Pending':Number(o.total).toFixed(2)])
  return '\uFEFF'+[header,...data].map(row=>row.map(csvCell).join(',')).join('\r\n')+'\r\n'
}
