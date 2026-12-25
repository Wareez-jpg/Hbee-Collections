begin;

-- Keep draft and live copies independent. Only the published projection is public.
create table public.content_pages (
  slug text primary key check(slug in ('about','contact','faq','care','size')),
  revision uuid not null default gen_random_uuid(),
  draft jsonb not null,
  published jsonb
);
alter table public.content_pages enable row level security;
revoke all on public.content_pages from public,anon,authenticated;
grant select on public.content_pages to authenticated;
create policy owner_reads_pages on public.content_pages for select to authenticated
  using ((select public.my_staff_role())='owner');

-- Editable starter drafts. Publishing is always an explicit Owner decision.
insert into public.content_pages(slug,draft) values
('about','{"title":"About us","intro":"Explore our gold and silver jewellery, from everyday pieces to gifts for special occasions.","sections":[{"heading":"Choosing a piece","text":"Browse by collection or use the jewellery finder to narrow your choices. Contact us for help with a particular piece."}]}'),
('contact','{"title":"Contact us","intro":"Have a question about a piece? Include its name and the size or finish you are looking for when you get in touch.","sections":[]}'),
('faq','{"title":"Frequently asked questions","intro":"","sections":[{"heading":"How can I check availability?","text":"Send us the name of the piece so we can confirm current availability."},{"heading":"How do I track an order?","text":"Open the private tracking link shown after checkout. Keep the link and order reference private."}]}'),
('care','{"title":"Jewellery care","intro":"Keep each piece separate in a soft pouch to protect its finish.","sections":[{"heading":"Gold","text":"Wipe gently with a soft, dry cloth after wear. Remove jewellery before swimming or using cleaning products."},{"heading":"Silver","text":"Keep silver dry and store it in a closed pouch. Ask about the finish before using a polish, especially for plated or stone-set pieces."}]}'),
('size','{"title":"Size guide","intro":"Measure in millimetres and confirm the fit with us before ordering.","sections":[{"heading":"Rings","text":"Measure the inside diameter of a ring that fits the same finger. Measure across the centre without including the metal edges."},{"heading":"Bracelets","text":"Wrap a flexible tape around the wrist where you wear your bracelet. Share the measurement and whether you prefer a close or loose fit."},{"heading":"Necklaces","text":"Drape a string at your preferred length. Lay it flat and measure from end to end, allowing for the clasp."}]}');

create function public.store_pages() returns jsonb
language sql stable security definer set search_path='' as $$
  select coalesce(jsonb_object_agg(slug,published),'{}'::jsonb)
    from public.content_pages where published is not null
$$;
revoke all on function public.store_pages() from public;
grant execute on function public.store_pages() to anon,authenticated;

create function public.edit_content(page_slug text,expected uuid,operation text,document jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare result public.content_pages;
begin
  if public.my_staff_role() is distinct from 'owner' then raise insufficient_privilege; end if;
  if operation is null or operation not in ('draft','publish','hide') then raise invalid_parameter_value; end if;
  if operation <> 'hide' then
    if jsonb_typeof(document) is distinct from 'object'
      or jsonb_typeof(document->'title') is distinct from 'string'
      or jsonb_typeof(document->'intro') is distinct from 'string'
      or jsonb_typeof(document->'sections') is distinct from 'array'
      or document - array['title','intro','sections'] <> '{}'::jsonb
      or length(document->>'title') > 80 or (document->>'title') !~ '[^[:space:]]'
      or length(document->>'intro') > 1000 or jsonb_array_length(document->'sections') > 12
      then raise invalid_parameter_value; end if;
    if exists(select from jsonb_array_elements(document->'sections') s where
      jsonb_typeof(s->'heading') is distinct from 'string' or jsonb_typeof(s->'text') is distinct from 'string'
      or s - array['heading','text'] <> '{}'::jsonb
      or length(s->>'heading') > 120 or length(s->>'text') > 1000
      or (s->>'heading') !~ '[^[:space:]]' or (s->>'text') !~ '[^[:space:]]')
      or (page_slug <> 'contact' and jsonb_array_length(document->'sections')=0
          and (document->>'intro') !~ '[^[:space:]]')
      then raise invalid_parameter_value; end if;
  end if;
  update public.content_pages set revision=gen_random_uuid(),
    draft=case when operation='hide' then draft else document end,
    published=case operation when 'publish' then document when 'hide' then null else published end
    where slug=page_slug and revision=expected returning * into result;
  if not found then raise exception 'Page changed' using errcode='40001'; end if;
  return to_jsonb(result);
end $$;
revoke all on function public.edit_content(text,uuid,text,jsonb) from public,anon;
grant execute on function public.edit_content(text,uuid,text,jsonb) to authenticated;
commit;
