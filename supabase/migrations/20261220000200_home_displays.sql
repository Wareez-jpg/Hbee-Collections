begin;
alter table public.products add column first_published_at timestamptz;
create function public.record_first_publication() returns trigger
language plpgsql set search_path='' as $$
begin
  if tg_op='UPDATE' then
    new.first_published_at := old.first_published_at;
    if old.published then
      new.first_published_at := coalesce(old.first_published_at,old.created_at);
    end if;
  else
    new.first_published_at := null;
  end if;
  if new.published and new.first_published_at is null then
    new.first_published_at := now();
  end if;
  return new;
end;
$$;
create trigger record_first_publication before insert or update on public.products
for each row execute function public.record_first_publication();

create table public.home_displays (
  id int primary key check(id=1),
  revision uuid not null default gen_random_uuid(),
  featured uuid[] not null default '{}' check(cardinality(featured)<=12),
  arrivals int not null default 4 check(arrivals in (0,4,8,12)),
  banners jsonb not null default '[]' check(jsonb_array_length(banners)<=6 and octet_length(banners::text)<=12000)
);
insert into public.home_displays(id) values (1);
alter table public.home_displays enable row level security;
revoke all on public.home_displays from public,anon,authenticated;
grant select,update on public.home_displays to authenticated;
create policy manage_displays on public.home_displays for all to authenticated
using(exists(select 1 from public.product_admins where user_id=(select auth.uid())));

-- Never expose disabled or future promotions in the public response.
create function public.shop_display() returns jsonb
language sql stable security definer set search_path='' as $$
  select jsonb_build_object('featured',array(
    select p.id from unnest(featured) with ordinality as pick(piece,rank)
    join public.products p on p.id=pick.piece
    where p.published and not p.archived and not p.demo and p.stock>0 order by pick.rank
  ),'arrivals',arrivals,'banners',
    coalesce((select jsonb_agg(b order by position)
      from jsonb_array_elements(banners) with ordinality as entry(b,position)
      where b->'enabled'='true'::jsonb
        and coalesce(b->>'start','')<=local_time
        and (coalesce(b->>'end','')='' or b->>'end'>local_time)), '[]'::jsonb))
  from public.home_displays cross join
    (select to_char(now() at time zone 'Africa/Lagos','YYYY-MM-DD"T"HH24:MI') local_time) clock
  where id=1
$$;
revoke all on function public.shop_display() from public;
grant execute on function public.shop_display() to anon,authenticated;

-- Keep archive-only RLS and order foreign keys. A rejected deletion rolls back both steps.
create function public.remove_product(piece uuid, expected_revision integer) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare removed jsonb;
begin
  update public.products set archived=true,published=false
    where id=piece and revision=expected_revision and not demo;
  if not found then raise exception 'Product changed or unavailable' using errcode='P0002'; end if;
  delete from public.products where id=piece and archived
    returning jsonb_build_object('photo_path',photo_path,'angle_paths',angle_paths) into strict removed;
  update public.home_displays set featured=array_remove(featured,piece),revision=gen_random_uuid()
    where piece=any(featured);
  return removed;
end;
$$;
revoke all on function public.remove_product(uuid,integer) from public;
grant execute on function public.remove_product(uuid,integer) to authenticated;
commit;
