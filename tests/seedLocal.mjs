import {readFileSync} from 'node:fs'
import {randomUUID} from 'node:crypto'

export async function seedLocal({db,once},sample){
  const sql=readFileSync(new URL('./place-order.sql',import.meta.url),'utf8')
  await db.exec(sql.replace('create function place_test_order','create or replace function place_test_order'))
  await once('test catalogue',async tx=>{
    const photo=randomUUID()+'.jpg'
    const bytes=readFileSync(new URL('../public/hero.png',import.meta.url))
    await tx.query("insert into storage.objects(bucket_id,name,photo) values ('product-photos',$1,$2)",[photo,bytes])
    const [item]=(await tx.query("insert into products(name,category,price,stock,photo_path,published) values ('Test necklace','Necklaces',12500,4,$1,true) returning id,price",[photo])).rows
    const [area]=(await tx.query("insert into delivery_areas(name,fee) values ('Test area',1500) returning id,fee")).rows
    if(sample){
      const buyer={name:'Sample Buyer',email:'buyer@example.test',phone:'0000000000',address:'1 Test Street'}
      await tx.query('select place_test_order($1,$2,$3,$4,$5)',
        [randomUUID(),JSON.stringify([{...item,qty:2}]),JSON.stringify(buyer),area.id,area.fee])
    }
  })
  if(sample)await once('practice finder tags',tx=>tx.query(
    "update products set finder_tags=$1 where name='Test necklace' and finder_tags='{}'",
    [['simple','gift','everyday','wedding','unisex']]))
}
