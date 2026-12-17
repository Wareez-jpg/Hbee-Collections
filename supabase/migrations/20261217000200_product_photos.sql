begin;
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
  values ('product-photos','product-photos',false,5242880,array['image/jpeg']);

create policy published_product_photos on storage.objects for select to anon,authenticated
  using (bucket_id='product-photos' and exists (
    select 1 from public.products p where p.published and p.stock>0 and p.photo_path=storage.objects.name
  ));

-- Upload to a new random filename for each replacement. No overwrite permission.
create policy admin_photo_upload on storage.objects for insert to authenticated
  with check (bucket_id='product-photos' and name ~ '^[0-9a-f-]{36}[.]jpg$'
    and exists(select 1 from public.product_admins where user_id=(select auth.uid())));
create policy admin_photo_read on storage.objects for select to authenticated
  using (bucket_id='product-photos'
    and exists(select 1 from public.product_admins where user_id=(select auth.uid())));
create policy admin_photo_cleanup on storage.objects for delete to authenticated
  using (bucket_id='product-photos'
    and exists(select 1 from public.product_admins where user_id=(select auth.uid()))
    and not exists(select 1 from public.products p where p.photo_path=storage.objects.name));
commit;
