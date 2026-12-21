import {checkoutLimit,saveTestOrder} from '../server/localCheckout.mjs'
import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import {db,admin,other,asUser} from './fixture.mjs'
import {randomUUID} from 'node:crypto'

await db.exec(readFileSync(new URL('./place-order.sql',import.meta.url),'utf8'))
const [zone]=await asUser(admin,"insert into delivery_areas(name,fee) values('Test area',100) returning id")
const [product]=await asUser(admin,"insert into products(name,category,photo_path,price,stock,published) values('Test','Rings',$1,22.25,3,true) returning id",[randomUUID()+'.jpg'])
const buyer={name:'Test Customer',email:'test@example.test',phone:'0000000000',address:'Test street'}
const item={id:product.id,qty:2,price:22.25}
const sql='select place_test_order($1,$2,$3,$4,$5) receipt'
const args=(token=randomUUID(),cart=[item],fee=100,user=buyer)=>[token,JSON.stringify(cart),JSON.stringify(user),zone.id,fee]
const place=async(...values)=>(await db.query(sql,args(...values))).rows[0].receipt
const stock=async()=> (await asUser(admin,'select stock from products where id=$1',[item.id]))[0].stock
const advance=(uid,id,from,to)=>asUser(uid,'select advance_order($1,$2,$3,$4)',[id,from,to,'TRACK'])
for(const cart of [[],[item,item],[{...item,qty:4}],[{...item,qty:0}],[{...item,qty:1.5}],[{...item,price:1}]]){
  await assert.rejects(place(undefined,cart))
}
await assert.rejects(place(undefined,[item],0))
await assert.rejects(place(undefined,[item],100,{...buyer,email:'bad'}))
assert.equal(await stock(),3)
const token=randomUUID()
const receipt=await place(token)
const [beforeDelete]=await asUser(admin,'select revision,stock,published,archived from products where id=$1',[item.id])
await assert.rejects(asUser(admin,'select product_trash($1,$2,false)',[item.id,beforeDelete.revision]),e=>['23503','23001'].includes(e.code))
assert.deepEqual((await asUser(admin,'select revision,stock,published,archived from products where id=$1',[item.id]))[0],beforeDelete)
console.log('PASS: deleting an ordered piece rolls back without changing stock or publication')
assert.equal(receipt.total,144.5)
assert.equal(receipt.payment,'test')
assert.deepEqual(await place(token),receipt)
await assert.rejects(place(token,[{...item,qty:1}]))
await assert.rejects(place())
assert.equal(await stock(),1)
const [order]=await asUser(admin,'select * from orders')
await asUser(admin,"update delivery_areas set name='Updated',fee=250,active=false where id=$1",[zone.id])
assert.deepEqual(await asUser(null,'select * from delivery_areas'),[])
await assert.rejects(place(undefined,[{...item,qty:1}],250))
await asUser(admin,'update delivery_areas set active=true where id=$1',[zone.id])
await assert.rejects(place(undefined,[{...item,qty:1}],100))
await asUser(admin,'update delivery_areas set fee=100 where id=$1',[zone.id])
await asUser(admin,"update products set name='Updated name',price=null where id=$1",[item.id])
await assert.rejects(place(undefined,[{...item,qty:1,price:null}]))
await asUser(admin,'update products set price=22.25 where id=$1',[item.id])
assert.deepEqual(await asUser(admin,'select area,total::float8 as total from orders'),[{area:'Test area',total:144.5}])
assert.deepEqual(await asUser(admin,'select name,unit_price::float8 as price from order_items'),[{name:'Test',price:22.25}])
for(const uid of [other,null]){
  for(const table of ['orders','order_items','order_events']){
    if(uid)assert.deepEqual(await asUser(uid,'select * from '+table),[])
    else await assert.rejects(asUser(uid,'select * from '+table))
  }
  await assert.rejects(advance(uid,order.id,'Received','Processing'))
  await assert.rejects(asUser(uid,sql,args()))
  await assert.rejects(asUser(uid,"insert into delivery_areas(name,fee) values('Other',0)"))
}
await assert.rejects(asUser(admin,"update orders set payment='paid'"))
await assert.rejects(advance(admin,order.id,'Received','Delivered'))
await advance(admin,order.id,'Received','Cancelled')
await assert.rejects(advance(admin,order.id,'Received','Cancelled'))
assert.equal(await stock(),3)
const second=await place(undefined,[{...item,qty:3}])
assert.notEqual(second.reference,receipt.reference)
const [{id}]=await asUser(admin,'select id from orders where reference=$1',[second.reference])
assert.equal(await stock(),0)
assert.equal((await asUser(null,'select * from products where id=$1',[item.id])).length,0)
await advance(admin,id,'Received','Processing')
await advance(admin,id,'Processing','Shipped')
await assert.rejects(advance(admin,id,'Shipped','Cancelled'))
await advance(admin,id,'Shipped','Delivered')
assert.deepEqual(await asUser(admin,'select payment,fulfilment,tracking from orders where id=$1',[id]),[{payment:'test',fulfilment:'Delivered',tracking:'TRACK'}])
assert.equal((await asUser(admin,'select * from order_events where order_id=$1',[id])).length,4)
await asUser(admin,'update products set archived=true where id=$1',[item.id])
assert.deepEqual(await asUser(admin,'delete from products where id=$1 returning id',[item.id]),[])
await assert.rejects(db.query('delete from products where id=$1',[item.id]),{code:'23001',constraint:'order_items_product_id_fkey'})
console.log('PASS: checkout totals, retries, stock, privacy, cancellation, fulfilment and history')

// Competing guest submissions for a single remaining piece on the local server.
const [last]=await asUser(admin,"insert into products(name,category,price,stock,published,photo_path) values('Single piece','Rings',50,1,true,$1) returning id",[randomUUID()+'.jpg'])
const requests=['a','b'].map(key=>({
  token:randomUUID(),buyer:{...buyer,email:key+'@example.test'},area_id:zone.id,
  quoted_fee:100,cart:[{id:last.id,qty:1,price:50}]
}))
const results=await Promise.allSettled(requests.map(request=>saveTestOrder(db,request)))
assert.equal(results.filter(r=>r.status==='fulfilled').length,1)
const winner=results.findIndex(r=>r.status==='fulfilled')
const saved=results[winner].value
assert.equal(saved.total,150)
assert.match(saved.link,/^[a-f0-9]{64}$/)
assert.deepEqual(await saveTestOrder(db,requests[winner]),saved)
assert.equal((await asUser(admin,'select stock from products where id=$1',[last.id]))[0].stock,0)
const matches=await asUser(admin,'select * from orders where attempt in ($1,$2)',requests.map(r=>r.token))
assert.equal(matches.length,1)
assert.equal(matches[0].email,requests[winner].buyer.email)
const tracked=async()=> (await asUser(null,'select track_order($1) as data',[saved.link]))[0].data
assert.equal((await tracked()).reference,saved.reference)
await advance(admin,matches[0].id,'Received','Processing')
assert.equal((await tracked()).fulfilment,'Processing')
let now=0
const limit=checkoutLimit(()=>now)
for(let i=0;i<10;i++)assert.equal(limit(),0)
assert.equal(limit(),60)
now=59999
assert.equal(limit(),1)
now=60000
assert.equal(limit(),0)
console.log('PASS: one winner for the last piece, receipt retries, tracking and checkout limit expiry')
await db.close()
