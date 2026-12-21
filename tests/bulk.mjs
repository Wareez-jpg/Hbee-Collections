import assert from 'node:assert/strict'
import {draft,groupDrafts,suggest,productRow,validate} from '../bulk.js'
const make=text=>draft({file:true,path:crypto.randomUUID()+'.jpg',text})
const a=make('21karat Stud Earring (1.2gram)')
assert.deepEqual([a.name,a.category,a.purity,a.weight_g,a.weight_basis],['Stud Earrings','Earrings','21k','1.2',''])
assert.match(a.product_code,/^HB-[A-F0-9]{12}$/)
assert.equal(productRow(a,true).published,false)
assert.match(validate({...a,stock:'1'},true),/pair/)
assert.equal(suggest('Earrings 2g per pair').weight_basis,'pair')
assert.equal(suggest('Earrings 2g each').weight_basis,'each')
assert.equal(suggest('Earrings 1.2g ₦50000 each').weight_basis,'')
assert.equal(suggest('Earrings 1g per pair or per earring').weight_basis,'')
assert.equal(suggest('Ring 1.3 grams').weight_g,'1.3')
assert.equal(suggest('Pendant 1,3g').weight_g,'1.3')
assert.equal(suggest('Ring 1.3').weight_g,'')
assert.equal(suggest('Necklace 16-18 inches').length_value,'')
assert.equal(suggest('Pendant 1g 2g').weight_g,'')
assert.equal(suggest('18K 21K Pendant').purity,'')
const b=make('Necklace 42 cm price ₦21k stock 10')
assert.deepEqual([b.price,b.stock,b.purity,b.length_value,b.length_unit],['','','','42','cm'])
const c=make('')
assert.equal(productRow(c,false).category,'Uncategorised')
assert.equal(productRow(c,false).price,null)
assert.notEqual(c.product_code,a.product_code)
const grouped=groupDrafts([{...a,selected:true},b,c],c.product_code,a.product_code)
assert.equal(grouped.length,2)
assert.equal(grouped[0].selected,false)
const ready={...grouped[0],weight_basis:'pair',price:'123.50',stock:'2',selected:true}
assert.deepEqual(productRow(ready,true).angle_paths,[c.photos[0].path])
assert.equal(productRow(ready,false).published,false)
assert.deepEqual([ready,b].map(d=>productRow(d,true).published),[true,false])
assert.throws(()=>productRow({...ready,stock:'0'},true))
assert.throws(()=>productRow({...ready,price:'-5'},true))
assert.throws(()=>productRow({...b,selected:true,stock:'1',length_unit:''},true))
console.log('Batch suggestions, review, grouping and selective publication passed')

const {admin,other,asUser,db}=await import('./fixture.mjs')
const {insertBatch}=await import('./insertBatch.mjs')
const query=uid=>(sql,params)=>asUser(uid,sql,params)
const upload="insert into storage.objects (bucket_id,name) values ('product-photos',$1)"
const read="select name from storage.objects where bucket_id='product-photos' and name=$1"
for(const d of [ready,b])for(const photo of d.photos)await asUser(admin,upload,[photo.path])
const batch=[ready,b].map(d=>productRow(d,true))
for(const uid of [null,other])await assert.rejects(insertBatch(query(uid),batch),{code:'42501'})
await assert.rejects(insertBatch(query(admin),[batch[0],{...batch[1],length_unit:'bad'}]),{code:'23514'})
assert.equal((await asUser(admin,'select id from products where product_code=$1',[a.product_code])).length,0)
assert.equal((await insertBatch(query(admin),batch)).length,2)
for(const uid of [null,other]){
  assert.equal((await asUser(uid,read,[c.photos[0].path])).length,1)
  assert.equal((await asUser(uid,read,[b.photos[0].path])).length,0)
}
assert.equal((await asUser(admin,'delete from storage.objects where name=$1 returning name',[c.photos[0].path])).length,0)
await asUser(admin,'update products set published=false where product_code=$1',[a.product_code])
assert.equal((await asUser(null,read,[c.photos[0].path])).length,0)
await db.close()
console.log('Atomic batch, admin-only writes and grouped photo visibility passed')

{
  const {saveGallery,productPaths}=await import('../gallery.js')
  const original={photo_path:'cover.jpg',angle_paths:['side.jpg','back.jpg']}
  const stored=new Set(productPaths(original))
  const bucket={
    async upload(path,blob){
      if(!blob)return {error:new Error('unreadable')}
      stored.add(path)
      return {}
    },
    async remove(paths){paths.forEach(path=>stored.delete(path));return {data:paths}}
  }
  const photo={blob:new Blob(['image'])}
  await assert.rejects(saveGallery(original,[photo,{}],bucket,()=>assert.fail()),/unreadable/)
  await assert.rejects(saveGallery(original,[photo,photo],bucket,()=>{throw Error('stale')}),/stale/)
  assert.deepEqual([...stored],productPaths(original))
  await assert.rejects(saveGallery(original,Array(21).fill(photo),bucket,()=>assert.fail()),/Too many/)
  const gallery=[{path:'side.jpg'},photo,{path:'cover.jpg'},photo]
  let updated
  assert.ok(await saveGallery(original,gallery,bucket,row=>{
    assert.ok(stored.has('back.jpg'))
    updated=row
  }))
  assert.equal(updated.photo_path,'side.jpg')
  assert.equal(updated.angle_paths[1],'cover.jpg')
  assert.equal(stored.size,4)
  assert.deepEqual(stored,new Set(productPaths(updated)))
  console.log('PASS: gallery cover changes, multiple additions, limit, failed upload and stale save cleanup')
}
