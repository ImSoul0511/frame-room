-- Run with a trusted read connection on a database that has the curation schema.
-- Export the single JSON value as manifest.json. This query reads the imported sample catalog.
with eligible_images as (
  select i.id as image_id, i.storage_path, i.content_sha256,
         i.caption, p.genre, coalesce(p.photographer_id, p.studio_id) as provider_id,
         assigned.tags
  from public.portfolio_images i
  join public.portfolios p on p.id = i.portfolio_id
  left join public.photographers ph on ph.id = p.photographer_id
  left join public.studios st on st.id = p.studio_id
  cross join lateral (
    select jsonb_agg(
      jsonb_build_object('slug', t.slug, 'name', t.name, 'name_vi', t.name_vi,
                         'category', t.category, 'is_active', t.is_active, 'aliases', t.aliases)
      order by t.slug
    ) as tags
    from public.image_tags it
    join public.tags t on t.id = it.tag_id
    where it.portfolio_image_id = i.id
      and t.is_active
      and lower(btrim(t.category)) <> 'genre'
  ) assigned
  where p.status = 'published'
    and p.deleted_at is null
    and not i.is_hidden
    and i.dataset_key is not null
    and p.dataset_key is not null
    and ((ph.id is not null and not ph.is_hidden)
      or (st.id is not null and not st.is_hidden and st.deleted_at is null))
    and jsonb_array_length(assigned.tags) >= 2
    and not exists (
      select 1
      from public.dataset_image_rejections r
      where r.fingerprint in (
        'sha256:' || i.content_sha256,
        'pixel:' || substring(i.dataset_key from '^crawl:v1:([a-f0-9]{64})$'),
        'pixel:' || (i.import_metadata ->> 'pixel_sha256')
      )
    )
)
select coalesce(jsonb_agg(to_jsonb(e) order by e.image_id), '[]'::jsonb) as manifest
from eligible_images e;
