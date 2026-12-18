begin;
alter table public.products add column finder_tags text[] not null default '{}'
  check (finder_tags <@ array['simple','bold','elegant','statement','gift','everyday','occasion','wedding','birthday','party','men','women','unisex']::text[]),
  add column purity text not null default ''
  check (purity='' or (collection='18k' and purity='18k')
    or (collection='21k-22k' and purity in ('21k','22k'))
    or (collection='24k' and purity='24k'));
commit;
