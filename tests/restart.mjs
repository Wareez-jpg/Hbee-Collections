import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {randomUUID} from 'node:crypto'
import assert from 'node:assert/strict'
import {openDatabase,admin} from './localDatabase.mjs'
import {seedLocal} from './seedLocal.mjs'

const dir=mkdtempSync(join(tmpdir(),'hbee-restart-'))
const photo=randomUUID()+'.jpg'
const image=Buffer.from([255,216,1,2,3])
let database
try{
  database=await openDatabase(dir)
  await seedLocal(database,true)
  const {asUser}=database
  await asUser(admin,"insert into storage.objects values ('product-photos',$1,$2)",[photo,image])
  await asUser(admin,"insert into products(name,category,photo_path,stock,price,published) values('Restart test','Rings',$1,3,200,true)",[photo])
  await asUser(admin,"update delivery_areas set fee=222")
  const [order]=await asUser(admin,'select id, reference, owner_tracking_link(id) as link from orders')
  await asUser(admin,"select advance_order($1,'Received','Processing',null)",[order.id])
  await database.db.close()
  database=await openDatabase(dir)
  await seedLocal(database,true)
  const read=database.asUser
  assert.equal((await read(admin,'select id from orders')).length,1)
  assert.equal((await read(null,"select stock from products where name='Test necklace'"))[0].stock,2)
  assert.equal((await read(null,'select stock from products where photo_path=$1',[photo]))[0].stock,3)
  assert.deepEqual(Buffer.from((await read(null,'select photo from storage.objects where name=$1',[photo]))[0].photo),image)
  assert.equal(Number((await read(admin,'select fee from delivery_areas'))[0].fee),222)
  const [{data}]=await read(null,'select track_order($1) as data',[order.link])
  assert.equal(data.reference,order.reference)
  assert.equal(data.fulfilment,'Processing')
  console.log('PASS: restart preserved photos, catalogue, delivery fee, order, tracking link and stock')
}finally{
  if(database && !database.db.closed)await database.db.close()
  rmSync(dir,{recursive:true,force:true})
}
