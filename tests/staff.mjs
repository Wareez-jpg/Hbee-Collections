import {sendStaffNotices} from '../server/staffNotices.mjs'
import {previewAllowed,accessStatus,staffBranch,staffProject} from '../staffEnvironment.js'
import {inviteFromFragment,staffCallback} from '../invite.js'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {admin,other,db,asUser,once} from './fixture.mjs'
import {seedLocal} from './seedLocal.mjs'
import {staffRequest} from '../api/staff.js'

for(const search of ['', '?staff=invite']){
  assert.deepEqual(staffCallback(search,'#access_token=a&refresh_token=b&type=invite'),{access_token:'a',refresh_token:'b'})
  assert.equal(staffCallback(search,'#error=access_denied&error_code=otp_expired'),null)
  assert.equal(staffCallback(search,'#type=invite&access_token=a'),null)
}
assert.equal(staffCallback('?staff=invite',''),null)
assert.equal(staffCallback('?staff=invite','#type=recovery&token_hash=x'),null)
assert.deepEqual(staffCallback('?type=invite&token_hash=x',''),{type:'invite',token_hash:'x'})
assert.deepEqual(staffCallback('?staff=invite','#token_hash=x'),{type:'invite',token_hash:'x'})
for(const search of ['','?staff=invite'])
  assert.deepEqual(staffCallback(search,'#type=recovery&access_token=a&refresh_token=b'),{access_token:'a',refresh_token:'b'})
for(const hash of ['','#shop','#admin/staff','#token_hash=x'])
  assert.equal(staffCallback('',hash),undefined)
assert.deepEqual(inviteFromFragment('#type=invite&access_token=a&refresh_token=b'),{access_token:'a',refresh_token:'b'})
assert.deepEqual(inviteFromFragment('#token_hash=example'),{type:'invite',token_hash:'example'})
for(const hash of ['#type=invite','#type=recovery&access_token=a&refresh_token=b','#error=expired','#access_token=a'])assert.equal(inviteFromFragment(hash),null)
assert.equal(previewAllowed('preview',staffBranch,staffProject),true)
assert.equal(previewAllowed('preview',staffBranch,'https://wrong.supabase.co'),false)
assert.equal(previewAllowed('preview','other',staffProject),false)
assert.equal(accessStatus(null,{code:'PGRST202'}),'missing')
assert.equal(accessStatus(null,{code:'network'}),'unavailable')
assert.equal(accessStatus(null,null),'denied')
await seedLocal({db,once},true)
const origin='https://shop.example.test'
const role=async uid=>(await asUser(uid,'select my_staff_role() role'))[0].role
const sessions=new Map([['owner',admin],['staff',other]])
let sends=0
const backend={
  verify:token=>sessions.get(token),role,
  async invite(email,redirect){
    assert.equal(redirect,origin+'/?staff=invite')
    sends++
    await db.query('update auth.users set email=$1,invited_at=now() where id=$2',[email,other])
    return other
  },
  async command(actor,action,payload){
    return db.transaction(async tx=>{
      await tx.exec('set local role service_role')
      return (await tx.query('select staff_command($1,$2,$3) result',[actor,action,JSON.stringify(payload)])).rows[0].result
    })
  }
}
const post=(token,body,site=origin)=>staffRequest({method:'POST',body,
  headers:{origin:site,authorization:'Bearer '+token,'content-type':'application/json'}},origin,backend)
const invite={action:'invite',email:'sales@example.test',name:'Local Manager',role:'sales'}
const change={action:'change',id:other,role:'developer'}
const revoke={action:'revoke',id:other}
const denied=async promise=>assert.equal((await promise).status,403)
const blocked=promise=>assert.rejects(promise,{code:'42501'})
assert.equal(await role(admin),'owner')
assert.equal(await role('00000000-0000-4000-8000-000000000003'),'developer')
await denied(post('bad',invite))
await denied(post('staff',{...invite,actor_id:admin}))
await denied(post('owner',invite,'https://wrong.example.test'))
assert.equal((await post('owner',{...invite,role:'owner'})).status,400)
assert.equal(sends,0)
assert.equal((await post('owner',invite)).status,200)
assert.equal(sends,1)
const resend={action:'resend',id:other,email:'not-the-recipient@example.test'}
let replacement
backend.setupLink=async(email,url)=>{replacement={email,url};return true}
await denied(post('staff',resend))
await denied(post('owner',{...resend,id:admin}))
assert.equal(replacement,undefined)
assert.equal((await post('owner',resend)).status,200)
assert.deepEqual(replacement,{email:invite.email,url:origin+'/?staff=invite'})
assert.equal(await role(other),null)
await denied(post('staff',{action:'activate'}))
await db.query("update auth.users set email_confirmed_at=now(),encrypted_password='fixture' where id=$1",[other])
assert.equal((await asUser(other,'select pending_staff_invite() ok'))[0].ok,true)
assert.equal((await post('staff',{action:'activate'})).status,200)
await denied(post('staff',{action:'activate'}))
assert.equal(await role(other),'sales')
await denied(post('owner',resend))
await denied(post('staff',{action:'list'}))
await denied(post('staff',{...change,role:'owner',actor_id:admin}))
await denied(post('owner',{...change,role:'owner'}))
await denied(post('owner',{...revoke,id:admin}))
await blocked(asUser(other,"update product_admins set staff_role='owner'"))
await blocked(asUser(admin,"select staff_command($1,'list','{}')",[admin]))
await blocked(asUser(other,"select staff_command($1,'list','{}')",[admin]))
await blocked(asUser(other,'select * from hbee_private.staff_events'))
await blocked(backend.command(other,'revoke',{id:admin}))
await assert.rejects(db.query("update product_admins set status='revoked' where user_id=$1",[admin]))
await assert.rejects(db.query('delete from auth.users where id=$1',[admin]))
const [order]=await asUser(other,'select id,owner_tracking_link(id) link from orders')
assert.ok(order.link)
await asUser(other,"select advance_order($1,'Received','Processing','')",[order.id])
await asUser(other,"select advance_order($1,'Processing','Shipped','TEST-TRACK')",[order.id])
await blocked(asUser(other,"update orders set payment='test'"))
await blocked(asUser(other,"update orders set payment='refunded'"))
const [item]=await asUser(other,"insert into products(name,category,stock) values('Manager item','Rings',3) returning id")
assert.equal((await asUser(other,'update products set stock=4 where id=$1 returning id',[item.id])).length,1)
const upload=bucket=>asUser(other,'insert into storage.objects(bucket_id,name) values ($1,$2)',[bucket,randomUUID()+'.jpg'])
await upload('product-photos')
await blocked(upload('branding'))
await blocked(upload('hero-photos'))
await blocked(asUser(other,"insert into discount_codes(code,percent) values('TEST',10)"))
for(const statement of ["update business_settings set name='Changed'","update delivery_areas set fee=0","update homepage set slides=array['cover']","update home_displays set revision=gen_random_uuid()"])
  assert.deepEqual(await asUser(other,statement+' returning 1'),[])
assert.equal((await post('owner',change)).status,200)
assert.equal(await role(other),'developer')
async function noOperations(){
  assert.deepEqual(await asUser(other,'select * from orders'),[])
  assert.deepEqual(await asUser(other,'select * from order_items'),[])
  assert.deepEqual(await asUser(other,'select * from order_events'),[])
  assert.deepEqual(await asUser(other,'select * from products where id=$1',[item.id]),[])
  assert.equal((await asUser(other,'select owner_tracking_link($1) link',[order.id]))[0].link,null)
  await blocked(asUser(other,'select followups()'))
  await blocked(asUser(other,"select advance_order($1,'Shipped','Delivered','')",[order.id]))
  await blocked(asUser(other,"select preview_fulfil('{}')"))
  await blocked(upload('product-photos'))
  await denied(post('staff',{action:'list'}))
}
await noOperations()
assert.equal((await post('owner',{...change,role:'sales'})).status,200)
assert.equal((await post('owner',revoke)).status,200)
assert.equal(await role(other),null)
await noOperations()
await denied(post('staff',{action:'activate'}))
const {body}=await post('owner',{action:'list'})
assert.equal(body.people.find(p=>p.id===other).status,'revoked')
assert.deepEqual(body.events.slice(0,5).map(e=>e.action),['revoke','change','change','activate','invite'])
const removeUser={action:'delete',id:other,email:invite.email}
await denied(post('staff',removeUser))
await denied(post('owner',{...removeUser,id:admin}))
await denied(post('owner',{...removeUser,email:'wrong@example.test'}))
await blocked(backend.command(other,'delete',removeUser))
await blocked(asUser(admin,'select staff_mail()'))
await blocked(asUser(other,'select * from hbee_private.staff_notices'))
assert.equal(body.unsent,1)
const custom={action:'saveRole',name:'Stock assistant',permissions:['products']}
await denied(post('staff',custom))
assert.equal((await post('owner',{...custom,role:'owner'})).status,400)
await blocked(backend.command(admin,'saveRole',{...custom,permissions:['staff']}))
assert.equal((await post('owner',{...custom,permissions:['payments']})).status,400)
const created=await post('owner',custom)
assert.equal(created.status,200)
const code=created.body.role
assert.ok(code.startsWith('custom:'))
const restore={action:'restore',id:other,email:invite.email,role:code}
await denied(post('staff',restore))
await denied(post('owner',{...restore,email:'wrong@example.test'}))
await denied(post('owner',{...restore,role:'owner'}))
assert.equal((await post('owner',invite)).status,409)
assert.equal(sends,1)
assert.equal((await post('owner',restore)).body.status,'active')
await denied(post('owner',restore))
assert.equal(await role(other),code)
await denied(post('owner',removeUser))
assert.equal((await post('owner',{action:'list'})).body.unsent,0)
const service={rpc:async(fn,params)=>{
  assert.equal(fn,'staff_mail')
  return {data:(await db.query('select staff_mail($1) message',[params.delivered||null])).rows[0].message}
}}
const env={VERCEL_ENV:'production',RESEND_API_KEY:'test',HBEE_STAFF_FROM:'team@example.test',VITE_SUPABASE_URL:'https://example.test'}
const mail=[]
const fakeRequest=async(url,options)=>{
  if(String(url).startsWith('https://example.test/'))return Response.json([{name:'A & B'}])
  assert.equal(url,'https://api.resend.com/emails')
  mail.push({...JSON.parse(options.body),key:options.headers['Idempotency-Key']})
  return Response.json({id:'test-only'})
}
let attempts=0
backend.flushNotices=async()=>{attempts++;throw Error('offline')}

assert.deepEqual(await asUser(other,'select * from orders'),[])
await blocked(asUser(other,'select followups()'))
await blocked(asUser(other,"select advance_order($1,'Shipped','Delivered','')",[order.id]))
await upload('product-photos')
await blocked(upload('branding'))
assert.equal((await asUser(other,'select id from products where id=$1',[item.id])).length,1)
await denied(post('staff',{action:'health'}))
await denied(post('staff',custom))
assert.equal((await post('owner',{...custom,role:code,name:'Dispatch',permissions:['orders']})).status,200)
assert.equal(attempts,1)
assert.equal(await sendStaffNotices(service,{...env,VERCEL_ENV:'preview'},fakeRequest),false)
const testing={...env,HBEE_STAFF_FROM:'',HBEE_ORDER_EMAIL:'different@example.test'}
await sendStaffNotices(service,testing,fakeRequest)
assert.equal(mail.length,0)
assert.equal((await post('owner',{action:'list'})).body.unsent,1)
await db.query("update hbee_private.staff_notices set retry_at=now()")
assert.equal(await sendStaffNotices(service,{...testing,HBEE_ORDER_EMAIL:invite.email},fakeRequest),true)
assert.match(mail[0].from,/onboarding@resend\.dev/)
assert.equal(mail.length,1)
assert.match(mail[0].text,/Products and inventory/)
assert.match(mail[0].html,/A &amp; B/)
assert.deepEqual(mail[0].to,[invite.email])
assert.equal((await asUser(other,'select owner_tracking_link($1) link',[order.id]))[0].link,order.link)
assert.ok((await asUser(other,'select id from orders')).length)
await blocked(upload('product-photos'))
assert.deepEqual(await asUser(other,'select id from products where id=$1',[item.id]),[])
assert.equal((await post('owner',{...custom,role:code,permissions:['discounts','diagnostics']})).status,200)
assert.equal((await post('staff',{action:'health'})).status,200)
await asUser(other,"insert into discount_codes(code,percent) values('TEAM10',10)")
assert.deepEqual(await asUser(other,'select * from orders'),[])
await denied(post('staff',{action:'list'}))
const dev='00000000-0000-4000-8000-000000000003'
const [updated]=await asUser(dev,"select set_staff_name('Ayo','Bello') profile")
assert.equal(updated.profile.name,'Ayo Bello')
assert.equal(updated.profile.role,'developer')
assert.equal((await post('owner',{action:'list'})).body.people.find(p=>p.id===dev).name,'Ayo Bello')
assert.equal((await post('owner',revoke)).status,200)
await blocked(asUser(other,"select set_staff_name('Not','Active')"))
await denied(post('staff',{action:'health'}))
await db.query('update auth.users set encrypted_password=null where id=$1',[other])
assert.equal((await post('owner',restore)).body.status,'invited')
assert.equal(await role(other),null)
await noOperations()
await denied(post('owner',removeUser))
assert.equal((await post('owner',revoke)).status,200)
assert.equal(await role(other),null)
assert.equal(await sendStaffNotices(service,env,async(url,options)=>{
  if(String(url).includes('example.test'))return fakeRequest(url,options)
  return new Response('',{status:503})
}),false)
assert.equal((await post('owner',{action:'list'})).body.unsent,1)
await db.query("update hbee_private.staff_notices set retry_at=now()")
backend.flushNotices=()=>sendStaffNotices(service,env,fakeRequest)
await denied(post('staff',{action:'retryNotices'}))
assert.equal((await post('owner',{action:'retryNotices'})).status,200)
assert.equal(mail.length,2)
assert.match(mail[1].subject,/access revoked/)
assert.equal((await post('owner',{action:'list'})).body.unsent,0)
await db.exec("alter table storage.objects add column owner_id text")
await db.query('update storage.objects set owner_id=$1',[other])
assert.equal((await post('owner',removeUser)).status,409)
await db.query('update storage.objects set owner_id=null')
assert.equal((await post('owner',removeUser)).status,200)
assert.equal((await db.query('select * from auth.users where id=$1',[other])).rows.length,0)
const afterDelete=(await post('owner',{action:'list'})).body
assert.equal(afterDelete.people.some(person=>person.id===other),false)
assert.equal(afterDelete.events[0].action,'delete')
assert.equal(await role(admin),'owner')
await denied(post('owner',removeUser))
// Changing a shared role must notify every affected active user, once each.
const second=randomUUID()
await db.query("insert into auth.users(id,email) values($1,'second@example.test')",[second])
await db.query("insert into product_admins(user_id,staff_role) values($1,$2)",[second,code])
assert.equal((await post('owner',{action:'change',id:dev,role:code})).status,200)
assert.equal(mail.length,2)
assert.equal((await post('owner',{...custom,role:code,permissions:['diagnostics']})).status,200)
assert.deepEqual(mail.slice(2).map(m=>m.to[0]).sort(),['legacy@example.test','second@example.test'])
assert.ok(mail.slice(2).every(m=>m.text.includes('Discount codes')))
assert.equal(new Set(mail.map(m=>m.key)).size,4)
assert.equal((await post('owner',{...custom,role:code,permissions:['diagnostics','orders']})).status,200)
assert.equal(mail.length,4)
console.log('PASS: staff notices, failure isolation, retries, revoked-only deletion, storage safeguards, retained history')
console.log('PASS: reusable roles, restricted restore, pending setup, own name, separate inventory, orders, discounts and health')
console.log('PASS: Owner, Sales Manager, Developer, invite activation, direct API, RLS, storage, self-promotion, last owner, audit, same-session revocation')
await db.close()
