import assert from 'node:assert/strict'
import {overview} from '../business.js'

const now=new Date(2026,11,18,15)
const sale=(day,qty,more={})=>({
  payment:'paid',fulfilment:'Delivered',subtotal:qty*10.25,total:qty*10.25+500,
  order_events:[{status:'Delivered',created_at:new Date(2026,11,day,10).toISOString()}],
  order_items:[{product_id:'a',name:'Ring',quantity:qty}],...more
})
const orders=[sale(18,1),sale(14,2),sale(13,3),sale(0,4),
  sale(18,20,{payment:'test'}),sale(18,10,{payment:'refunded'}),
  sale(18,5,{fulfilment:'Shipped'}),sale(18,2,{fulfilment:'Cancelled'}),
  sale(18,2,{order_items:[{product_id:'b',name:'Ring',quantity:2}]})]
const piece={id:'a',name:'Ring',stock:2,price:'12.56'}
const products=[piece,{...piece,stock:3,price:null},{...piece,archived:true},
  {...piece,demo:true},{...piece,name:'Test necklace'},{...piece,stock:0}]
const report=overview(orders,products,now)
assert.equal(overview(orders,products,now,3).inventory.low.length,2)
assert.equal(overview(orders,products,now,1).inventory.low.length,0)
assert.equal(report.total,8)
assert.equal(report.completed,5)
assert.equal(report.tests,1)
assert.deepEqual(report.revenue.map(r=>r.amount),[30.75,51.25,82])
assert.deepEqual(report.sellers.map(p=>p.units),[10,2])
assert.deepEqual(report.inventory,{units:5,unpriced:3,value:25.12,low:[piece]})
const empty=overview([sale(18,1,{payment:'test'})],[],now)
assert.equal(empty.total,0)
assert.equal(empty.completed,0)
assert.equal(empty.sellers.length,0)
assert.equal(empty.inventory.value,0)
assert.equal(overview([sale(18,1,{order_events:[]})],[],now).missingDate,1)
console.log('PASS: sales exclusions, local date boundaries, best sellers and inventory valuation')

const preview=qty=>sale(18,qty,{preview_only:true,payment:'test',fulfilment:'Received'})
const testReport=overview([preview(1),preview(2),{...preview(1),fulfilment:'Cancelled'}],[{...piece,stock:30}],now)
assert.equal(testReport.previewCount,2)
assert.equal(testReport.requested,3)
assert.equal(testReport.inventory.units,30)
assert.equal(testReport.completed,0)
console.log('PASS: preview quantities separate from inventory and sales')

import {reportRows,reportCsv,isPaid,paymentLabel} from '../reports.js'
const example=sale(18,3,{reference:'HB-EXAMPLE',delivery_fee:500,created_at:now.toISOString(),
  customer:'Private customer',order_items:[{name:'=Ring, "gold"',quantity:3}]})
const unpaid={...example,preview_only:true,payment:'test'}
assert.equal(reportRows(orders,false,'','',now).length,report.completed)
assert.equal(reportRows(orders,false,'2026-12-18','2026-12-18',now).length,2)
assert.equal(reportRows([unpaid,{...example,preview_only:true}],false,'','',now).length,0)
assert.equal(isPaid(unpaid),false)
assert.equal(isPaid(example),true)
assert.match(paymentLabel(unpaid),/Unpaid/)
const csv=reportCsv(reportRows([example,unpaid],false,'','',now),false)
assert.ok(csv.includes("'=Ring, "+'""gold""'))
assert.ok(csv.includes('"30.75","500.00","530.75"'))
assert.ok(!csv.includes(example.customer))
assert.match(reportCsv(reportRows([example,unpaid],true,'','',now),true),/Unquoted/)
console.log('PASS: sales and unpaid CSVs, inclusive dates, amounts, escaping and payment labels')

import {cleanTrash} from '../api/empty-trash.js'
let cleared=[]
const cleanup={
  rpc:async()=>({data:['one.jpg','two.jpg']}),
  storage:{from:()=>({remove:async()=>({error:Error('offline')})})},
  from:()=>({delete:()=>({in:async(_,paths)=>{cleared=paths;return {}}})})
}
await assert.rejects(cleanTrash(cleanup),/offline/)
assert.deepEqual(cleared,[])
cleanup.storage.from=()=>({remove:async()=>({error:null})})
assert.equal(await cleanTrash(cleanup),2)
assert.deepEqual(cleared,['one.jpg','two.jpg'])
console.log('PASS: failed storage cleanup stays queued for retry')
