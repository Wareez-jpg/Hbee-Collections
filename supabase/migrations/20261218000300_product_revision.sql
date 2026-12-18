begin;
alter table public.products add column revision integer not null default 0;
-- Include reservations, cancellations and other editors, even if the quantity later returns to its original value.
create function public.bump_product_revision() returns trigger
language plpgsql set search_path='' as $$
begin
  new.revision := old.revision + 1;
  return new;
end $$;
create trigger product_revision before update on public.products
for each row execute function public.bump_product_revision();
commit;
