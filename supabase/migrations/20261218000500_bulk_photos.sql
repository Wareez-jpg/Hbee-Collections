begin;
-- Existing products retain their identifiers and values. Defaults apply only to future inserts.
alter table public.products
  add column product_code text unique check(product_code ~ '^HB-[A-F0-9]{12}$'),
  add column angle_paths text[] not null default '{}',
  add column weight_g numeric,
  add column weight_basis text not null default '',
  add column length_value numeric,
  add column length_unit text not null default '';
alter table public.products alter column product_code set default
  'HB-' || upper(left(replace(gen_random_uuid()::text,'-',''),12));

alter table public.products drop constraint products_collection_category;
alter table public.products add constraint products_collection_category check (
  (collection='' and category in ('Necklaces','Earrings','Bracelets','Rings','Pendants'))
  or (collection='18k' and category in ('Necklaces','Earrings','Bracelets/Handchains','Simple Set','Full Party Set','Bangles','Chic Rings','Men’s Rings','Anklets','Pendants','Rings'))
  or (collection='21k-22k' and category in ('Necklaces','Earrings','Bracelets','Rings','Legchain','Simple Set','Full Party Set','Pendants'))
  or (collection='24k' and category in ('AURIZ Gold Bars','PAMP Gold Bars'))
  or (category='Uncategorised' and collection='' and not published)
);
alter table public.products add constraint valid_angles check (
  cardinality(angle_paths)<=19 and array_position(angle_paths,null) is null
  and (cardinality(angle_paths)=0 or
    (photo_path is not null and not (photo_path=any(angle_paths))
      and array_to_string(angle_paths,',') ~ '^[a-f0-9-]{36}[.]jpg(,[a-f0-9-]{36}[.]jpg)*$'))
);
alter table public.products add constraint product_sizes check (
  (weight_g is null and weight_basis='' or
   weight_g is not null and weight_g>0 and weight_g<100000 and
    ((category='Earrings' and (weight_basis in ('each','pair') or (not published and weight_basis='')))
     or (category in ('Rings','Chic Rings','Men’s Rings','Pendants') and weight_basis='')))
  and (length_value is null and length_unit='' or
    length_value is not null and length_value>0 and length_value<100000 and category='Necklaces'
    and (length_unit in ('cm','in','mm') or (not published and length_unit='')))
);
create policy published_product_angles on storage.objects for select to anon,authenticated
  using (bucket_id='product-photos' and exists (
    select 1 from public.products p where p.published and p.stock>0 and not p.demo
      and storage.objects.name=any(p.angle_paths)));
alter policy admin_photo_cleanup on storage.objects using (
  bucket_id='product-photos'
  and exists(select 1 from public.product_admins where user_id=(select auth.uid()))
  and not exists(select 1 from public.products p
    where p.photo_path=storage.objects.name or storage.objects.name=any(p.angle_paths)));
commit;
