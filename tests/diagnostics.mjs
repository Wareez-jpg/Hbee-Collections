import {staffSetup} from '../server/prepareStaff.mjs'
import {PGlite} from '@electric-sql/pglite'
import assert from 'node:assert/strict'
import {diagnostics} from '../diagnostics.js'
import {adminAccess,diagnosticRequest} from '../staffEnvironment.js'
import {staffRequest} from '../api/staff.js'
for(const role of ['owner','sales','developer',null,'revoked']){
  assert.equal(adminAccess(role,'admin',true),['owner','sales','developer'].includes(role))
  assert.equal(adminAccess(role,'admin/orders',true),['owner','sales'].includes(role))
  assert.equal(adminAccess(role,'admin/settings',true),role==='owner')
  assert.equal(adminAccess(role,'admin/staff',true),role==='owner')
  assert.equal(adminAccess(role,'admin/unknown',true),false)
}
const customRole='custom:00000000-0000-4000-8000-000000000004'
assert.equal(adminAccess(customRole,'admin',true,[]),true)
assert.equal(adminAccess(customRole,'admin/staff',true,['discounts','orders','products','diagnostics']),false)
assert.equal(adminAccess(customRole,'admin/orders',true,['products']),false)
assert.equal(adminAccess(customRole,'admin/orders',true,['orders']),true)
assert.equal(adminAccess(customRole,'admin/discounts',true,['discounts']),true)
assert.equal(adminAccess(customRole,'admin/settings',true,['discounts']),false)
for(const path of ['/rest/v1/products','/rest/v1/rpc/checkout','/auth/v1/user','/storage/v1/object/product-photos/x']){
  for(const method of ['POST','DELETE','PUT','PATCH'])assert.equal(diagnosticRequest(method,path),false)
}
assert.equal(diagnosticRequest('POST','/rest/v1/rpc/my_staff_role'),true)
const db=new PGlite()
await db.exec("create schema auth; create table auth.users(id int,email text,email_confirmed_at timestamptz); create table product_admins(user_id int); insert into product_admins values(1),(2); insert into auth.users values(1,'o@test.com',now()),(2,'d@test.com',now())")
const sql=staffSetup("begin; alter table product_admins add column staff_role text, add column status text; commit;",'o@test.com','wrong@test.com')
await assert.rejects(db.exec(sql),/Both confirmed accounts/)
await db.exec('rollback; insert into product_admins values(3)')
await assert.rejects(db.exec(sql),/exactly two existing admins/)
await db.exec('rollback')
await db.close()
const origin='https://shop.example.test'
for(const role of ['sales','owner',null,'developer']){
  const res=await staffRequest({method:'POST',headers:{origin,authorization:'Bearer token','content-type':'application/json'},body:{action:'health'}},origin,
    {verify:async()=>1,role:async()=>role,emailConfigured:true})
  assert.equal(res.status,role==='developer'?200:403)
  if(role==='developer')assert.deepEqual(res.body,{emailConfigured:true})
}
const client={
  rpc:()=>({data:'developer'}),
  auth:{getUser:()=>({data:{user:{id:'fake'}}})},
  from(table){
    assert.ok(['products','business_settings'].includes(table))
    return {select(){return this},eq(){return this},single:()=>({data:{id:1}}),
      limit:()=>({data:[{photo_path:'a'.repeat(36)+'.jpg'}]})}
  },
  storage:{from:()=>({download:()=>({data:{type:'image/jpeg',size:32}})})}
}
const ok=await diagnostics(client,true,()=>true)
assert.equal(ok.filter(row=>row.status==='Passed').length,7)
assert.equal((await diagnostics({...client,rpc:()=>({data:'sales'})},true)).length,1)
const failed=await diagnostics({...client,from(){throw Error('private error')}},true)
assert.equal(failed.some(row=>row.status==='Review'),true)
assert.equal(JSON.stringify(failed).includes('private error'),false)
console.log('PASS: health checks, restricted configuration, read-only requests, private error handling')
