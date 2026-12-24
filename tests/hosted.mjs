import {fulfil} from '../api/fulfil.js'
import {sendUnpaidReceipt} from '../server/unpaidReceipt.mjs'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {admin,asUser,db,other} from './fixture.mjs'
import checkout,{validateInput} from '../api/checkout.js'
import {ownerMessage} from '../server/ownerEmail.mjs'
const [product]=await asUser(admin,"insert into products(name,category,stock,price,photo_path,published) values('Stud Earrings','Earrings',2,500,$1,true) returning id",[randomUUID()+'.jpg'])
const order={attempt:randomUUID(),items:[{id:product.id,qty:2,price:500}],buyer:{
  name:'Fictional Buyer',email:'owner@example.test',phone:'0000000000',address:'1 Fictional Street',city:'Example',region:'Region'}}
assert.deepEqual(validateInput(order),order)
assert.equal(validateInput({...order,items:[...order.items,...order.items]}),null)
await db.exec("insert into hbee_checkout.settings(digest) values(sha256(convert_to('fixture','UTF8')))")
const submit=async(payload,header='fixture',source='a'.repeat(64))=>db.transaction(async tx=>{
  await tx.query("select set_config('request.headers',$1,true)",[JSON.stringify({'x-hbee-checkout':header})])
  await tx.exec('set local role anon')
  return (await tx.query('select preview_checkout($1) as result',[JSON.stringify({...payload,source})])).rows[0].result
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
// Hosted customers and follow-ups remain private, including when a guessed order ID is supplied.
await assert.rejects(asUser(other,'select followups()'),{code:'42501'})
await assert.rejects(asUser(null,'select followups()'),{code:'42501'})
assert.deepEqual((await asUser(admin,'select followups($1,true) as flags',[first.id]))[0].flags,['test:'+order.buyer.email])
assert.deepEqual((await asUser(admin,'select followups($1,false) as flags',[first.id]))[0].flags,[])
await assert.rejects(asUser(null,'select * from discount_codes'),{code:'42501'})
await assert.rejects(asUser(other,"insert into discount_codes(code,percent) values ('SAVE',15)"),{code:'42501'})
await asUser(admin,"insert into discount_codes(code,percent,minimum) values ('SAVE',15,1000)")
const quote=async amount=>(await asUser(null,"select discount_quote('save',$1) as saving",[amount]))[0].saving
assert.equal(await quote(999),null)
assert.equal(Number(await quote(1000)),150)
const discounted={...order,attempt:randomUUID(),discount:{code:'SAVE',amount:150}}
assert.equal(validateInput({...discounted,discount:{code:'SAVE',amount:-1}}),null)
await assert.rejects(submit({...discounted,discount:{code:'SAVE',amount:800}}),/Check discount/)
const reduced=await submit(discounted)
assert.equal(reduced.subtotal,850)
assert.equal(reduced.discount_amount,150)
assert.equal((await tracked(reduced.link)).total,850)
assert.equal((await tracked(reduced.link)).discount_amount,150)
assert.match((await import('../server/customerUpdates.mjs')).simulatedUpdate({...reduced,event:'Delivered'}).text,/Discount/)
assert.match(ownerMessage({...reduced,payment:'test'},reduced.items,'https://example.test').text,/Discount · SAVE/)
await asUser(admin,"update discount_codes set active=false")
assert.equal(await quote(1000),null)
assert.equal((await submit(discounted)).subtotal,850)
await assert.rejects(submit({...discounted,attempt:randomUUID()}),/Check discount/)
await assert.rejects(submit({...discounted,discount:undefined}),/Changed request/)
await asUser(admin,"update discount_codes set active=true,ends=current_date-2")
assert.equal(await quote(1000),null)
console.log('PASS: private hosted follow-ups and discounts, minimum, expiration, pause, forgery rejection, retry and tracking')
const {stockDigest}=await import('../api/low-stock.js')
const notices=async()=> (await db.query('select * from stock_digest()')).rows
await assert.rejects(asUser(admin,'select * from stock_digest()'),{code:'42501'})
assert.deepEqual(await notices(),[])
await asUser(admin,'update business_settings set stock_email=true,threshold=1')
assert.deepEqual(await notices(),[])
await asUser(admin,'update business_settings set threshold=2')
const [notice]=await notices()
assert.equal(notice.name,'Stud Earrings')
const digestClient={
  rpc:async()=>({data:await notices()}),
  from:()=>({update:()=>({in:async(_,ids)=>db.query('update stock_notices set accepted=true where event_id=any($1)',[ids])})})
}
const sentKeys=[]
const sendDigest=()=>stockDigest(digestClient,{key:'fake',to:'owner@example.test'},async(_,req)=>{
  const mail=JSON.parse(req.body)
  assert.deepEqual(mail.to,['owner@example.test'])
  assert.match(mail.text,/Stud Earrings — 2 left/)
  sentKeys.push(req.headers['Idempotency-Key'])
  return sentKeys.length===1?new Response(null,{status:429}):Response.json({id:'ok'})
})
assert.equal(await sendDigest(),1)
assert.equal(sentKeys.length,2)
assert.equal(sentKeys[0],sentKeys[1])
assert.equal(await sendDigest(),0)
for(const n of [1,4,2]){
  await asUser(admin,'update products set stock=$1 where id=$2',[n,product.id])
  assert.equal((await notices()).length,n===2?1:0)
}
assert.notEqual((await notices())[0].event_id,notice.event_id)
await asUser(admin,'update business_settings set stock_email=false')
assert.deepEqual(await notices(),[])
console.log('PASS: owner-only stock digest, opt-in threshold, retry, suppression and restock')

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

const logo=randomUUID()+'.png'
const addLogo="insert into storage.objects(bucket_id,name) values ('branding',$1)"
await assert.rejects(asUser(other,addLogo,[logo]),{code:'42501'})
await asUser(admin,addLogo,[logo])
const brand={name:'A & B <Shop>',caption:'Gold & silver'}
await asUser(admin,"update business_settings set name=$1,caption=$2,images=$3,headline='New headline' where id=1",
  [brand.name,brand.caption,JSON.stringify({logo})])
const [publicBrand]=await asUser(null,'select * from business_settings')
assert.equal(publicBrand.images.logo,logo)
assert.equal(publicBrand.headline,'New headline')
const removeLogo="delete from storage.objects where bucket_id='branding' and name=$1 returning name"
assert.equal((await asUser(admin,removeLogo,[logo])).length,0)
await asUser(admin,"update business_settings set images='{}'")
assert.equal((await asUser(admin,removeLogo,[logo])).length,1)
for(const patch of [{name:'https://example.test'},{city:'---'},{region:'Test\nCity'},
  {email:'a@b@example.test'},{phone:'080+12345678'},{address:'www.example.test'}]){
  assert.equal(validateInput({...order,buyer:{...order.buyer,...patch}}),null)
}
const contact={...order.buyer,email:'Buyer@example.test',phone:'0801 234 5678',address:'12 Test Road\nFlat 4'}
const repeat={...order,attempt:randomUUID(),buyer:contact}
assert.deepEqual(validateInput(repeat),repeat)
assert.equal(validateInput({...repeat,attempt:[repeat.attempt]}),null)
assert.equal(validateInput({...repeat,discount:{code:{toString:null},amount:100}}),null)
assert.equal(validateInput({...repeat,items:[{...order.items[0],id:[product.id]}]}),null)
const fromNetwork=(n,payload)=>submit(payload,'fixture',n.toString(16).padStart(64,'0'))
await asUser(admin,'update products set stock=10 where id=$1',[product.id])
const initial=await fromNetwork(1,repeat)
for(let n=2;n<=5;n++)await fromNetwork(n,{...repeat,attempt:randomUUID()})
for(const buyer of [{...contact,email:'new@example.test',phone:'+234-801-234-5678'},
  {...contact,email:'buyer@example.test',phone:'08012345679'}]){
  await assert.rejects(fromNetwork(6,{...order,attempt:randomUUID(),buyer}),/Too many attempts/)
}
assert.equal((await fromNetwork(7,repeat)).reference,initial.reference)
// Route the actual HTTP handler into the in-memory RPC. No external calls allowed.
const originalFetch=globalThis.fetch
const originalEnv=process.env
let calls=0
try{
  process.env={VERCEL_ENV:'production',VITE_SUPABASE_URL:'https://lsenghkpzjboaxjemflu.supabase.co',
    VITE_SUPABASE_PUBLISHABLE_KEY:'sb_publishable_fixture',HBEE_CHECKOUT_SECRET:'fixture',
    RESEND_API_KEY:'re_fixture',HBEE_ORDER_EMAIL:'owner@example.test'}
  globalThis.fetch=async(url,options)=>{
    calls++
    assert.equal(url.pathname,'/rest/v1/rpc/preview_checkout')
    const {payload}=JSON.parse(options.body)
    const rpc=submit(payload,options.headers['x-hbee-checkout'],payload.source)
    await assert.rejects(rpc,/Too many attempts/)
    return {ok:false,json:async()=>({message:'Too many attempts'})}
  }
  const request=async(body,type='application/json; charset=utf-8')=>{
    const response={setHeader(){},status(code){this.code=code;return this},json(data){return [this.code,data]}}
    return checkout({method:'POST',body,headers:{host:'shop.example.test',origin:'https://shop.example.test','content-type':type}},response)
  }
  assert.deepEqual(await request(repeat,'application/jsonp'),[403,{error:'origin'}])
  assert.deepEqual(await request({...repeat,buyer:{...contact,name:'https://example.test'}}),[400,{error:'details'}])
  assert.equal(calls,0)
  assert.deepEqual(await request({...repeat,attempt:randomUUID()}),[429,{error:'limit'}])
  assert.equal(calls,1)
}finally{
  globalThis.fetch=originalFetch
  process.env=originalEnv
}
await fromNetwork(8,{...order,attempt:randomUUID(),buyer:{...contact,email:'new@example.test',phone:'08012345679'}})
await db.query("update orders set created_at=now()-interval '11 minutes' where id=$1",[initial.id])
await fromNetwork(9,{...repeat,attempt:randomUUID()})
console.log('PASS: cross-network contact limits, retry safety, expiry and independent buyers')
await db.close()
const branded=[]
await notifyOrder(first,sandbox.to,{...sandbox,brand},'https://example.test',async(url,options)=>{
  branded.push(JSON.parse(options.body))
  return {ok:true,json:async()=>({id:'mock'})}
},()=>{})
assert.equal(branded.length,2)
for(const mail of branded){
  assert.ok(mail.subject.startsWith(brand.name))
  assert.ok(mail.html.includes('A &amp; B &lt;Shop&gt;'))
  assert.ok(mail.html.includes('Gold &amp; silver'))
  assert.ok(!mail.html.includes('<Shop>'))
}
console.log('PASS: editable branding, protected artwork and escaped order emails')
