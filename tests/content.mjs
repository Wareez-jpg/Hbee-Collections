import assert from 'node:assert/strict'
import {admin,other,asUser,db} from './fixture.mjs'
import {adminAccess} from '../staffEnvironment.js'

const developer='00000000-0000-4000-8000-000000000003'
const read=async user=>(await asUser(user,'select store_pages() as pages'))[0].pages
const write=async(user,page,operation,doc=page.draft)=>(await asUser(user,
  'select edit_content($1,$2,$3,$4) as page',[page.slug,page.revision,operation,JSON.stringify(doc)]))[0].page
const list=user=>asUser(user,'select * from content_pages order by slug')
try{
  await db.query("insert into product_admins(user_id,staff_role) values($1,'sales')",[other])
  assert.equal(adminAccess('owner','admin/content',true),true)
  for(const role of ['sales','developer','custom:'+other])
    assert.equal(adminAccess(role,'admin/content',true,['orders','diagnostics','products','discounts']),false)
  assert.deepEqual(await read(null),{})
  const pages=await list(admin)
  assert.deepEqual(pages.map(p=>p.slug),['about','care','contact','faq','size'])
  const first=pages[0]
  await assert.rejects(list(null),{code:'42501'})
  for(const user of [other,developer]){
    assert.deepEqual(await list(user),[])
    await assert.rejects(asUser(user,'update content_pages set published=draft'),{code:'42501'})
  }
  for(const user of [null,other,developer]){
    for(const action of ['draft','publish','hide'])await assert.rejects(write(user,first,action),{code:'42501'})
  }
  for(const bad of [{title:' '},{intro:'a'.repeat(1001)},{sections:[{heading:'Missing'}]},{sections:[] ,intro:''},{html:'invalid'}])
    await assert.rejects(write(admin,first,'publish',{...first.draft,...bad}),{code:'22023'})
  for(const page of pages){
    const live=await write(admin,page,'publish')
    assert.deepEqual((await read(null))[page.slug],page.draft)
    await assert.rejects(write(admin,page,'hide'),{code:'40001'})
    const saved=await write(admin,live,'draft',{...live.draft,title:'Private draft'})
    assert.deepEqual((await read(other))[page.slug],page.draft)
    const hidden=await write(admin,saved,'hide')
    assert.equal(hidden.draft.title,'Private draft')
    assert.deepEqual(await read(null),{})
  }
  await db.query("delete from auth.sessions where user_id=$1",[admin])
  assert.deepEqual(await list(admin),[])
  await assert.rejects(write(admin,first,'publish'),{code:'42501'})
  console.log('PASS: five content pages, private drafts, publication, stale writes, access and session checks')
}finally{await db.close()}
