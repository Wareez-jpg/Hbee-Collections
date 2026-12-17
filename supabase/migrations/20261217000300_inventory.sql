begin;
alter table public.products add column archived boolean not null default false;
alter table public.products add column sold_out boolean not null default false;
alter table public.products add constraint archived_hidden check (not archived or not published);

-- Keep stock-only updates safe even if a client forgets to unpublish.
create function public.hide_unavailable_product() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.sold_out := false;
  if tg_op = 'UPDATE' and new.stock = 0 and not new.archived then
    new.sold_out := old.published or old.sold_out;
  end if;
  if new.stock = 0 or new.archived then
    new.published := false;
  end if;
  return new;
end;
$$;
create trigger hide_unavailable before insert or update on public.products
for each row execute function public.hide_unavailable_product();

-- The existing admin policy must also pass. Future order items must
-- reference products(id) ON DELETE RESTRICT to retain purchased items.
grant delete on public.products to authenticated;
create policy delete_archived_only on public.products as restrictive
  for delete to authenticated using (archived);
commit;
