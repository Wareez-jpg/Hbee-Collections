import {db,admin,other,asUser} from './fixture.mjs'
import assert from 'node:assert/strict'
assert.equal((await db.query("select public from storage.buckets where id='product-photos'")).rows[0].public,false)
const file='00000000-0000-4000-8000-000000000003.jpg'
const addSlide="insert into storage.objects values ('hero-photos',$1)"
const showSlide="select name from storage.objects where bucket_id='hero-photos' and name=$1"
const dropSlide="delete from storage.objects where bucket_id='hero-photos' and name=$1 returning name"
const publishSlides="update homepage set slides=$1 returning slides"
await asUser(admin,addSlide,[file])
for(const who of [null,other]){
  assert.equal((await asUser(who,showSlide,[file])).length,0)
  await assert.rejects(asUser(who,addSlide,['00000000-0000-4000-8000-000000000009.jpg']),{code:'42501'})
  try{assert.equal((await asUser(who,publishSlides,[[file]])).length,0)}
  catch(e){assert.equal(e.code,'42501')}
}
await assert.rejects(asUser(admin,publishSlides,[[]]),{code:'23514'})
await asUser(admin,publishSlides,[[file,'cover']])
assert.deepEqual((await asUser(null,'select slides from homepage'))[0].slides,[file,'cover'])
assert.equal((await asUser(null,showSlide,[file])).length,1)
assert.equal((await asUser(admin,dropSlide,[file])).length,0)
await asUser(admin,publishSlides,[['cover']])
assert.equal((await asUser(null,showSlide,[file])).length,0)
assert.equal((await asUser(other,dropSlide,[file])).length,0)
assert.equal((await asUser(admin,dropSlide,[file])).length,1)
console.log('PASS: slideshow permissions, publication, ordering and unused photo cleanup')
const upload="insert into storage.objects values ('product-photos',$1)"
await asUser(admin,upload,[file])
const [settings]=await asUser(null,'select * from business_settings')
const editSettings="update business_settings set threshold=5, revision=gen_random_uuid() where revision=$1 returning *"
await assert.rejects(asUser(null,editSettings,[settings.revision]),{code:'42501'})
assert.deepEqual(await asUser(other,editSettings,[settings.revision]),[])
assert.equal((await asUser(admin,editSettings,[settings.revision]))[0].threshold,5)
assert.deepEqual(await asUser(admin,editSettings,[settings.revision]),[])
await assert.rejects(asUser(admin,"update business_settings set handle='../wrong'"),{code:'23514'})
console.log('PASS: public settings read, admin-only saves, validation and stale edit protection')
const [draft]=await asUser(admin,"insert into public.products(name,category,photo_path,stock) values ('Test pendant','Necklaces',$1,2) returning *",[file])
const {collections}=await import('../collections.js')
for(const group of collections){
  for(const category of group.categories){
    await asUser(admin,'update products set collection=$1,category=$2 where id=$3',[group.id,category,draft.id])
  }
}
await assert.rejects(asUser(admin,"update products set collection='24k',category='Rings' where id=$1",[draft.id]),{code:'23514'})
await assert.rejects(asUser(admin,"update products set collection='silver',category='Rings',purity='18k' where id=$1",[draft.id]),{code:'23514'})
await asUser(admin,"update products set collection='',category='Necklaces' where id=$1",[draft.id])
console.log('PASS: collection categories and invalid combinations')
const read='select * from public.products where id=$1'
const image="select * from storage.objects where bucket_id='product-photos' and name=$1"
for(const user of [null,other]){
  assert.equal((await asUser(user,read,[draft.id])).length,0)
  assert.equal((await asUser(user,image,[file])).length,0)
}
await asUser(admin,'update public.products set published=true where id=$1',[draft.id])
for(const user of [null,other]){
  assert.equal((await asUser(user,read,[draft.id]))[0].photo_path,file)
  assert.equal((await asUser(user,image,[file])).length,1)
  for(const [sql,params] of [
    ['insert into public.product_admins(user_id) values ($1)',[other]],
    [upload,['00000000-0000-4000-8000-000000000004.jpg']],
    ["insert into public.products(name,category) values ('Fake','Rings')",[]],
    ["update public.products set name='Changed' where id=$1 returning id",[draft.id]],
    ['delete from public.products where id=$1 returning id',[draft.id]],
    ['delete from storage.objects where name=$1 returning name',[file]]
  ]){
    try{assert.equal((await asUser(user,sql,params)).length,0)}
    catch(e){assert.equal(e.code,'42501',e.message)}
  }
}
assert.equal((await asUser(null,read,[draft.id]))[0].name,'Test pendant')
await asUser(admin,'update public.products set published=false where id=$1',[draft.id])
assert.equal((await asUser(null,image,[file])).length,0)
assert.equal((await asUser(null,read,[draft.id])).length,0)
// Test the inventory lifecycle without using a hosted project.
assert.equal((await asUser(admin,read,[draft.id]))[0].sold_out,false)
const remove='delete from products where id=$1 returning id'
assert.equal((await asUser(admin,remove,[draft.id])).length,0)
await asUser(admin,'update products set published=true where id=$1',[draft.id])
await asUser(admin,'update products set stock=0 where id=$1',[draft.id])
assert.equal((await asUser(admin,read,[draft.id]))[0].published,false)
assert.equal((await asUser(null,read,[draft.id])).length,0)
assert.equal((await asUser(admin,read,[draft.id]))[0].sold_out,true)
await asUser(admin,'update products set stock=2,published=true where id=$1',[draft.id])
assert.equal((await asUser(null,read,[draft.id])).length,1)
assert.equal((await asUser(admin,read,[draft.id]))[0].sold_out,false)
await asUser(admin,'update products set archived=true where id=$1',[draft.id])
assert.equal((await asUser(null,image,[file])).length,0)
assert.equal((await asUser(null,read,[draft.id])).length,0)
assert.equal((await asUser(other,remove,[draft.id])).length,0)
await asUser(admin,'update products set archived=false where id=$1',[draft.id])
assert.equal((await asUser(admin,read,[draft.id]))[0].published,false)
await asUser(admin,'update products set archived=true where id=$1',[draft.id])
assert.equal((await asUser(admin,remove,[draft.id])).length,1)
assert.equal((await asUser(admin,'delete from storage.objects where name=$1 returning name',[file])).length,1)
console.log('PASS: zero stock, restock, archive, restore, archive-only admin delete and photo cleanup')
await db.query('delete from public.product_admins where user_id=$1',[admin])
assert.equal((await asUser(admin,read,[draft.id])).length,0)
await assert.rejects(asUser(admin,upload,['00000000-0000-4000-8000-000000000005.jpg']),{code:'42501'})
console.log('PASS: draft privacy, admin photo and publish, public reads, denied edits/uploads and self-approval, unpublish')
await db.close()
