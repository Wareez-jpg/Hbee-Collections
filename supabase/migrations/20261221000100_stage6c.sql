begin;
create table public.customer_followups(customer_key text primary key);
alter table public.customer_followups enable row level security;
revoke all on public.customer_followups from public,anon,authenticated;
create function public.followups(order_key uuid default null,flag boolean default null)
returns text[] language plpgsql security definer set search_path='' as $$
declare k text;
begin
  if not exists(select from public.product_admins where user_id=auth.uid()) then raise insufficient_privilege; end if;
  if order_key is not null then
    if flag is null then raise exception 'Missing flag'; end if;
    select (case when payment='test' or preview_only then 'test:' else 'sales:' end)||lower(trim(email))
      into strict k from public.orders where id=order_key;
    if flag then insert into public.customer_followups values(k) on conflict do nothing;
    else delete from public.customer_followups where customer_key=k; end if;
  end if;
  return array(select customer_key from public.customer_followups);
end $$;
revoke all on function public.followups(uuid,boolean) from public,anon;
grant execute on function public.followups(uuid,boolean) to authenticated;

create table public.discount_codes(
  code text primary key check(code ~ '^[A-Z0-9_-]{3,24}$'),
  percent integer not null check(percent between 1 and 99),
  minimum numeric(14,2) not null default 0 check(minimum>=0 and minimum<>'NaN'),
  ends date,
  active boolean not null default true,
  revision uuid not null default gen_random_uuid()
);
alter table public.discount_codes enable row level security;
revoke all on public.discount_codes from public,anon,authenticated;
grant select,insert,update on public.discount_codes to authenticated;
create policy manage_codes on public.discount_codes for all to authenticated
  using(exists(select from public.product_admins where user_id=(select auth.uid())));
create function public.discount_quote(coupon text,amount numeric)
returns numeric language sql stable security definer set search_path='' as $$
  select round(amount*percent/100,2) from public.discount_codes
    where code=upper(trim(coupon)) and active and amount>=minimum and amount between 0.01 and 99999999999999.99
      and (ends is null or ends>=(now() at time zone 'Africa/Lagos')::date)
      and round(amount*percent/100,2) between 0.01 and amount-0.01
$$;
revoke all on function public.discount_quote(text,numeric) from public;
grant execute on function public.discount_quote(text,numeric) to anon,authenticated;
alter table public.orders add column discount_code text, add column discount_amount numeric(16,2) not null default 0;
-- Keep the existing checkout guard, stock validation and receipt lease. The order
-- fingerprint includes the quoted discount so a retry cannot change its terms.
alter function public.preview_checkout(jsonb) rename to checkout_before_discounts;
revoke all on function public.checkout_before_discounts(jsonb) from public,anon,authenticated;
create function public.preview_checkout(payload jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
  coupon text:=nullif(upper(trim(payload->'discount'->>'code')),'');
  result jsonb;
  sale public.orders;
  saving numeric;
begin
  if coupon is not null then
    payload:=jsonb_set(payload,'{buyer,discount}',payload->'discount');
  end if;
  result:=public.checkout_before_discounts(payload);
  if coupon is null or not (result ? 'id') then return result; end if;
  select * into strict sale from public.orders where id=(result->>'id')::uuid for update;
  if sale.discount_code is null then
    saving:=public.discount_quote(coupon,sale.subtotal);
    if saving is null or saving is distinct from (payload->'discount'->>'amount')::numeric then
      raise exception 'Check discount';
    end if;
    update public.orders set discount_code=coupon,discount_amount=saving,subtotal=subtotal-saving
      where id=sale.id returning * into sale;
  end if;
  return result||jsonb_build_object('subtotal',sale.subtotal,'discount_code',sale.discount_code,'discount_amount',sale.discount_amount);
end $$;
revoke all on function public.preview_checkout(jsonb) from public,anon,authenticated;
grant execute on function public.preview_checkout(jsonb) to anon;

-- Only reveal the saving to the holder of a valid private tracking link.
alter function public.track_order(text) rename to track_order_before_discounts;
revoke all on function public.track_order_before_discounts(text) from public,anon,authenticated;
create function public.track_order(link_token text) returns jsonb
language sql stable security definer set search_path='' as $$
  select public.track_order_before_discounts(link_token) || jsonb_build_object('discount_amount',o.discount_amount)
    from hbee_private.tracking_links l join public.orders o on o.id=l.order_id
    where l.token=link_token and l.expires_at>now()
$$;
revoke all on function public.track_order(text) from public;
grant execute on function public.track_order(text) to anon,authenticated;

alter table public.business_settings add column stock_email boolean not null default false;
create table public.stock_notices(
  product_id uuid primary key references public.products on delete cascade,
  event_id uuid not null default gen_random_uuid(),
  accepted boolean not null default false
);
alter table public.stock_notices enable row level security;
revoke all on public.stock_notices from public,anon,authenticated;
create function public.sync_stock_notice() returns trigger language plpgsql security definer set search_path='' as $$
declare target uuid;
begin
  if tg_table_name='products' then target:=new.id; end if;
  delete from public.stock_notices n where (target is null or n.product_id=target) and not exists(
    select from public.products p cross join public.business_settings s
    where p.id=n.product_id and s.stock_email and p.published and not p.demo and not p.archived and p.stock between 1 and s.threshold);
  insert into public.stock_notices(product_id)
    select p.id from public.products p cross join public.business_settings s
    where (target is null or p.id=target) and s.stock_email and p.published and not p.demo and not p.archived and p.stock between 1 and s.threshold
    on conflict do nothing;
  return new;
end $$;
create trigger watch_stock_notice after insert or update on public.products for each row execute function public.sync_stock_notice();
create trigger watch_stock_settings after update of threshold,stock_email on public.business_settings for each row execute function public.sync_stock_notice();
create function public.stock_digest() returns table(event_id uuid,name text,stock integer)
language sql stable security definer set search_path='' as $$
  select n.event_id,p.name,p.stock from public.stock_notices n join public.products p on n.product_id=p.id
    cross join public.business_settings s where s.stock_email and not n.accepted and p.published and not p.demo
    and not p.archived and p.stock between 1 and s.threshold order by n.event_id limit 100
$$;
revoke all on function public.stock_digest() from public,anon,authenticated;
do $$
begin
  if exists(select from pg_roles where rolname='service_role') then
    grant execute on function public.stock_digest() to service_role;
    grant select,update,delete on public.stock_notices to service_role;
  end if;
end $$;
commit;
