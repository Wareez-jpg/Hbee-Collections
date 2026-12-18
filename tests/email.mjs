import {customerConfirmation} from '../server/customerConfirmation.mjs'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {readFileSync} from 'node:fs'
import {admin,asUser,other,db} from './fixture.mjs'
import {processAlert,sendAlert} from '../server/ownerEmail.mjs'

await db.exec(readFileSync(new URL('./place-order.sql',import.meta.url),'utf8'))
const [area]=await asUser(admin,"insert into delivery_areas(name,fee) values ('Local',1500) returning id")
const [item]=await asUser(admin,"insert into products(name,category,photo_path,published,price,stock) values ('Test <necklace>','Necklaces',$1,true,12500,10) returning id",[randomUUID()+'.jpg'])
const buyer={name:'Private buyer',email:'buyer@example.test',address:'Hidden street',phone:'0000000000'}
async function submit(token=randomUUID()){
  return (await db.query('select place_test_order($1,$2,$3,$4,$5) as receipt',
    [token,JSON.stringify([{id:item.id,qty:2,price:12500}]),JSON.stringify(buyer),area.id,1500])).rows[0].receipt
}
const settings={key:'fake-test-value',to:'owner@example.test'}
const token=randomUUID()
const receipt=await submit(token)
assert.deepEqual(await submit(token),receipt)
assert.equal((await asUser(admin,'select * from owner_alerts')).length,1)
await assert.rejects(asUser(null,'select * from owner_alerts'),{code:'42501'})
assert.deepEqual(await asUser(other,'select * from owner_alerts'),[])
await assert.rejects(asUser(admin,"update owner_alerts set state='accepted'"),{code:'42501'})
const calls=[]
const mock=async(url,options)=>{
  calls.push({url,...options})
  if(calls.length===1)return new Response(null,{status:429})
  return Response.json({id:'test-accepted'})
}
const run=()=>processAlert(db,settings,mock)
assert.equal(await run(),'pending')
assert.equal(await run(),undefined)
await db.query('update owner_alerts set retry_at=now()')
const results=await Promise.all([run(),run()])
assert.equal(results.filter(x=>x==='accepted').length,1)
assert.equal(calls.length,2)
assert.deepEqual(calls[0].body,calls[1].body)
assert.ok(calls[0].headers['Idempotency-Key'])
assert.equal(calls[0].headers['Idempotency-Key'],calls[1].headers['Idempotency-Key'])
assert.equal(calls[0].url,'https://api.resend.com/emails')
const mail=JSON.parse(calls[0].body)
assert.deepEqual(mail.to,[settings.to])
assert.ok(mail.subject.includes(receipt.reference))
const link='http://127.0.0.1:5232/#admin/orders/'+receipt.reference
assert.ok(mail.html.includes('href="'+link+'"'))
assert.ok(mail.html.includes('View order details'))
assert.ok(mail.text.includes(link))
assert.match(mail.html,/&lt;necklace&gt;/)
assert.match(mail.text,/26,500/)
for(const value of Object.values(buyer))assert.ok(!calls[0].body.includes(value))
await submit(token)
assert.equal(await run(),undefined)
assert.equal(calls.length,2)
await submit()
assert.equal(await processAlert(db,settings,async()=>new Response(null,{status:403})),'failed')
assert.equal(await run(),undefined)
assert.equal((await asUser(admin,'select * from orders')).length,2)
const cancelled=await submit()
await asUser(admin,"select advance_order(id,'Received','Cancelled','') from orders where reference=$1",[cancelled.reference])
assert.equal(await run(),'skipped')
assert.equal(calls.length,2)
const lost=await submit()
assert.equal(await processAlert(db,settings,async()=>{throw Error('offline')}),'pending')
await db.query("update owner_alerts set first_attempt=now()-interval '25 hours',retry_at=now() where state='pending'")
assert.equal(await run(),undefined)
assert.equal((await db.query('select state from owner_alerts join orders on id=order_id where reference=$1',[lost.reference])).rows[0].state,'failed')
await assert.rejects(sendAlert(settings,{payment:'paid'},[],mock))
console.log('PASS: owner-only alerts, simulated Resend retries, duplicate suppression, privacy, cancellation and failure isolation')
const paid={id:randomUUID(),payment:'paid',payment_reference:'sample',currency:'NGN',total:'26500.00',
  reference:receipt.reference,fulfilment:'Received',email:buyer.email}
const proof={order_id:paid.id,reference:'sample',currency:'NGN',amount_minor:2650000,
  status:'success',verified_at:new Date().toISOString()}
for(const payment of ['test','pending','failed','refunded']){
  assert.equal(customerConfirmation({...paid,payment},proof),null)
}
assert.equal(customerConfirmation(paid,null),null)
assert.equal(customerConfirmation({...paid,fulfilment:'Cancelled'},proof),null)
for(const changed of [{verified_at:null},{status:'pending'},{amount_minor:1},{currency:'USD'},{order_id:randomUUID()},{reference:'wrong'}]){
  assert.equal(customerConfirmation(paid,{...proof,...changed}),null)
}
const confirmation=customerConfirmation(paid,proof)
assert.deepEqual(confirmation.to,[buyer.email])
assert.match(confirmation.subject,/Order successful/)
assert.ok(!confirmation.text.includes('#admin'))
console.log('PASS: customer success template requires a matching verified payment record')
await db.close()
