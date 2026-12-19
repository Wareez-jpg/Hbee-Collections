import {fulfil} from '../api/fulfil.js'
import {sendUnpaidReceipt} from '../server/unpaidReceipt.mjs'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {admin,asUser,db,other} from './fixture.mjs'
import {validateInput} from '../api/checkout.js'
import {ownerMessage} from '../server/ownerEmail.mjs'
const [product]=await asUser(admin,"insert into products(name,category,stock,price,photo_path,published) values('Stud Earrings','Earrings',2,500,$1,true) returning id",[randomUUID()+'.jpg'])
const order={attempt:randomUUID(),items:[{id:product.id,qty:2,price:500}],buyer:{
  name:'Fictional Buyer',email:'owner@example.test',phone:'0000000000',address:'1 Fictional Street',city:'Example',region:'Region'}}
assert.deepEqual(validateInput(order),order)
assert.equal(validateInput({...order,items:[...order.items,...order.items]}),null)
await db.exec("insert into hbee_checkout.settings(digest) values(sha256(convert_to('fixture','UTF8')))")
const submit=async(payload,header='fixture')=>db.transaction(async tx=>{
  await tx.query("select set_config('request.headers',$1,true)",[JSON.stringify({'x-hbee-checkout':header})])
  await tx.exec('set local role anon')
  return (await tx.query('select preview_checkout($1) as result',[JSON.stringify({...payload,source:'a'.repeat(64)})])).rows[0].result
})
await assert.rejects(submit(order,'wrong'),{code:'42501'})
for(const patch of [{price:55},{qty:3}])await assert.rejects(submit({...order,items:[{...order.items[0],...patch}]}))
const first=await submit(order)
assert.equal(first.subtotal,1000)
assert.equal(first.lease,1)
const second=await submit(order)
assert.equal(second.lease,null)
assert.equal(first.reference,second.reference)
await submit({attempt:order.attempt,action:'alert',lease:1,provider:'mock'})
assert.equal((await asUser(admin,'select state from owner_alerts'))[0].state,'accepted')
assert.equal((await asUser(other,'select id from orders')).length,0)
await assert.rejects(asUser(null,'select * from orders'))
const mail=ownerMessage({...first,payment:'test'},first.items,'https://preview.example.test')
assert(mail.html.includes('https://preview.example.test/#admin/orders/'+first.reference))
assert(!mail.html.includes(order.buyer.email))
await assert.rejects(asUser(admin,"select advance_order($1,'Received','Processing')",[first.id]))
await asUser(admin,"select advance_order($1,'Received','Cancelled')",[first.id])
assert.equal((await asUser(admin,'select stock from products where id=$1',[product.id]))[0].stock,2)

assert.match(first.link,/^[0-9a-f]{64}$/)
assert.equal(first.link,second.link)
const tracked=async token=>(await asUser(null,'select track_order($1) as result',[token]))[0].result
assert.equal((await tracked(first.link)).fulfilment,'Cancelled')
const fresh=await submit({...order,attempt:randomUUID()})
assert.notEqual(fresh.link,first.link)
const rpc=(payload,user=admin,secret='fixture')=>db.transaction(async tx=>{
  await tx.query("select set_config('request.headers',$1,true),set_config('request.jwt.claim.sub',$2,true)",
    [JSON.stringify({'x-hbee-checkout':secret}),user||''])
  await tx.exec(user?'set local role authenticated':'set local role anon')
  return (await tx.query('select preview_fulfil($1) as result',[JSON.stringify(payload)])).rows[0].result
})
const start={action:'advance',id:fresh.id,expected:'Received',destination:'Processing'}
await assert.rejects(rpc(start,null))
await assert.rejects(rpc(start,other))
await assert.rejects(rpc(start,admin,'wrong'))
await rpc(start)
await assert.rejects(rpc(start))
const ship={...start,expected:'Processing',destination:'Shipped'}
await assert.rejects(rpc(ship))
const settings={to:order.buyer.email,key:'fake'}
const updates=[]
const capture=async(url,opts)=>{
  updates.push(JSON.parse(opts.body))
  return {ok:true,json:async()=>({id:'mock'})}
}
const shipment={...ship,courier:'Test & Co',tracking:'T-123',email:'attacker@example.test'}
assert.equal((await fulfil(shipment,rpc,settings,capture)).notice,'accepted')
await assert.rejects(fulfil(shipment,rpc,settings,capture))
await assert.rejects(fulfil({...shipment,action:'retry'},rpc,settings,capture))
const view=await tracked(fresh.link)
assert.equal(view.tracking,'T-123')
assert.equal(view.courier,'Test & Co')
assert.equal(view.preview,true)
assert(!JSON.stringify(view).includes(order.buyer.email))
assert.deepEqual(updates[0].to,[order.buyer.email])
assert(updates[0].html.includes('Test &amp; Co'))
assert(updates[0].html.includes('#track/'+fresh.link))
assert(!updates[0].html.includes('#admin'))
const deliver={...start,expected:'Shipped',destination:'Delivered'}
assert.equal((await fulfil(deliver,rpc,settings,async()=>({ok:false,status:503}))).notice,'failed')
assert.equal((await fulfil({...deliver,action:'retry'},rpc,settings,capture)).notice,'accepted')
assert.equal(updates.length,2)
assert.equal((await tracked(fresh.link)).fulfilment,'Delivered')
assert.equal((await asUser(admin,'select stock from products where id=$1',[product.id]))[0].stock,2)
const outside=await submit({...order,attempt:randomUUID(),buyer:{...order.buyer,email:'other@example.test'}})
assert.equal((await fulfil({...start,id:outside.id,destination:'Cancelled'},rpc,settings,capture)).notice,'skipped')
assert.equal(updates.length,2)
console.log('PASS: private tracking, admin transitions, courier, email retry and test recipient restriction')
await db.close()
console.log('PASS: unpaid hosted checkout, duplicate prevention, owner access, notification and unchanged stock')

const sent=[]
const transport=async(url,opts)=>{
  sent.push({data:JSON.parse(opts.body),key:opts.headers['Idempotency-Key']})
  return {ok:true,json:async()=>({id:'test-id'})}
}
const sandbox={key:'fake',to:'owner@example.test'}
await sendUnpaidReceipt(first,'other@example.test',sandbox,transport)
await sendUnpaidReceipt(second,sandbox.to,sandbox,transport)
assert.equal(sent.length,0)
await sendUnpaidReceipt(first,sandbox.to,sandbox,transport)
assert.equal(sent.length,1)
assert.match(sent[0].data.text,/unpaid/)
assert(sent[0].data.html.includes('#track/'+first.link))
assert(sent[0].data.text.includes('#track/'+first.link))
assert(sent[0].data.html.includes(first.reference))
assert(!sent[0].data.html.includes('#admin'))
assert.equal(sent[0].key,'hbee/unpaid-receipt/'+first.id)
const sender={...sandbox,from:'store@example.test'}
await sendUnpaidReceipt(first,'buyer@example.test',sender,transport)
assert.deepEqual(sent[1].data.to,['buyer@example.test'])
assert(sent[1].data.from.includes(sender.from))
await sendUnpaidReceipt(first,'buyer@example.test,other@example.test',sender,transport)
assert.equal(sent.length,2)
console.log('PASS: unpaid receipt, restricted test recipient and separate owner link')

const {notifyOrder}=await import('../server/notifyOrder.mjs')
const logs=[],keys=[]
const fake=async(url,opts)=>{
  keys.push(opts.headers['Idempotency-Key'])
  if(keys.length===1)return {ok:false,status:429}
  return transport(url,opts)
}
const log=(...args)=>logs.push(args.join(' '))
const result=await notifyOrder(first,sandbox.to,sandbox,'https://example.test',fake,log,async()=>{})
assert.equal(result.id,'test-id')
assert.equal(keys.length,3)
assert.equal(keys[0],keys[2])
assert.notEqual(keys[0],keys[1])
assert.match(logs.join(' '),/owner accepted/)
assert.match(logs.join(' '),/receipt accepted/)
await notifyOrder(first,'buyer@example.test',sandbox,'https://example.test',async()=>({ok:false,status:403}),log)
assert.match(logs.slice(2).join(' '),/owner HTTP 403/)
assert.match(logs.slice(2).join(' '),/receipt test inbox only/)
assert(!logs.join('').includes('@'))
console.log('PASS: separate email diagnostics and idempotent retry')
