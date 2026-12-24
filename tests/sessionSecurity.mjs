import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {admin,other,db,asUser} from './fixture.mjs'
import {staffStatus,diagnosticRequest} from '../staffEnvironment.js'
import {staffRequest} from '../api/staff.js'
const sid=randomUUID()
await db.query('insert into auth.sessions(id,user_id) values ($1,$2)',[sid,admin])
const verified=(sql,session=sid,user=admin)=>db.transaction(async tx=>{
  await tx.query("select set_config('request.jwt.claim.sub',$1,true),set_config('request.test_sid',$2,true),set_config('request.test_aal','aal2',true)",[user,session])
  await tx.exec('set local role authenticated')
  return (await tx.query(sql)).rows
})
const read='select my_staff_access() profile,my_staff_role() role,staff_can(\'products\') products'
const role=async uid=>(await asUser(uid,read))[0].role
const origin='https://shop.example.test'
let commands=0
const post=()=>staffRequest({method:'POST',headers:{origin,'content-type':'application/json',authorization:'Bearer test'},body:{action:'list'}},origin,{
  verify:()=>admin,role,command:()=>{commands++}
})
assert.equal((await post()).status,200)
await db.query("insert into auth.mfa_factors values ($1,'unverified')",[admin])
assert.equal(await role(admin),'owner')
await db.query("update auth.mfa_factors set status='verified' where user_id=$1",[admin])
const [locked]=await asUser(admin,read)
assert.deepEqual(locked,{role:null,products:false,profile:{challenge:true}})
assert.equal(staffStatus(locked.profile),'challenge')
assert.equal((await post()).status,403)
assert.equal(commands,1)
assert.deepEqual(await asUser(admin,'select * from my_staff_sessions()'),[])
assert.deepEqual(await asUser(admin,"update business_settings set name='Blocked' returning id"),[])
await assert.rejects(asUser(admin,"select set_staff_name('Forbidden','Change')"),{code:'42501'})
await assert.rejects(asUser(admin,'select followups()'),{code:'42501'})
await assert.rejects(asUser(admin,"insert into products(name,category,stock) values('Hidden','Rings',3)"),{code:'42501'})
await assert.rejects(asUser(admin,"insert into storage.objects(bucket_id,name) values ('product-photos',$1)",[randomUUID()+'.jpg']),{code:'42501'})
const [open]=await verified(read)
assert.equal(open.role,'owner')
assert.equal(open.products,true)
assert.equal(staffStatus(open.profile),'approved')
const sessions=await verified('select * from my_staff_sessions()')
assert.equal(sessions.length,2)
assert.equal(sessions[0].here,true)
assert.deepEqual(Object.keys(sessions[0]).sort(),['here','started'])
for(const invalid of [other,randomUUID()]){
  assert.equal(staffStatus((await verified(read,invalid))[0].profile),'expired')
}
// Simulate Auth removing one of two verified factors. The other must still require MFA.
await db.query("insert into auth.mfa_factors values ($1,'verified')",[admin])
await db.query('delete from auth.mfa_factors where ctid=(select ctid from auth.mfa_factors where user_id=$1 limit 1)',[admin])
assert.equal(staffStatus((await asUser(admin,read))[0].profile),'challenge')
assert.equal((await verified(read,admin))[0].role,'owner')
// Simulate sign-out of the other browser while it still has an AAL2 token.
await db.query('delete from auth.sessions where id=$1',[sid])
const [stale]=await verified(read)
assert.equal(stale.role,null)
assert.equal(stale.products,false)
assert.equal(staffStatus(stale.profile),'expired')
assert.deepEqual(await verified('select * from my_staff_sessions()'),[])
assert.deepEqual(await verified("update business_settings set name='Stale' returning id"),[])
await assert.rejects(verified("select set_staff_name('Stale','Session')"),{code:'42501'})
assert.deepEqual((await verified('select * from my_staff_sessions()',admin)).map(s=>s.here),[true])
assert.equal((await verified(read,admin))[0].role,'owner')
await db.query("update auth.sessions set not_after=now()-interval '1 minute' where id=$1",[admin])
assert.equal(staffStatus((await asUser(admin,read))[0].profile),'expired')
assert.equal((await verified(read,admin))[0].role,null)
const developer='00000000-0000-4000-8000-000000000003'
const secondBrowser=randomUUID()
await db.query('insert into auth.sessions(id,user_id) values ($1,$2)',[secondBrowser,developer])
await db.query("insert into auth.mfa_factors values ($1,'verified')",[developer])
assert.equal(staffStatus((await asUser(developer,read))[0].profile),'challenge')
for(const browser of [developer,secondBrowser]){
  const [access]=await verified(read,browser,developer)
  assert.equal(access.role,'developer')
  assert.equal(access.products,false)
  assert.deepEqual((await verified('select * from my_staff_sessions()',browser,developer)).map(s=>s.here),[true,false])
}
await db.query('delete from auth.sessions where id=$1',[secondBrowser])
assert.equal(staffStatus((await verified(read,secondBrowser,developer))[0].profile),'expired')
assert.equal((await verified(read,developer,developer))[0].role,'developer')
await db.query('delete from auth.sessions where user_id=$1',[developer])
assert.equal((await verified(read,developer,developer))[0].role,null)
assert.equal(diagnosticRequest('POST','/auth/v1/factors/'+sid+'/verify'),true)
assert.equal(diagnosticRequest('POST','/auth/v1/factors'),false)
assert.equal(diagnosticRequest('DELETE','/auth/v1/factors/'+sid),false)
await db.close()
console.log('PASS: two-factor challenge, role and RLS enforcement, session expiry and isolation, restricted staff endpoint')
