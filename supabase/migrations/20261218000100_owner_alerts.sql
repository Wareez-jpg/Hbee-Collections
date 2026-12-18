begin;
-- One row per order, created in the same transaction. Only the server can mutate it.
create table public.owner_alerts (
  order_id uuid primary key references public.orders on delete restrict,
  state text not null default 'pending' check(state in ('pending','sending','accepted','failed','skipped')),
  attempts integer not null default 0,
  retry_at timestamptz not null default now(),
  first_attempt timestamptz,
  accepted_at timestamptz,
  provider_id text,
  failure text
);
alter table public.owner_alerts enable row level security;
revoke all on public.owner_alerts from public,anon,authenticated;
grant select on public.owner_alerts to authenticated;
create policy owner_alert_read on public.owner_alerts for select to authenticated
  using(exists(select from public.product_admins where user_id=(select auth.uid())));

create function public.queue_owner_alert() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  insert into public.owner_alerts(order_id) values(new.id);
  return new;
end;
$$;
revoke all on function public.queue_owner_alert() from public,anon,authenticated;
create trigger queue_owner_alert after insert on public.orders
  for each row execute function public.queue_owner_alert();
commit;
