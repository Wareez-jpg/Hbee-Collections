-- Empty development project only. Membership is managed by the database owner.
begin;
create table public.product_admins (
  user_id uuid primary key references auth.users(id) on delete cascade
);
alter table public.product_admins enable row level security;
revoke all on public.product_admins from public, anon, authenticated;
grant select on public.product_admins to authenticated;
create policy own_membership on public.product_admins for select to authenticated
  using (user_id = (select auth.uid()));

create table public.products (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) between 1 and 100),
  category text not null check (category in ('Necklaces','Bracelets','Earrings','Rings')),
  description text not null default '' check (length(description)<=1500),
  price numeric(12,2) check(price > 0 and price <> 'NaN'),
  stock integer not null default 0 check(stock>=0),
  photo_path text unique check(photo_path ~ '^[0-9a-f-]{36}[.]jpg$'),
  published boolean not null default false,
  created_at timestamptz not null default now(),
  check(not published or (photo_path is not null and stock>0))
);
alter table public.products enable row level security;
revoke all on public.products from public, anon, authenticated;
grant select on public.products to anon, authenticated;
grant insert, update on public.products to authenticated;

create policy shop_reads on public.products for select to anon, authenticated
  using (published and stock>0);
create policy admin_products on public.products for all to authenticated
  using (exists(select 1 from public.product_admins where user_id = (select auth.uid())))
  with check (exists(select 1 from public.product_admins where user_id = (select auth.uid())));

-- These are drafts only. Nothing is for sale.
insert into public.products(name, category, description) values
  ('Demo Pendant','Necklaces','Test piece for practising photo uploads.'),
  ('Demo Hoops','Earrings','Test piece for practising product edits.');
commit;
