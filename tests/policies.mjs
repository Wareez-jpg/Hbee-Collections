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
const {homeSections}=await import('../homeSections.js')
const displaySql='select shop_display() as display'
const getDisplay=async()=> (await asUser(null,displaySql))[0].display
const [piece]=await asUser(admin,"insert into products(name,category,photo_path,stock) values ('Silver pendant','Pendants',$1,3) returning *",[file])
assert.equal(piece.first_published_at,null)
const [live]=await asUser(admin,'update products set published=true where id=$1 returning *',[piece.id])
assert.ok(live.first_published_at)
const promos=[{text:'Today',enabled:true},{text:'Off',enabled:false},{text:'Later',enabled:true,start:'2999-01-01T12:00'},{text:'Past',enabled:true,end:'2000-01-01T12:00'}]
await asUser(admin,'update home_displays set featured=array[$1::uuid], banners=$2',[piece.id,JSON.stringify(promos)])
assert.deepEqual((await getDisplay()).banners,[promos[0]])
assert.deepEqual(await asUser(other,'select * from home_displays'),[])
assert.deepEqual(await asUser(other,'update home_displays set arrivals=0 returning *'),[])
const older={id:'old',created_at:'2000-01-01'},newer={id:'new',first_published_at:'2020-01-01'}
assert.deepEqual(homeSections([older,live,newer],await getDisplay()),{featured:[live],latest:[newer,older]})
assert.deepEqual(homeSections([older],{featured:[live.id],arrivals:0}),{featured:[],latest:[]})
const erase='select product_trash($1,$2,false)'
await assert.rejects(asUser(null,erase,[piece.id,live.revision]),{code:'42501'})
await assert.rejects(asUser(other,erase,[piece.id,live.revision]),{code:'P0002'})
await assert.rejects(asUser(admin,erase,[piece.id,piece.revision]),{code:'P0002'})
await asUser(admin,erase,[piece.id,live.revision])
const readPiece=async()=> (await asUser(admin,'select * from products where id=$1',[piece.id]))[0]
const trashed=await readPiece()
assert.ok(trashed.trashed_at&&trashed.archived&&!trashed.published)
assert.equal(trashed.photo_path,file)
assert.deepEqual(await asUser(null,'select * from products where id=$1',[piece.id]),[])
await assert.rejects(asUser(admin,'select expire_trash()'),{code:'42501'})
assert.deepEqual((await db.query('select expire_trash()')).rows,[])
const restore='select product_trash($1,$2,true)'
await asUser(admin,restore,[piece.id,trashed.revision])
const restored=await readPiece()
assert.ok(!restored.archived&&!restored.published&&!restored.trashed_at)
assert.equal(restored.photo_path,file)
await asUser(admin,erase,[piece.id,restored.revision])
async function ageTrash(id,hours){
  await db.transaction(async tx=>{
    await tx.exec('alter table products disable trigger guard_trash')
    await tx.query("update products set trashed_at=now()-$1*interval '1 hour' where id=$2",[hours,id])
    await tx.exec('alter table products enable trigger guard_trash')
  })
}
await ageTrash(piece.id,719)
assert.deepEqual((await db.query('select expire_trash()')).rows,[])
await ageTrash(piece.id,720)
await assert.rejects(asUser(admin,restore,[piece.id,(await readPiece()).revision]),{code:'P0002'})
assert.deepEqual((await db.query('select expire_trash() as path')).rows,[{path:file}])
assert.deepEqual((await getDisplay()).featured,[])
assert.deepEqual(await asUser(admin,'select * from products where id=$1',[piece.id]),[])
console.log('PASS: homepage ordering, scheduled promotions, private edits, Trash recovery, expiry and stale revisions')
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
assert.equal((await asUser(admin,remove,[draft.id])).length,0)
await asUser(admin,erase,[draft.id,(await asUser(admin,read,[draft.id]))[0].revision])
await ageTrash(draft.id,721)
await db.query('select expire_trash()')
assert.equal((await asUser(admin,'delete from storage.objects where name=$1 returning name',[file])).length,1)
console.log('PASS: zero stock, restock, archive, restore, protected Trash deletion and photo cleanup')
await assert.rejects(db.query('delete from public.product_admins where user_id=$1',[admin]),/Owner must be retained/)
await db.query("insert into product_admins(user_id,staff_role) values($1,'sales')",[other])
await db.query("update product_admins set status='revoked' where user_id=$1",[other])
assert.equal((await asUser(other,read,[draft.id])).length,0)
await assert.rejects(asUser(other,upload,['00000000-0000-4000-8000-000000000005.jpg']),{code:'42501'})
console.log('PASS: draft privacy, admin photo and publish, public reads, denied edits/uploads and self-approval, unpublish')
await db.close()
