import assert from 'node:assert/strict'
import {db,admin,other,asUser} from './fixture.mjs'
import {previewUpdates,verifiedUpdate,localNotice} from '../server/customerUpdates.mjs'
import {randomUUID} from 'node:crypto'
import {readFileSync} from 'node:fs'

await db.exec(readFileSync(new URL('./place-order.sql',import.meta.url),'utf8'))
const [zone]=await asUser(admin,"insert into delivery_areas(name,fee) values('Fictional area',1500) returning id")
const [item]=await asUser(admin,"insert into products(name,category,photo_path,price,stock,published) values('Test <ring>','Rings',$1,12500,4,true) returning id",[randomUUID()+'.jpg'])
const buyer={name:'Test Buyer',email:'buyer@example.test',phone:'0000000000',address:'123 Test Street'}
const submit=()=>db.query('select place_test_order($1,$2,$3,$4,$5)',[randomUUID(),JSON.stringify([{id:item.id,qty:1,price:12500}]),JSON.stringify(buyer),zone.id,1500])
await submit()
await submit()
const [a,b]=await asUser(admin,'select * from orders')
const getLink=async(uid,id)=>(await asUser(uid,'select owner_tracking_link($1) as token',[id]))[0].token
const track=async token=>(await asUser(null,'select track_order($1) as data',[token]))[0].data
const token=await getLink(admin,a.id)
assert.match(token,/^[0-9a-f]{64}$/)
assert.notEqual(token,await getLink(admin,b.id))
await assert.rejects(getLink(null,a.id),{code:'42501'})
assert.equal(await getLink(other,a.id),null)
for(const uid of [null,other,admin])await assert.rejects(asUser(uid,'select * from hbee_private.tracking_links'),{code:'42501'})
for(const wrong of [null,'',a.id,a.reference,'0'.repeat(64)])assert.equal(await track(wrong),null)
const first=await track(token)
assert.equal(first.reference,a.reference)
assert.equal(first.payment,'test')
assert.equal(first.fulfilment,'Received')
assert.equal(first.total,14000)
assert.equal(first.items[0].quantity,1)
for(const value of [...Object.values(buyer),a.id,a.attempt,a.request_hash,b.reference,token])assert.ok(!JSON.stringify(first).includes(value))
const advance=(id,from,to)=>asUser(admin,"select advance_order($1,$2,$3,'SHIP-TEST')",[id,from,to])
await advance(a.id,'Received','Processing')
assert.equal((await track(token)).tracking,'')
await advance(a.id,'Processing','Shipped')
assert.equal((await track(token)).tracking,'SHIP-TEST')
assert.equal((await track(token)).fulfilment,'Shipped')
await advance(a.id,'Shipped','Delivered')
assert.deepEqual((await track(token)).history.map(e=>e.status),['Received','Processing','Shipped','Delivered'])
await advance(b.id,'Received','Cancelled')
assert.equal((await track(await getLink(admin,b.id))).fulfilment,'Cancelled')
const order={...a,order_items:[{name:'Test <ring>',quantity:1,unit_price:12500}]}
const local='http://127.0.0.1:5186'
const delivered={...order,tracking:'SHIP-TEST',order_events:(await track(token)).history}
for(const event of ['Shipped','Delivered']){
  const notice=localNotice(delivered,event,token,local)
  assert.ok(notice.html.includes('SHIP-TEST')&&notice.html.includes('#track/'+token))
  assert.ok(!notice.to&&!notice.html.includes(buyer.email))
}
for(const event of ['Received','Refunded','Cancelled','Processing'])assert.equal(localNotice(delivered,event,token,local),null)
const cancelled={...order,order_events:[{status:'Cancelled'}]}
assert.match(localNotice(cancelled,'Cancelled',token,local).text,/cancelled/)
assert.equal(localNotice(cancelled,'Delivered',token,local),null)
assert.equal(localNotice(delivered,'Shipped',token,'https://example.test'),null)
console.log('PASS: local inbox only includes recorded fulfilment events without recipients')
const previews=previewUpdates(order,token,'http://127.0.0.1:5242')
assert.equal(previews.length,5)
for(const m of previews){
  assert.ok(!m.to && !m.html.includes('#admin') && !m.html.includes(buyer.email))
  assert.ok(m.html.includes('&lt;ring&gt;') && m.html.includes('#track/'+token) && m.text.includes('#track/'+token))
}
const origin='https://example.test'
const proof={order_id:a.id,status:'success',reference:'pay-test',verified_at:'test',amount_minor:1400000,currency:'NGN'}
const paid={...order,payment:'paid',payment_reference:'pay-test'}
for(const {event} of previews)assert.equal(verifiedUpdate({...order,fulfilment:event},proof,event,token,origin),null)
for(const event of ['Received','Shipped','Delivered']){
  const current={...paid,fulfilment:event}
  assert.equal(verifiedUpdate(current,null,event,token,origin),null)
  assert.equal(verifiedUpdate(current,{...proof,amount_minor:10},event,token,origin),null)
  const message=verifiedUpdate(current,proof,event,token,origin).message
  assert.deepEqual(message.to,[buyer.email])
  assert.ok(message.html.includes(origin+'/#track/'+token))
}
assert.equal(verifiedUpdate(paid,proof,'Refunded',token,origin),null)
assert.ok(verifiedUpdate({...paid,payment:'refunded'},{...proof,status:'refunded',refund_id:'sample'},'Refunded',token,origin))
await db.query("update hbee_private.tracking_links set expires_at=now()-interval '1 hour' where order_id=$1",[a.id])
assert.equal(await track(token),null)
assert.equal(await getLink(admin,a.id),null)
console.log('PASS: tracking isolation, live states, expiry, limited fields, five email previews and verification gates')
await db.close()
