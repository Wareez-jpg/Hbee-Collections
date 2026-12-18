import assert from 'node:assert/strict'
import {db,asUser,admin,other} from './fixture.mjs'
import {customers} from '../business.js'
import {seedLocal} from './seedLocal.mjs'
import {localBusinessSql,followups,processStock} from '../server/localBusiness.mjs'
await seedLocal({db,once:(_,fn)=>fn(db)},true)
await db.exec(localBusinessSql)
const [order]=await asUser(admin,'select * from orders')
const sale={...order,email:order.email.toUpperCase(),payment:'paid',fulfilment:'Delivered'}
const groups=customers([order,sale,{...sale,email:order.email},{...sale,payment:'refunded'},{...sale,fulfilment:'Cancelled'}])
assert.deepEqual(groups.map(g=>g.sales),[0,2])
const change=(uid,flag)=>followups(db,asUser,uid,{order_key:order.id,flag})
for(const uid of [null,other]){
  await assert.rejects(change(uid,true))
  await assert.rejects(followups(db,asUser,uid,{}))
}
await change(admin,true)
assert.deepEqual(await followups(db,asUser,admin,{}),['test:'+order.email])
assert.deepEqual(await change(admin,false),[])
await assert.rejects(asUser(admin,'select * from local_stock_alerts'))
const calls=[]
const run=()=>processStock(db,{key:'fake',to:'owner@example.test'},async(_,options)=>{
  calls.push(options)
  return calls.length===1?new Response(null,{status:429}):Response.json({id:'accepted'})
})
assert.equal(await run(),'skipped')
await asUser(admin,"update products set name='Chain',stock=4 where published")
const stock=n=>asUser(admin,'update products set stock=$1 where published',[n])
await stock(2)
assert.equal(await run(),'pending')
await db.exec('update local_stock_alerts set retry_at=now()')
assert.equal(await run(),'accepted')
await stock(1)
assert.equal(await run(),undefined)
await stock(3)
await stock(1)
assert.equal(await run(),'accepted')
const keys=calls.map(c=>c.headers['Idempotency-Key'])
assert.equal(keys[0],keys[1])
assert.notEqual(keys[0],keys[2])
assert.deepEqual(JSON.parse(calls[0].body).to,['owner@example.test'])
assert.ok(!calls[0].body.includes(order.email))
console.log('PASS: private follow-ups, repeat customers, simulated owner stock alerts, retry and restock')
await db.close()
