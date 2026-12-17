import {db,admin,other,asUser} from './fixture.mjs'
import assert from 'node:assert/strict'
assert.equal((await db.query("select public from storage.buckets where id='product-photos'")).rows[0].public,false)
const file='00000000-0000-4000-8000-000000000003.jpg'
const upload="insert into storage.objects values ('product-photos',$1)"
await asUser(admin,upload,[file])
const [draft]=await asUser(admin,"insert into public.products(name,category,photo_path,stock) values ('Test pendant','Necklaces',$1,2) returning *",[file])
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
await db.query('delete from public.product_admins where user_id=$1',[admin])
assert.equal((await asUser(admin,read,[draft.id])).length,0)
await assert.rejects(asUser(admin,upload,['00000000-0000-4000-8000-000000000005.jpg']),{code:'42501'})
console.log('PASS: draft privacy, admin photo and publish, public reads, denied edits/uploads and self-approval, unpublish')
await db.close()
