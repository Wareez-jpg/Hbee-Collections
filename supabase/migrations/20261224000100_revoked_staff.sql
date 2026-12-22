begin;
-- Keep the mail queue private. Removing a login must not remove audit events.
create table hbee_private.staff_notices(
  id uuid primary key default gen_random_uuid(),
  target uuid not null, recipient text not null, removed text[] not null,
  revoked boolean not null, created_at timestamptz not null default now(),
  retry_at timestamptz not null default now()
);
alter table hbee_private.staff_notices enable row level security;
revoke all on hbee_private.staff_notices from public,anon,authenticated;

-- Enqueue from the committed permission delta, including everyone using a shared role.
create function hbee_private.queue_staff_notice() returns trigger
language plpgsql security definer set search_path='' as $$
declare old_access text[]; new_access text[]; lost text[];
begin
  if new.action='restore' then
    delete from hbee_private.staff_notices where target=new.target;
  elsif new.action='revoke' then
    delete from hbee_private.staff_notices where target=new.target;
    insert into hbee_private.staff_notices(target,recipient,removed,revoked)
      select id,email,'{}',true from auth.users where id=new.target and email is not null;
  elsif new.action in ('change','saveRole') then
    if new.action='change' then
      select permissions into old_access from hbee_private.staff_roles where code=new.before_role;
    else
      if jsonb_typeof(new.details->'before')<>'array' then return new; end if;
      old_access:=array(select jsonb_array_elements_text(new.details->'before'));
    end if;
    select permissions into new_access from hbee_private.staff_roles where code=new.after_role;
    lost:=array(select unnest(old_access) except select unnest(new_access));
    if cardinality(lost)>0 then
      insert into hbee_private.staff_notices(target,recipient,removed,revoked)
        select u.id,u.email,lost,false from public.product_admins a join auth.users u on u.id=a.user_id
        where a.status='active' and a.staff_role=new.after_role and u.email is not null
          and (new.action='saveRole' or a.user_id=new.target);
    end if;
  end if;
  return new;
end $$;
create trigger queue_staff_notice after insert on hbee_private.staff_events
 for each row execute function hbee_private.queue_staff_notice();

-- Workers claim one message at a time. The same idempotency key survives a retry.
create function public.staff_mail(delivered uuid default null) returns jsonb
language plpgsql security definer set search_path='' as $$
declare msg hbee_private.staff_notices;
begin
  if delivered is not null then
    delete from hbee_private.staff_notices where id=delivered;
    return '{}'::jsonb;
  end if;
  delete from hbee_private.staff_notices where created_at<now()-interval '7 days';
  update hbee_private.staff_notices set retry_at=now()+interval '2 minutes'
   where id=(select id from hbee_private.staff_notices where retry_at<=now()
     order by created_at limit 1 for update skip locked)
   returning * into msg;
  if not found then return null; end if;
  return to_jsonb(msg);
end $$;
revoke all on function public.staff_mail(uuid) from public,anon,authenticated;
grant execute on function public.staff_mail(uuid) to service_role;

alter function public.staff_command(uuid,text,jsonb) set schema hbee_private;
revoke all on function hbee_private.staff_command(uuid,text,jsonb) from public,anon,authenticated,service_role;
create function public.staff_command(actor_id uuid,command text,payload jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare result jsonb; target_id uuid; previous text;
begin
  if command='delete' then
    perform 1 from public.product_admins where user_id=actor_id and staff_role='owner' and status='active' for update;
    if not found then raise insufficient_privilege; end if;
    target_id:=(payload->>'id')::uuid;
    if target_id is null or target_id=actor_id then raise insufficient_privilege; end if;
    select a.staff_role into previous from public.product_admins a join auth.users u on u.id=a.user_id
      where a.user_id=target_id and a.status='revoked' and a.staff_role<>'owner'
        and lower(u.email)=lower(payload->>'email') for update of a,u;
    if not found then raise insufficient_privilege; end if;
    -- Never remove store photos to make an account deletable.
    if exists(select from storage.objects o where to_jsonb(o)->>'owner_id'=target_id::text
       or to_jsonb(o)->>'owner'=target_id::text) then
      raise exception 'Storage ownership must be transferred' using errcode='HB001';
    end if;
    delete from auth.users where id=target_id;
    if not found then raise insufficient_privilege; end if;
    insert into hbee_private.staff_events(actor,target,action,before_role)
      values(actor_id,target_id,'delete',previous);
    return '{"ok":true}'::jsonb;
  end if;
  result:=hbee_private.staff_command(actor_id,command,payload);
  if command='list' then
    result:=result||jsonb_build_object('unsent',(select count(*) from hbee_private.staff_notices));
  end if;
  return result;
end $$;
revoke all on function public.staff_command(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.staff_command(uuid,text,jsonb) to service_role;
commit;
