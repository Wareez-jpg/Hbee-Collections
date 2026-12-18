begin;
-- Tokens are bearer credentials. No direct browser access to the lookup table.
create schema hbee_private;
revoke all on schema hbee_private from public,anon,authenticated;
create table hbee_private.tracking_links(
  order_id uuid primary key references public.orders on delete restrict,
  token text unique not null default replace(gen_random_uuid()::text||gen_random_uuid()::text,'-',''),
  expires_at timestamptz not null default now()+interval '90 days'
);
revoke all on hbee_private.tracking_links from public,anon,authenticated;
alter table hbee_private.tracking_links enable row level security;

create function hbee_private.add_tracking_link() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  insert into hbee_private.tracking_links(order_id) values(new.id);
  return new;
end;
$$;
revoke all on function hbee_private.add_tracking_link() from public,anon,authenticated;
create trigger add_tracking_link after insert on public.orders
  for each row execute function hbee_private.add_tracking_link();
insert into hbee_private.tracking_links(order_id,expires_at)
  select id,created_at+interval '90 days' from public.orders where created_at>now()-interval '90 days';

create function public.owner_tracking_link(order_key uuid) returns text
language sql stable security definer set search_path='' as $$
  select token from hbee_private.tracking_links
  where order_id=order_key and expires_at>now()
    and exists(select from public.product_admins where user_id=auth.uid());
$$;
revoke all on function public.owner_tracking_link(uuid) from public,anon,authenticated;
grant execute on function public.owner_tracking_link(uuid) to authenticated;

-- Only expose the fields needed for this one delivery. Never expose address,
-- phone, customer email, internal identifiers, notes or payment provider data.
create function public.track_order(link_token text) returns jsonb
language sql stable security definer set search_path='' as $$
  select jsonb_build_object(
    'reference',o.reference, 'fulfilment',o.fulfilment, 'payment',o.payment,
    'total',o.total, 'delivery_fee',o.delivery_fee,
    'tracking',case when o.fulfilment in ('Shipped','Delivered') then o.tracking else '' end,
    'items',(select jsonb_agg(jsonb_build_object('name',i.name,'quantity',i.quantity) order by i.product_id)
             from public.order_items i where i.order_id=o.id),
    'history',(select jsonb_agg(jsonb_build_object('status',e.status,'at',e.created_at) order by e.created_at)
               from public.order_events e where e.order_id=o.id)
  )
  from hbee_private.tracking_links l join public.orders o on o.id=l.order_id
  where link_token ~ '^[a-f0-9]{64}$' and l.token=link_token and l.expires_at>now()
    and o.payment in ('test','paid','refunded');
$$;
revoke all on function public.track_order(text) from public,anon,authenticated;
grant execute on function public.track_order(text) to anon,authenticated;
commit;
