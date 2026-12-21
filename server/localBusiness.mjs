import {localBrand} from './branding.mjs'
import {sendMail} from './ownerEmail.mjs'
import {isPlaceholder} from '../storefront.js'

// Installed only on the loopback test database. Stock changes roll back with the order.
export const localBusinessSql=`
create table local_followups (
  customer_key text primary key
);
create table local_stock_alerts (
  product_id uuid primary key references products(id) on delete cascade,
  event_id uuid not null default gen_random_uuid(),
  name text not null, units integer not null,
  attempts integer not null default 0, accepted boolean not null default false,
  retry_at timestamptz not null default now()
);
revoke all on local_stock_alerts,local_followups from public,anon,authenticated;
create function public.watch_stock() returns trigger language plpgsql security definer
set search_path='' as $$
begin
  if new.published and not new.archived and not new.demo and new.stock between 1 and 2 then
    insert into public.local_stock_alerts(product_id,name,units) values(new.id,new.name,new.stock)
    on conflict(product_id) do nothing;
  else
    delete from public.local_stock_alerts where product_id=new.id;
  end if;
  return new;
end $$;
create trigger low_stock after insert or update on products for each row execute function watch_stock();
insert into local_stock_alerts(product_id,name,units)
select id,name,stock from products where published and not archived and not demo and stock between 1 and 2;
`

export async function followups(db,asUser,uid,{order_key,flag}){
  if(!uid || !(await asUser(uid,'select user_id from product_admins where user_id=$1',[uid])).length)throw Error('Denied')
  if(order_key){
    const [row]=await asUser(uid,'select lower(trim(email)) as email,payment from orders where id=$1',[order_key])
    if(!row || typeof flag!=='boolean')throw Error('Invalid follow-up')
    const key=(row.payment==='test'?'test:':'sales:')+row.email
    await db.query(flag?'insert into local_followups values ($1) on conflict do nothing':
      'delete from local_followups where customer_key=$1',[key])
  }
  return (await db.query('select customer_key from local_followups')).rows.map(r=>r.customer_key)
}

export async function processStock(db,settings,request){
  const {rows:[event]}=await db.query(`update local_stock_alerts set attempts=attempts+1,
    retry_at=now()+interval '1 minute' where event_id=(
      select event_id from local_stock_alerts where not accepted and retry_at<=now() and attempts<4
      order by retry_at limit 1 for update skip locked) returning *`)
  if(!event)return
  if(isPlaceholder(event.name)){
    await db.query('delete from local_stock_alerts where event_id=$1',[event.event_id])
    return 'skipped'
  }
  const brand=await localBrand(db)
  const message={subject:'[TEST] '+brand.name+' — Low stock',
    text:'Local test alert. At the last low-stock threshold, '+event.name+' had '+event.units+
      ' left. Check current stock in Products before restocking. http://127.0.0.1:5232/#admin'}
  const result=await sendMail({...settings,brand},message,'hbee/test-stock/'+event.event_id,request)
  await db.query(`update local_stock_alerts set accepted=$2, attempts=case when $3 then attempts else 4 end
    where event_id=$1`,[event.event_id,!!result.id,!!result.retry])
  return result.id?'accepted':result.retry&&event.attempts<4?'pending':'failed'
}
