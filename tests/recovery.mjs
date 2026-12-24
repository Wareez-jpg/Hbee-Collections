// Synthetic data only. No hosted connection, local customer files or real email.
import assert from 'node:assert/strict'
import {PGlite} from '@electric-sql/pglite'
import {openDatabase,admin,other} from './localDatabase.mjs'
import {seedLocal} from './seedLocal.mjs'

const source=await openDatabase()
let restored
try{
  await seedLocal(source,true)
  const [order]=await source.asUser(admin,'select reference, owner_tracking_link(id) link from orders')
  const snapshot=await source.db.dumpDataDir()
  await source.asUser(admin,"update products set stock=0 where name='Test necklace'")
  assert.equal((await source.asUser(admin,"select stock from products where name='Test necklace'"))[0].stock,0)
  await source.db.close()

  restored=new PGlite({loadDataDir:snapshot})
  const asRole=(uid,sql,params=[])=>restored.transaction(async tx=>{
    await tx.query("select set_config('request.jwt.claim.sub',$1,true)",[uid||''])
    await tx.exec(uid?'set local role authenticated':'set local role anon')
    return (await tx.query(sql,params)).rows
  })
  assert.equal((await asRole(null,"select stock from products where name='Test necklace'"))[0].stock,2)
  assert.deepEqual(await asRole(admin,'select reference from orders'),[{reference:order.reference}])
  assert.equal((await asRole(null,'select track_order($1) as data',[order.link]))[0].data.reference,order.reference)
  assert.deepEqual(await asRole(other,'select reference from orders'),[])
  await assert.rejects(asRole(null,'select reference from orders'),{code:'42501'})
  assert.equal((await asRole(admin,"select my_staff_role() as role"))[0].role,'owner')
  console.log('PASS: isolated snapshot restored pre-change stock, tracking, owner access and order privacy')
}finally{
  if(!source.db.closed)await source.db.close()
  if(restored)await restored.close()
}
