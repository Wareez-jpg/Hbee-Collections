begin;
-- One server-only capability, scoped to creating unpaid orders and reporting mail delivery.
create schema hbee_checkout;
revoke all on schema hbee_checkout from public, anon, authenticated;
create table hbee_checkout.settings (
  singleton boolean primary key default true check(singleton),
  digest bytea not null
);
alter table hbee_checkout.settings enable row level security;
alter table public.orders add column preview_only boolean not null default false;
alter table public.orders add column source_tag text;
create index preview_created on public.orders(created_at) where preview_only;

create function public.preview_checkout(payload jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
  secret text := current_setting('request.headers',true)::jsonb->>'x-hbee-checkout';
  token uuid := (payload->>'attempt')::uuid;
  buyer jsonb := payload->'buyer';
  cart jsonb := payload->'items';
  tag text := payload->>'source';
  fingerprint text;
  sale public.orders;
  piece public.products;
  line record;
  amount numeric := 0;
  alert public.owner_alerts;
begin
  if token is null or not exists(select from hbee_checkout.settings
    where digest=sha256(convert_to(secret,'UTF8'))) then raise insufficient_privilege; end if;
  -- Serialize short writes and enforce limits across all function instances.
  perform pg_advisory_xact_lock(39145672);
  if payload->>'action'='alert' then
    update public.owner_alerts a set state=case when payload->>'provider' is not null then 'accepted' else 'failed' end,
      accepted_at=case when payload->>'provider' is not null then now() end,
      provider_id=payload->>'provider',
      failure=case when payload->>'provider' is null then 'Check Resend logs' end
    from public.orders o where o.id=a.order_id and o.preview_only and o.attempt=token
      and a.state='sending' and a.attempts=(payload->>'lease')::int;
    return '{}'::jsonb;
  end if;
  if jsonb_typeof(cart) is distinct from 'array' or jsonb_array_length(cart) not between 1 and 50
    or (select count(distinct (i->>'id')::uuid) from jsonb_array_elements(cart) i)<>jsonb_array_length(cart)
    or tag is null or length(tag)<>64 then raise exception 'Invalid order'; end if;
  fingerprint:=encode(sha256(convert_to(jsonb_build_array(buyer,cart)::text,'UTF8')),'hex');
  select * into sale from public.orders where attempt=token;
  if found then
    if not sale.preview_only or sale.request_hash<>fingerprint then raise exception 'Changed request'; end if;
  else
    if (select count(*) from public.orders where preview_only and created_at>now()-interval '10 minutes'
        and source_tag=tag)>=5 or
       (select count(*) from public.orders where preview_only and created_at>now()-interval '1 hour')>=40
    then raise exception 'Too many attempts'; end if;
    for line in select * from jsonb_to_recordset(cart) as c(id uuid,qty int,price numeric) order by id loop
      select * into strict piece from public.products where id=line.id and published and not archived and not demo for share;
      if piece.price is null or piece.price is distinct from line.price or line.qty is null
        or line.qty not between 1 and least(99,piece.stock) then raise exception 'Check bag'; end if;
      amount:=amount+piece.price*line.qty;
    end loop;
    insert into public.orders(attempt,request_hash,customer,email,phone,address,area,delivery_fee,subtotal,preview_only,source_tag)
      values(token,fingerprint,buyer->>'name',buyer->>'email',buyer->>'phone',buyer->>'address',
        concat_ws(', ',buyer->>'city',buyer->>'region'),0,amount,true,tag) returning * into sale;
    insert into public.order_items(order_id,product_id,name,quantity,unit_price)
      select sale.id,p.id,p.name,c.qty,p.price from jsonb_to_recordset(cart) as c(id uuid,qty int)
        join public.products p on p.id=c.id;
    insert into public.order_events(order_id,status) values(sale.id,'Received');
  end if;
  if sale.fulfilment='Received' then
    update public.owner_alerts set state='sending',attempts=attempts+1,first_attempt=coalesce(first_attempt,now()),
      retry_at=now()+interval '1 minute' where order_id=sale.id and state in ('pending','sending','failed')
      and retry_at<=now() and attempts<4 and (first_attempt is null or first_attempt>now()-interval '23 hours')
      returning * into alert;
  end if;
  return jsonb_build_object('id',sale.id,'reference',sale.reference,'subtotal',sale.subtotal,'lease',alert.attempts,
    'items',(select jsonb_agg(jsonb_build_object('name',name,'quantity',quantity,'unit_price',unit_price) order by product_id)
      from public.order_items where order_id=sale.id));
end;
$$;
revoke all on function public.preview_checkout(jsonb) from public,anon,authenticated;
grant execute on function public.preview_checkout(jsonb) to anon;

-- Unpaid preview rows never reserve inventory, so never run the reservation release path.
alter function public.advance_order(uuid,text,text,text) rename to advance_reserved_order;
revoke all on function public.advance_reserved_order(uuid,text,text,text) from public,anon,authenticated;
create function public.advance_order(order_key uuid,expected text,destination text,tracking_code text default '')
returns void language plpgsql security definer set search_path='' as $$
begin
  if not exists(select from public.product_admins where user_id=auth.uid()) then raise insufficient_privilege; end if;
  if exists(select from public.orders where id=order_key and preview_only) then
    update public.orders set fulfilment='Cancelled' where id=order_key and fulfilment=expected
      and expected='Received' and destination='Cancelled';
    if not found then raise exception 'Unpaid preview'; end if;
    insert into public.order_events(order_id,status) values(order_key,'Cancelled');
  else
    perform public.advance_reserved_order(order_key,expected,destination,tracking_code);
  end if;
end;
$$;
revoke all on function public.advance_order(uuid,text,text,text) from public,anon,authenticated;
grant execute on function public.advance_order(uuid,text,text,text) to authenticated;
commit;
