import {startCarousel,visibleSlides} from '../carousel.js'
import {respond} from '../finder.js'
import assert from 'node:assert/strict'
import {openDatabase,admin} from './localDatabase.mjs'
import {seedLocal} from './seedLocal.mjs'
import {saveTestOrder} from '../server/localCheckout.mjs'
const store=await openDatabase()
await seedLocal(store,false)
const sql=(query,args)=>store.asUser(admin,query,args)
const read=async()=>(await sql('select * from products where published'))[0]
const before=await read()
const [area]=await sql('select * from delivery_areas')
await saveTestOrder(store.db,{token:crypto.randomUUID(),cart:[{id:before.id,qty:1,price:before.price}],area_id:area.id,quoted_fee:area.fee,buyer:{name:'Buyer',email:'review@example.test',phone:'000000000',address:'Fictional address'}})
const save=row=>sql("update products set description='Edited',stock=$2 where id=$1 and stock=$2 and revision=$3 returning id",[row.id,row.stock,row.revision])
assert.deepEqual(await save(before),[])
const current=await read()
assert.equal(current.stock,before.stock-1)
assert.equal((await save(current)).length,1)
assert.deepEqual(await save(current),[])
console.log('PASS: stale saves blocked after checkout and simultaneous edits')
await sql("update products set finder_tags=$1,collection='18k',purity='18k' where id=$2",[['simple','everyday','gift','wedding','unisex'],before.id])
const piece={...await read(),price:12500}
for(const query of ['gift','everyday','occasion','simple necklace for a wedding under ₦30,000','18k necklace for men']){
  assert.equal(respond(query,{},[piece]).items.length,1,query)
}
for(const query of ['21k necklace','under ₦12,500','bold','party']){
  assert.equal(respond(query,{},[piece]).items.length,0,query)
}
for(const text of ['under 18k','18k necklace under 18k','necklace for 18k','18k']){
  assert.equal(respond(text,{},[{...piece,price:18500}]).items.length,0,text)
}
await assert.rejects(sql("update products set purity='22k' where id=$1",[piece.id]))
console.log('PASS: persisted finder tags, purity, purpose and strict budgets')
await store.db.close()

const photos=visibleSlides(['cover','coin','wave','links','hoops','second.jpg'])
assert.deepEqual(photos,['cover','second.jpg'])
assert.deepEqual(visibleSlides(['coin']),['cover'])
const originalGallery=['cover','coin','wave','links','hoops']
assert.deepEqual(visibleSlides(originalGallery,true),originalGallery)
assert.deepEqual(visibleSlides(originalGallery,false),['cover'])
assert.deepEqual(visibleSlides(['cover'],true),['cover'])
assert.deepEqual(visibleSlides(['cover','second.jpg'],true),['cover','second.jpg'])
let active=0, tick
const page={hidden:false}
const clock={
  setInterval(fn,ms){assert.equal(ms,5500); tick=fn; return 7},
  clearInterval(id){assert.equal(id,7);tick=null}
}
const advance=()=>active=(active+1)%photos.length
startCarousel(1,false,advance,clock,page)
startCarousel(2,true,advance,clock,page)
assert.equal(tick,undefined)
const stop=startCarousel(photos.length,false,advance,clock,page)
tick()
assert.equal(active,1)
page.hidden=true
tick()
assert.equal(active,1)
page.hidden=false
tick()
assert.equal(active,0)
stop()
assert.equal(tick,null)
console.log('PASS: cover fallback, timed rotation, hidden page, pause and cleanup')
