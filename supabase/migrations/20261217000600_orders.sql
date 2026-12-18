begin;

create table public.delivery_areas (
  id uuid primary key default gen_random_uuid(),
  name text unique not null check(length(trim(name)) between 1 and 80),
  fee numeric(12,2) not null check(fee >= 0 and fee <> 'NaN'),
  active boolean not null default true
);

create table public.orders (
  id uuid primary key default gen_random_uuid(),
  reference text unique not null default ('HB-' || upper(substr(replace(gen_random_uuid()::text,'-',''),1,12))),
  created_at timestamptz not null default now(),
  attempt uuid unique not null,
  request_hash text not null,
  customer text not null check(length(trim(customer)) between 1 and 100),
  email text not null check(length(email)<=254 and email ~ '^[^@[:space:]]+@[^@[:space:]]+[.][^@[:space:]]+$'),
  phone text not null check(phone ~ '^[+0-9 ()-]{7,25}$' and length(regexp_replace(phone,'[^0-9]','','g')) between 7 and 15),
  address text not null check(length(trim(address)) between 5 and 400),
  area text not null,
  delivery_fee numeric(12,2) not null check(delivery_fee>=0),
  subtotal numeric(16,2) not null check(subtotal>0),
  total numeric(16,2) generated always as (subtotal + delivery_fee) stored,
  currency text not null default 'NGN' check(currency='NGN'),
  payment text not null default 'test' check(payment='test'),
  fulfilment text not null default 'Received' check(fulfilment in ('Received','Processing','Shipped','Delivered','Cancelled')),
  tracking text not null default '' check(length(tracking)<=100)
);

create table public.order_items (
  order_id uuid references public.orders on delete restrict,
  product_id uuid references public.products on delete restrict,
  name text not null,
  quantity integer not null check(quantity between 1 and 99),
  unit_price numeric(12,2) not null check(unit_price>0),
  primary key(order_id,product_id)
);

-- Each event also identifies one notification preview. No email is sent.
create table public.order_events (
  order_id uuid references public.orders on delete restrict,
  status text not null,
  created_at timestamptz not null default now(),
  primary key(order_id,status)
);

alter table public.orders enable row level security;
alter table public.order_items enable row level security;
alter table public.order_events enable row level security;
alter table public.delivery_areas enable row level security;
revoke all on public.orders, public.order_items, public.order_events, public.delivery_areas from public,anon,authenticated;
grant select on public.orders, public.order_items, public.order_events to authenticated;
grant select on public.delivery_areas to anon,authenticated;
grant insert(name,fee),update(name,fee,active) on public.delivery_areas to authenticated;
create policy view_orders on public.orders for select to authenticated
  using(exists(select from public.product_admins where user_id=(select auth.uid())));
create policy view_lines on public.order_items for select to authenticated
  using(exists(select from public.product_admins where user_id=(select auth.uid())));
create policy view_history on public.order_events for select to authenticated
  using(exists(select from public.product_admins where user_id=(select auth.uid())));
create policy available_areas on public.delivery_areas for select using(active);
create policy manage_areas on public.delivery_areas for all to authenticated
  using(exists(select from public.product_admins where user_id=(select auth.uid())))
  with check(exists(select from public.product_admins where user_id=(select auth.uid())));

create function public.advance_order(order_key uuid, expected text, destination text, tracking_code text default '')
returns void language plpgsql security definer set search_path='' as $$
declare
  current_status text;
  line record;
begin
  if not exists(select from public.product_admins where user_id=auth.uid()) then
    raise insufficient_privilege;
  end if;
  select fulfilment into strict current_status from public.orders where id=order_key for update;
  if current_status is distinct from expected or not (
    (current_status='Received' and destination in ('Processing','Cancelled')) or
    (current_status='Processing' and destination in ('Shipped','Cancelled')) or
    (current_status='Shipped' and destination='Delivered')
  ) then raise exception 'Invalid or stale status'; end if;

  if destination='Cancelled' then
    -- Return reserved units once. Never republish hidden pieces automatically.
    for line in select * from public.order_items where order_id=order_key order by product_id loop
      update public.products set stock=stock+line.quantity where id=line.product_id;
    end loop;
  end if;
  update public.orders set fulfilment=destination,
    tracking=case when destination='Shipped' then trim(tracking_code) else tracking end
    where id=order_key;
  insert into public.order_events(order_id,status) values(order_key,destination);
end;
$$;
revoke all on function public.advance_order(uuid,text,text,text) from public,anon,authenticated;
grant execute on function public.advance_order(uuid,text,text,text) to authenticated;
commit;
