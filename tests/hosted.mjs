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
await db.close()
console.log('PASS: unpaid hosted checkout, duplicate prevention, owner access, notification and unchanged stock')
