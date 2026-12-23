begin;

-- Read the signed claims and live Auth records, never user-editable metadata.
create function hbee_private.session_state() returns text
language sql stable security definer set search_path='' as $$
  select case
    when not exists(select from auth.sessions s where s.user_id=auth.uid()
      and s.id::text=auth.jwt()->>'session_id' and (s.not_after is null or s.not_after>now())) then 'expired'
    when exists(select from auth.mfa_factors f where f.user_id=auth.uid() and f.status='verified')
      and (auth.jwt()->>'aal') is distinct from 'aal2' then 'challenge'
    else 'verified' end
$$;
revoke all on function hbee_private.session_state() from public,anon,authenticated;

create or replace function public.my_staff_role() returns text
language sql stable security definer set search_path='' as $$
  select staff_role from public.product_admins where user_id=auth.uid() and status='active'
    and hbee_private.session_state()='verified'
$$;

create or replace function public.staff_can(capability text) returns boolean
language sql stable security definer set search_path='' as $$
  select exists(select from hbee_private.staff_roles
    where code=public.my_staff_role() and capability=any(permissions))
$$;

create or replace function public.my_staff_access() returns jsonb
language sql stable security definer set search_path='' as $$
  select case hbee_private.session_state()
    when 'verified' then jsonb_build_object('role',a.staff_role,'title',r.title,'permissions',r.permissions,
      'first',a.first_name,'last',a.last_name,'name',a.display_name)
    when 'challenge' then '{"challenge":true}'::jsonb
    else '{"expired":true}'::jsonb end
  from public.product_admins a join hbee_private.staff_roles r on r.code=a.staff_role
  where a.user_id=auth.uid() and a.status='active'
$$;

create or replace function public.set_staff_name(given_name text,family_name text) returns jsonb
language plpgsql security definer set search_path='' as $$
begin
  if public.my_staff_role() is null then raise insufficient_privilege; end if;
  if coalesce(length(trim(given_name)),0) not between 1 and 39 or coalesce(length(trim(family_name)),0) not between 1 and 40
    or (given_name||family_name) ~ '[@[:cntrl:]]' then raise exception 'Invalid name'; end if;
  update public.product_admins set first_name=trim(given_name),last_name=trim(family_name),
    display_name=trim(given_name)||' '||trim(family_name) where user_id=auth.uid() and status='active';
  if not found then raise insufficient_privilege; end if;
  return public.my_staff_access();
end $$;

-- Return only the caller's sign-in timestamps. Session identifiers stay in Auth.
create function public.my_staff_sessions() returns table(started timestamptz,here boolean)
language sql stable security definer set search_path='' as $$
  select s.created_at,s.id::text=auth.jwt()->>'session_id'
  from auth.sessions s where s.user_id=auth.uid() and public.my_staff_role() is not null
    and (s.not_after is null or s.not_after>now())
  order by 2 desc,1 desc
$$;
revoke all on function public.my_staff_sessions() from public,anon;
grant execute on function public.my_staff_sessions() to authenticated;
commit;
