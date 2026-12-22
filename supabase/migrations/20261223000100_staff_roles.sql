begin;
create table hbee_private.staff_roles(
 code text primary key default ('custom:'||gen_random_uuid()::text),
 title text not null check(length(trim(title)) between 1 and 48),
 permissions text[] not null check(permissions <@ array['products','orders','discounts','diagnostics']::text[])
);
create unique index distinct_role_title on hbee_private.staff_roles(lower(trim(title)));
revoke all on hbee_private.staff_roles from public,anon,authenticated;
alter table hbee_private.staff_roles enable row level security;
insert into hbee_private.staff_roles values
 ('owner','Owner','{products,orders,discounts}'),('developer','Developer','{diagnostics}'),('sales','Sales Manager','{products,orders}');
alter table public.product_admins drop constraint product_admins_staff_role_check,
 add constraint valid_staff_role foreign key(staff_role) references hbee_private.staff_roles(code),
 add column first_name text, add column last_name text;
alter table hbee_private.staff_events add column details jsonb;

create function public.staff_can(capability text) returns boolean
 language sql stable security definer set search_path='' as $$
 select exists(select from public.product_admins a join hbee_private.staff_roles r on r.code=a.staff_role
 where a.user_id=auth.uid() and a.status='active' and capability=any(r.permissions))
$$;
create function public.my_staff_access() returns jsonb
 language sql stable security definer set search_path='' as $$
 select jsonb_build_object('role',a.staff_role,'title',r.title,'permissions',r.permissions,
 'first',a.first_name,'last',a.last_name,'name',a.display_name)
 from public.product_admins a join hbee_private.staff_roles r on r.code=a.staff_role
 where a.user_id=auth.uid() and a.status='active'
$$;
create function public.set_staff_name(given_name text,family_name text) returns jsonb
 language plpgsql security definer set search_path='' as $$
begin
 if coalesce(length(trim(given_name)),0) not between 1 and 39 or coalesce(length(trim(family_name)),0) not between 1 and 40
 or (given_name||family_name) ~ '[@[:cntrl:]]' then raise exception 'Invalid name'; end if;
 update public.product_admins set first_name=trim(given_name),last_name=trim(family_name),
 display_name=trim(given_name)||' '||trim(family_name) where user_id=auth.uid() and status='active';
 if not found then raise insufficient_privilege; end if;
 return public.my_staff_access();
end $$;
revoke all on function public.staff_can(text),public.my_staff_access(),public.set_staff_name(text,text) from public,anon;
grant execute on function public.staff_can(text),public.my_staff_access(),public.set_staff_name(text,text) to authenticated;

-- Product and product-photo policies already use this membership view through RLS.
alter policy own_membership on public.product_admins using
 (user_id=(select auth.uid()) and status='active' and (select public.staff_can('products')));
alter policy view_orders on public.orders using ((select public.staff_can('orders')));
alter policy view_lines on public.order_items using ((select public.staff_can('orders')));
alter policy view_history on public.order_events using ((select public.staff_can('orders')));
alter policy manage_codes on public.discount_codes using ((select public.staff_can('discounts'))) with check ((select public.staff_can('discounts')));
do $$
declare fn regprocedure; body text;
 old_test constant text:='coalesce(public.my_staff_role() in (''owner'',''sales''),false)';
begin
 foreach fn in array array[
 'public.advance_reserved_order(uuid,text,text,text)'::regprocedure,
 'public.advance_order(uuid,text,text,text)'::regprocedure,
 'public.preview_fulfil(jsonb)'::regprocedure,
 'public.owner_tracking_link(uuid)'::regprocedure,
 'public.followups(uuid,boolean)'::regprocedure] loop
   body:=pg_get_functiondef(fn);
   if strpos(body,old_test)=0 then raise exception 'Review permission check in %',fn; end if;
   execute replace(body,old_test,'public.staff_can(''orders'')');
 end loop;
end $$;
create or replace function public.staff_command(actor_id uuid, command text, payload jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 target_id uuid:=(payload->>'id')::uuid;
 requested text:=payload->>'role';
 label text:=trim(payload->>'name');
 prior public.product_admins;
 perms text[];
 old_perms text[];
 restored text;
begin
 if command='health' then
   if not exists(select from public.product_admins a join hbee_private.staff_roles r on r.code=a.staff_role
     where a.user_id=actor_id and a.status='active' and 'diagnostics'=any(r.permissions)) then raise insufficient_privilege; end if;
   return '{"ok":true}'::jsonb;
 end if;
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
     return jsonb_build_object('roles',(select jsonb_agg(r order by title) from hbee_private.staff_roles r),'people',(
       select jsonb_agg(jsonb_build_object('id',a.user_id,'name',coalesce(nullif(a.display_name,''),split_part(u.email,'@',1)),
        'email',u.email,'role',a.staff_role,'status',a.status) order by a.staff_role='owner' desc,u.email)
       from public.product_admins a join auth.users u on u.id=a.user_id),
       'events',(select jsonb_agg(e) from (select * from hbee_private.staff_events order by id desc limit 50) e));
   end if;
   if command='saveRole' then
     if coalesce(length(label),0) not between 1 and 48 or label ~ '[[:cntrl:]]' or jsonb_typeof(payload->'permissions') is distinct from 'array' then raise insufficient_privilege; end if;
     perms:=array(select distinct jsonb_array_elements_text(payload->'permissions'));
     if not (perms <@ array['products','orders','discounts','diagnostics']::text[]) or cardinality(perms)=0 or array_position(perms,null) is not null then raise insufficient_privilege; end if;
     if requested is null then
       insert into hbee_private.staff_roles(title,permissions) values(label,perms) returning code into requested;
     else
       select permissions into strict old_perms from hbee_private.staff_roles where code=requested and code like 'custom:%' for update;
       update hbee_private.staff_roles set title=label,permissions=perms where code=requested;
     end if;
     insert into hbee_private.staff_events(actor,target,action,after_role,details)
       values(actor_id,actor_id,command,requested,jsonb_build_object('name',label,'before',old_perms,'after',perms));
     return jsonb_build_object('role',requested);
   end if;
   if target_id is null or target_id=actor_id then raise insufficient_privilege; end if;
   if command in ('invite','change','restore') and not exists(select from hbee_private.staff_roles where code=requested and code<>'owner') then raise insufficient_privilege; end if;
   if command='invite' then
     if coalesce(length(label),0) not between 1 and 80 then raise exception 'Name required'; end if;
     insert into public.product_admins(user_id,staff_role,status,display_name,invited_email)
       select id,requested,'invited',label,lower(email) from auth.users
        where id=target_id and lower(email)=lower(payload->>'email') and invited_at is not null;
     if not found then raise insufficient_privilege; end if;
   elsif command='restore' then
     select * into strict prior from public.product_admins where user_id=target_id and staff_role<>'owner' and status='revoked' for update;
     update public.product_admins a set staff_role=requested,
       status=case when u.email_confirmed_at is not null and nullif(u.encrypted_password,'') is not null then 'active' else 'invited' end,
       invited_email=lower(u.email)
       from auth.users u where u.id=target_id and a.user_id=u.id and lower(u.email)=lower(payload->>'email')
       and (prior.invited_email is null or prior.invited_email=lower(u.email)) returning a.status into restored;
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
 return jsonb_build_object('ok',true,'status',restored);
end $$;
revoke all on function public.staff_command(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.staff_command(uuid,text,jsonb) to service_role;
commit;
