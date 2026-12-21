begin;
alter table public.products add column trashed_at timestamptz,
  add constraint trash_hidden check(trashed_at is null or (archived and not published));
create index products_trash_expiry on public.products(trashed_at) where trashed_at is not null;

-- Retire the previous irreversible request. Old browser tabs must fail closed.
drop function public.remove_product(uuid,integer);
alter policy delete_archived_only on public.products using(false);
create function public.guard_trash() returns trigger language plpgsql set search_path='' as $$
begin
  if tg_op='INSERT' then
    new.trashed_at:=null;
  elsif old.trashed_at is not null then
    if new.trashed_at is not null or old.trashed_at + interval '720 hours' <= now() then
      raise exception 'Restore unavailable' using errcode='P0002';
    end if;
    new.archived:=false;
    new.published:=false;
  elsif new.trashed_at is not null then
    if exists(select from public.order_items where product_id=old.id) then
      raise exception 'Order history' using errcode='23503';
    end if;
    new.trashed_at:=now();
    new.archived:=true;
    new.published:=false;
  end if;
  return new;
end;
$$;
create trigger guard_trash before insert or update on public.products
for each row execute function public.guard_trash();

create function public.product_trash(piece uuid,expected_revision integer,restore boolean)
returns void language plpgsql security invoker set search_path='' as $$
begin
  update public.products set trashed_at=case when restore then null else now() end
    where id=piece and revision=expected_revision and not demo and (trashed_at is not null)=restore;
  if not found then raise exception 'Product changed or unavailable' using errcode='P0002'; end if;
  if not restore then
    update public.home_displays set featured=array_remove(featured,piece),revision=gen_random_uuid()
      where piece=any(featured);
  end if;
end;
$$;
revoke all on function public.product_trash(uuid,integer,boolean) from public,anon;
grant execute on function public.product_trash(uuid,integer,boolean) to authenticated;

-- Storage objects must be removed through Storage, never via direct SQL.
create table public.expired_photos(path text primary key);
alter table public.expired_photos enable row level security;
revoke all on public.expired_photos from public,anon,authenticated;
create function public.expire_trash() returns setof text
language plpgsql security definer set search_path='' as $$
begin
  with removed as (
    delete from public.products p where p.trashed_at<=now()-interval '720 hours'
      and not exists(select from public.order_items i where i.product_id=p.id)
    returning photo_path,angle_paths
  )
  insert into public.expired_photos(path)
    select unnest(array_remove(array_prepend(photo_path,angle_paths),null)) from removed
    on conflict do nothing;
  return query select q.path from public.expired_photos q
    where not exists(select from public.products p where p.photo_path=q.path or q.path=any(p.angle_paths))
    order by q.path limit 500;
end;
$$;
revoke all on function public.expire_trash() from public,anon,authenticated;
do $$
begin
  if exists(select from pg_roles where rolname='service_role') then
    grant execute on function public.expire_trash() to service_role;
    grant select,delete on public.expired_photos to service_role;
  end if;
end;
$$;
commit;
