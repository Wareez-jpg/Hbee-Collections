import {isPlaceholder} from './storefront.js'

// All values use selling prices in NGN. Count merchandise on delivery, excluding fees.
const minor=value=>Math.round(Number(value)*100)
export function overview(orders,products,now=new Date(),threshold=2){
  const today=new Date(now.getFullYear(),now.getMonth(),now.getDate())
  const week=new Date(today)
  week.setDate(today.getDate()-(today.getDay()+6)%7)
  const month=new Date(now.getFullYear(),now.getMonth(),1)
  const periods=[['Today',today],['This week',week],['This month',month]]
  const previews=orders.filter(o=>o.preview_only && ['Received','Processing','Shipped'].includes(o.fulfilment))
  const requested=previews.reduce((sum,o)=>sum+o.order_items.reduce((n,line)=>n+line.quantity,0),0)
  const real=orders.filter(o=>o.payment!=='test')
  const completed=real.filter(o=>o.payment==='paid' && o.fulfilment==='Delivered')
  const sellers=new Map()
  const revenue=periods.map(([label,start])=>({label,start,amount:0}))
  let missingDate=0
  for(const order of completed){
    const delivered=new Date(order.order_events.find(e=>e.status==='Delivered')?.created_at)
    if(!Number.isFinite(delivered.getTime())||delivered>now)missingDate++
    else for(const period of revenue){
      if(delivered>=period.start)period.amount+=minor(order.subtotal)
    }
    for(const item of order.order_items){
      const current=sellers.get(item.product_id) || {id:item.product_id,name:item.name,units:0}
      current.units+=Number(item.quantity)
      sellers.set(item.product_id,current)
    }
  }
  const inventory={units:0,unpriced:0,value:0,low:[]}
  for(const piece of products){
    if(piece.archived||piece.demo||isPlaceholder(piece.name)||piece.stock<=0)continue
    inventory.units+=piece.stock
    if(Number(piece.price)>0)inventory.value+=piece.stock*minor(piece.price)
    else inventory.unpriced+=piece.stock
    if(piece.stock<=threshold)inventory.low.push(piece)
  }
  inventory.value/=100
  return {
    previewCount:previews.length,requested,total:real.length,tests:orders.length-real.length,completed:completed.length,
    revenue:revenue.map(({label,amount})=>({label,amount:amount/100})),missingDate,
    sellers:[...sellers.values()].sort((a,b)=>b.units-a.units||a.name.localeCompare(b.name)).slice(0,5),
    inventory
  }
}

export function customers(orders){
  const groups=new Map()
  for(const order of orders){
    const test=order.payment==='test'
    const key=(test?'test:':'sales:')+order.email.trim().toLowerCase()
    if(!groups.has(key))groups.set(key,{key,test,orders:[],sales:0})
    const record=groups.get(key)
    record.orders.push(order)
    if(order.payment==='paid'&&order.fulfilment==='Delivered')record.sales++
  }
  return [...groups.values()].map(r=>{
    r.orders.sort((a,b)=>new Date(b.created_at)-new Date(a.created_at))
    return {...r,latest:r.orders[0]}
  })
}
