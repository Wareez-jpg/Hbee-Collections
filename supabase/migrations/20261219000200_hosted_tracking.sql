begin;
-- Requires the tracking links and preview checkout migrations.
alter table public.orders add column courier text not null default '' check(length(courier)<=60);
alter table public.order_events add column notice text check(notice in ('sending','accepted','failed','skipped'));
alter table public.order_events add column claimed_at timestamptz;

-- Keep the checkout guard, price checks and idempotency in one implementation.
alter function public.preview_checkout(jsonb) rename to checkout_without_tracking;
revoke all on function public.checkout_without_tracking(jsonb) from public,anon,authenticated;
create function public.preview_checkout(payload jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
  result jsonb := public.checkout_without_tracking(payload);
begin
  if result ? 'id' then
    return result || jsonb_build_object('link',(select token from hbee_private.tracking_links
      where order_id=(result->>'id')::uuid and expires_at>now()));
  end if;
  return result;
end;
$$;
revoke all on function public.preview_checkout(jsonb) from public,anon,authenticated;
grant execute on function public.preview_checkout(jsonb) to anon;

-- Keep the original limited projection and expiry checks.
alter function public.track_order(text) rename to track_order_summary;
revoke all on function public.track_order_summary(text) from public,anon,authenticated;
create function public.track_order(link_token text) returns jsonb
language sql stable security definer set search_path='' as $$
  select public.track_order_summary(link_token) || jsonb_build_object(
    'preview',o.preview_only,'courier',case when o.fulfilment in ('Shipped','Delivered') then o.courier else '' end)
  from hbee_private.tracking_links l join public.orders o on o.id=l.order_id
  where l.token=link_token and l.expires_at>now();
$$;
revoke all on function public.track_order(text) from public,anon,authenticated;
grant execute on function public.track_order(text) to anon,authenticated;

-- A server key alone cannot advance an order. Require the signed-in admin too.
create function public.preview_fulfil(payload jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
  secret text := current_setting('request.headers',true)::jsonb->>'x-hbee-checkout';
  sale public.orders;
  target text := payload->>'destination';
  action text := payload->>'action';
  carrier text := trim(coalesce(payload->>'courier',''));
  code text := trim(coalesce(payload->>'tracking',''));
  link text;
  event public.order_events;
begin
  if not exists(select from public.product_admins where user_id=auth.uid())
    or not exists(select from hbee_checkout.settings where digest=sha256(convert_to(secret,'UTF8')))
    then raise insufficient_privilege; end if;
  select * into strict sale from public.orders
    where id=(payload->>'id')::uuid and preview_only and payment='test' for update;
  if action='report' then
    update public.order_events set notice=payload->>'notice'
      where order_id=sale.id and status=target and notice='sending'
        and claimed_at=(payload->>'claim')::timestamptz and payload->>'notice' in ('accepted','failed','skipped');
    if not found then raise exception 'Stale report'; end if;
    return '{}'::jsonb;
  elsif action='advance' then
    if sale.fulfilment is distinct from payload->>'expected' or target is null or
      (sale.fulfilment,target) not in (('Received','Processing'),('Received','Cancelled'),
        ('Processing','Shipped'),('Processing','Cancelled'),('Shipped','Delivered'))
      then raise exception 'Invalid transition'; end if;
    if target='Shipped' and (carrier='' or code='' or (carrier||code) ~ '[[:cntrl:]]')
      then raise exception 'Check courier'; end if;
    update public.orders set fulfilment=target,
      courier=case when target='Shipped' then carrier else courier end,
      tracking=case when target='Shipped' then code else tracking end where id=sale.id returning * into sale;
    insert into public.order_events(order_id,status) values(sale.id,target);
    if target='Processing' then return '{}'::jsonb; end if;
  elsif action='retry' then
    if target is distinct from sale.fulfilment then raise exception 'Stale notice'; end if;
  else raise exception 'Invalid request';
  end if;
  select token into link from hbee_private.tracking_links where order_id=sale.id and expires_at>now();
  update public.order_events set notice=case when link is null then 'skipped' else 'sending' end,claimed_at=now()
    where order_id=sale.id and status=target and (action='advance' or
      (created_at>now()-interval '23 hours' and (notice='failed' or
        (notice='sending' and claimed_at<now()-interval '1 minute'))))
    returning * into event;
  if not found then raise exception 'Already handled'; end if;
  if link is null then return '{"skipped":true}'::jsonb; end if;
  return jsonb_build_object('id',sale.id,'reference',sale.reference,'email',sale.email,'link',link,
    'event',target,'claim',event.claimed_at,'tracking',sale.tracking,'courier',sale.courier,
    'subtotal',sale.subtotal,'items',(select jsonb_agg(jsonb_build_object('name',name,
      'quantity',quantity,'unit_price',unit_price) order by product_id) from public.order_items where order_id=sale.id));
end;
$$;
revoke all on function public.preview_fulfil(jsonb) from public,anon,authenticated;
grant execute on function public.preview_fulfil(jsonb) to authenticated;
commit;
