begin;
-- Match domestic and international Nigerian mobile numbers without storing extra identifiers.
create function hbee_checkout.phone_key(raw text) returns text
language sql immutable strict set search_path='' as $$
  select regexp_replace(regexp_replace(raw,'[^0-9]','','g'),
    '^(00234|234|0)([789][0-9]{9})$', '234\2')
$$;
revoke all on function hbee_checkout.phone_key(text) from public,anon,authenticated;

-- preview_checkout serializes inserts under its existing transaction lock.
-- Retries with the same attempt reuse the saved order and never reach this trigger.
create function hbee_checkout.check_contact_limit() returns trigger
language plpgsql set search_path='' as $$
declare
  phone_key text := hbee_checkout.phone_key(new.phone);
begin
  if (select count(*) filter(where lower(o.email)=lower(new.email)) >= 5
          or count(*) filter(where hbee_checkout.phone_key(o.phone)=phone_key) >= 5
      from public.orders o
      where o.preview_only and o.created_at > now()-interval '10 minutes')
  then raise exception 'Too many attempts'; end if;
  return new;
end;
$$;
revoke all on function hbee_checkout.check_contact_limit() from public,anon,authenticated;
create trigger checkout_contact_limit before insert on public.orders
  for each row when (new.preview_only) execute function hbee_checkout.check_contact_limit();
commit;
