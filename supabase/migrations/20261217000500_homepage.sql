begin;
-- Preserve existing practice records, but keep them out of the shop.
alter table public.products add column demo boolean not null default false;
update public.products set demo=true, published=false where
  name ~* '^demo([[:space:]]|$)' or description like 'Test piece for practising%';
alter policy shop_reads on public.products using (published and stock>0 and not demo);
alter table public.products add constraint hide_practice_items check (not demo or not published);

create table public.homepage (
  id integer primary key check (id=1),
  revision uuid not null default gen_random_uuid(),
  slides text[] not null check (cardinality(slides) between 1 and 10 and
    array_position(slides,null) is null and
    array_to_string(slides,',') ~ '^(cover|coin|wave|links|hoops|[0-9a-f-]{36}[.]jpg)(,(cover|coin|wave|links|hoops|[0-9a-f-]{36}[.]jpg))*$')
);
insert into public.homepage(id,slides) values (1,array['cover','coin','wave','links','hoops']);
alter table public.homepage enable row level security;
revoke all on public.homepage from public,anon,authenticated;
grant select on public.homepage to anon,authenticated;
grant update(slides,revision) on public.homepage to authenticated;
create policy read_homepage on public.homepage for select to anon,authenticated using(true);
create policy edit_homepage on public.homepage for update to authenticated
  using(exists(select 1 from public.product_admins where user_id=(select auth.uid())))
  with check(exists(select 1 from public.product_admins where user_id=(select auth.uid())));

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
  values ('hero-photos','hero-photos',false,5242880,array['image/jpeg']);
create policy current_slides on storage.objects for select to anon,authenticated
  using(bucket_id='hero-photos' and exists(
    select 1 from public.homepage where storage.objects.name=any(slides)));
create policy owner_slide_read on storage.objects for select to authenticated
  using(bucket_id='hero-photos' and exists(select 1 from public.product_admins where user_id=(select auth.uid())));
create policy owner_slide_upload on storage.objects for insert to authenticated
  with check(bucket_id='hero-photos' and name ~ '^[0-9a-f-]{36}[.]jpg$'
    and exists(select 1 from public.product_admins where user_id=(select auth.uid())));
create policy owner_slide_cleanup on storage.objects for delete to authenticated
  using(bucket_id='hero-photos' and exists(select 1 from public.product_admins where user_id=(select auth.uid()))
    and not exists(select 1 from public.homepage where storage.objects.name=any(slides)));
commit;
