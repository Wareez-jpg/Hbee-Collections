-- Existing pieces have no confirmed karat group.
begin;
alter table public.products add column collection text not null default '';
alter table public.products drop constraint products_category_check;
alter table public.products add constraint products_collection_category check (
    (collection = '' and category in ('Necklaces', 'Earrings', 'Bracelets', 'Rings'))
    or
    (collection = '18k' and category in ('Necklaces', 'Earrings', 'Bracelets/Handchains', 'Simple Set', 'Full Party Set', 'Bangles', 'Chic Rings', 'Men’s Rings', 'Anklets'))
    or     (collection = '21k-22k' and category in ('Necklaces', 'Earrings', 'Bracelets', 'Rings', 'Legchain', 'Simple Set', 'Full Party Set'))
    or     (collection = '24k' and category in ('AURIZ Gold Bars', 'PAMP Gold Bars'))
);
commit;
