begin;
-- Fail closed. Set app.approved_owner_email in this transaction before running.
alter table public.product_admins
  add column staff_role text not null default 'developer' check(staff_role in ('owner','sales','developer')),
  add column status text not null default 'active' check(status in ('active','invited','revoked')),
  add column display_name text not null default '' check(length(display_name)<=80),
  add column invited_email text;
do $$
declare approved uuid;
begin
  select u.id into strict approved from auth.users u join public.product_admins a on a.user_id=u.id
    where lower(u.email)=lower(nullif(current_setting('app.approved_owner_email',true),''))
    and u.email_confirmed_at is not null;
  update public.product_admins set staff_role='owner',display_name='Hbee' where user_id=approved;
end $$;
-- Only operational staff satisfy existing product, photo and order policies.
alter policy own_membership on public.product_admins using
  (user_id=(select auth.uid()) and status='active' and staff_role in ('owner','sales'));
revoke all on public.product_admins from anon,authenticated,public;
grant select(user_id,status,staff_role) on public.product_admins to service_role;
grant select(user_id) on public.product_admins to authenticated;

create function public.my_staff_role() returns text language sql stable security definer set search_path='' as $$
 select staff_role from public.product_admins where user_id=auth.uid() and status='active'
$$;
revoke all on function public.my_staff_role() from public,anon;
grant execute on function public.my_staff_role() to authenticated;

create function public.pending_staff_invite() returns boolean language sql stable security definer set search_path='' as $$
 select exists(select from public.product_admins a join auth.users u on u.id=a.user_id
   where a.user_id=auth.uid() and a.status='invited' and a.invited_email=lower(u.email) and u.email_confirmed_at is not null)
$$;
revoke all on function public.pending_staff_invite() from public,anon;
grant execute on function public.pending_staff_invite() to authenticated;

-- SECURITY DEFINER functions bypass RLS. Replace the old membership test
-- in place, preserving checkout secrets, signatures and existing grants.
do $$
declare fn regprocedure; body text;
  old_test constant text:='exists(select from public.product_admins where user_id=auth.uid())';
begin
 foreach fn in array array[
 'public.advance_reserved_order(uuid,text,text,text)'::regprocedure,
 'public.advance_order(uuid,text,text,text)'::regprocedure,
 'public.preview_fulfil(jsonb)'::regprocedure,
 'public.owner_tracking_link(uuid)'::regprocedure,
 'public.followups(uuid,boolean)'::regprocedure] loop
   body:=pg_get_functiondef(fn);
   if strpos(body,old_test)=0 then raise exception 'Review membership check in %',fn; end if;
   execute replace(body,old_test,'coalesce(public.my_staff_role() in (''owner'',''sales''),false)');
 end loop;
end $$;
alter policy edit_settings on public.business_settings using ((select public.my_staff_role())='owner') with check ((select public.my_staff_role())='owner');
alter policy edit_homepage on public.homepage using ((select public.my_staff_role())='owner') with check ((select public.my_staff_role())='owner');
alter policy manage_displays on public.home_displays using ((select public.my_staff_role())='owner');
alter policy manage_codes on public.discount_codes using ((select public.my_staff_role())='owner');
alter policy manage_areas on public.delivery_areas using ((select public.my_staff_role())='owner') with check ((select public.my_staff_role())='owner');
alter policy owner_alert_read on public.owner_alerts using ((select public.my_staff_role())='owner');
alter policy owner_slide_read on storage.objects using(bucket_id='hero-photos' and (select public.my_staff_role())='owner');
create policy identity_upload_guard on storage.objects as restrictive for insert to authenticated
 with check(bucket_id not in ('branding','hero-photos') or (select public.my_staff_role())='owner');
create policy identity_remove_guard on storage.objects as restrictive for delete to authenticated
 using(bucket_id not in ('branding','hero-photos') or (select public.my_staff_role())='owner');

create table hbee_private.staff_events(
 id bigint generated always as identity primary key, happened_at timestamptz not null default now(),
 actor uuid not null, target uuid not null, action text not null, before_role text, after_role text
);
revoke all on hbee_private.staff_events from public,anon,authenticated;
alter table hbee_private.staff_events enable row level security;
insert into hbee_private.staff_events(actor,target,action,after_role)
 select user_id,user_id,'migration',staff_role from public.product_admins;

-- A single approved owner. Staff administration cannot assign or replace this role.
create unique index single_business_owner on public.product_admins(staff_role) where staff_role='owner';
create function hbee_private.keep_owner() returns trigger language plpgsql set search_path='' as $$
begin
 if old.staff_role='owner' and (tg_op='DELETE' or new.user_id<>old.user_id or new.staff_role<>'owner' or new.status<>'active') then
   raise exception 'Owner must be retained';
 end if;
 if tg_op='DELETE' then return old; end if;
 return new;
end $$;
create trigger preserve_owner before delete or update on public.product_admins for each row execute function hbee_private.keep_owner();

-- Actor is derived from a verified Supabase session by the server, never the request body.
create function public.staff_command(actor_id uuid, command text, payload jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 target_id uuid:=(payload->>'id')::uuid;
 requested text:=payload->>'role';
 label text:=trim(payload->>'name');
 prior public.product_admins;
begin
 if command='activate' then
   update public.product_admins a set status='active' from auth.users u
    where a.user_id=actor_id and u.id=a.user_id and a.status='invited'
      and u.email_confirmed_at is not null and nullif(u.encrypted_password,'') is not null
      and lower(u.email)=a.invited_email returning a.staff_role into requested;
   if not found then raise insufficient_privilege; end if;
   target_id:=actor_id;
 else
   perform 1 from public.product_admins where user_id=actor_id and staff_role='owner' and status='active' for update;
   if not found then raise insufficient_privilege; end if;
   if command='list' then
     return jsonb_build_object('people',(
       select jsonb_agg(jsonb_build_object('id',a.user_id,'name',coalesce(nullif(a.display_name,''),split_part(u.email,'@',1)),
        'email',u.email,'role',a.staff_role,'status',a.status) order by a.staff_role='owner' desc,u.email)
       from public.product_admins a join auth.users u on u.id=a.user_id),
       'events',(select jsonb_agg(e) from (select * from hbee_private.staff_events order by id desc limit 50) e));
   end if;
   if target_id is null or target_id=actor_id then raise insufficient_privilege; end if;
   if command in ('invite','change') and (requested is null or requested not in ('sales','developer')) then raise insufficient_privilege; end if;
   if command='invite' then
     if coalesce(length(label),0) not between 1 and 80 then raise exception 'Name required'; end if;
     insert into public.product_admins(user_id,staff_role,status,display_name,invited_email)
       select id,requested,'invited',label,lower(email) from auth.users
        where id=target_id and lower(email)=lower(payload->>'email') and invited_at is not null;
     if not found then raise insufficient_privilege; end if;
   elsif command in ('change','revoke') then
     select * into strict prior from public.product_admins where user_id=target_id and staff_role<>'owner' and status<>'revoked' for update;
     if command='change' then
       update public.product_admins set staff_role=requested where user_id=target_id;
     else
       requested:=null;
       update public.product_admins set status='revoked' where user_id=target_id;
     end if;
   else raise insufficient_privilege; end if;
 end if;
 insert into hbee_private.staff_events(actor,target,action,before_role,after_role)
 values(actor_id,target_id,command,prior.staff_role,requested);
 return '{"ok":true}'::jsonb;
end $$;
revoke all on function public.staff_command(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.staff_command(uuid,text,jsonb) to service_role;
commit;
