begin;
alter table public.business_settings
  add column headline text not null default '' check(length(headline)<=70),
  add column images jsonb not null default '{}' check(jsonb_typeof(images)='object' and length(images::text)<1500);

-- Preserve existing artwork as editable initial selections only.
update public.business_settings set headline='Jewellery for everyone.',
  images=jsonb_build_object('cover','/hero.png','samples','/samples.png') ||
    case when name='Hbee Collections' then
      '{"logo":"/hbee-wordmark.svg","icon":"/hbee-icon.svg","share":"/hbee-collections.png"}'::jsonb
    else '{}'::jsonb end;

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('branding','branding',true,5000000,array['image/png','image/jpeg','image/webp']);
create policy brand_read on storage.objects for select to anon,authenticated using(bucket_id='branding');
create policy brand_upload on storage.objects for insert to authenticated with check(
  bucket_id='branding' and name ~ '^[a-f0-9-]{36}[.](png|jpg|webp)$' and
  exists(select 1 from public.product_admins where user_id=(select auth.uid())));
create policy brand_remove on storage.objects for delete to authenticated using(
  bucket_id='branding' and exists(select 1 from public.product_admins where user_id=(select auth.uid()))
  and not exists(select 1 from public.business_settings where images::text like '%'||storage.objects.name||'%'));
commit;
