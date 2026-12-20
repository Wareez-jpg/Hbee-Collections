begin;
alter table public.products drop constraint products_collection_category;
alter table public.products add constraint products_collection_category check (
  (collection='' and category in ('Necklaces','Earrings','Bracelets','Rings','Pendants'))
  or (collection='18k' and category in ('Necklaces','Earrings','Bracelets/Handchains','Simple Set','Full Party Set','Bangles','Chic Rings','Men’s Rings','Anklets','Pendants','Rings'))
  or (collection='21k-22k' and category in ('Necklaces','Earrings','Bracelets','Rings','Legchain','Simple Set','Full Party Set','Pendants'))
  or (collection='24k' and category in ('AURIZ Gold Bars','PAMP Gold Bars'))
  or (category='Uncategorised' and collection='' and not published)
  or (collection='silver' and category in ('Necklaces','Earrings','Bracelets','Rings','Pendants','Anklets','Bangles'))
);

-- Public storefront fields only. Never store private notification addresses or keys here.
create table public.business_settings (
  id integer primary key check(id=1),
  revision uuid not null default gen_random_uuid(),
  name text not null check(length(trim(name)) between 1 and 80),
  caption text not null check(length(trim(caption)) between 1 and 100),
  description text not null default '' check(length(description)<=400),
  phone text not null check(phone ~ '^[+][1-9][0-9]{6,14}$'),
  chat text not null check(chat ~ '^[+][1-9][0-9]{6,14}$'),
  handle text not null check(handle ~ '^[a-zA-Z0-9_][a-zA-Z0-9_.]{0,29}$'),
  email text not null default '' check(length(email)<=254 and (email='' or email ~ '^[a-zA-Z0-9_.+%-]+@[a-zA-Z0-9.-]+[.][a-zA-Z]{2,}$')),
  hours text not null default '' check(length(hours)<=150),
  location text not null default '' check(length(location)<=150),
  threshold integer not null default 2 check(threshold between 1 and 999)
);
insert into public.business_settings(id,name,caption,phone,chat,handle)
values (1,'Hbee Collections','Hub of affordable luxury gold and silver jewellery','+2348136729146','+2348136729146','hbeecollections');
alter table public.business_settings enable row level security;
revoke all on public.business_settings from public,anon,authenticated;
grant select on public.business_settings to anon,authenticated;
grant update on public.business_settings to authenticated;
create policy read_settings on public.business_settings for select to anon,authenticated using(true);
create policy edit_settings on public.business_settings for update to authenticated
  using(exists(select 1 from public.product_admins where user_id=(select auth.uid())));
commit;
