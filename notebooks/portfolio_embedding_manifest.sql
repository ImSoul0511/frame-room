-- Run with a trusted read connection on a database that has the curation schema.
-- Export the single JSON value as manifest.json. This query includes visible user uploads and imported photos.
with eligible_images as (
  select i.id as image_id, i.storage_path, i.stored_sha256 as content_sha256,
         i.content_sha256 as legacy_source_sha256,
         i.caption, p.genre, coalesce(p.photographer_id, p.studio_id) as provider_id,
         coalesce(assigned.tags, '[]'::jsonb) as tags
  from public.portfolio_images i
  join public.portfolios p on p.id = i.portfolio_id
  left join private.portfolio_image_imports src on src.image_id=i.id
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
      and t.category is distinct from 'genre'
  ) assigned
  where p.status = 'published'
    and i.stored_sha256 is not null
    -- Incremental exports retain existing compatible vectors, including legacy imports.
    and not exists (
      select 1 from public.image_embeddings v
      where v.image_id=i.id and v.source_sha256 in (i.stored_sha256,i.content_sha256)
        and v.model='google/siglip2-base-patch16-224@75de2d55ec2d0b4efc50b3e9ad70dba96a7b2fa2:siglip2-rgb-exif-l2-v1'
    )
    and p.deleted_at is null
    and not i.is_hidden
    and ((ph.id is not null and not ph.is_hidden)
      or (st.id is not null and not st.is_hidden and st.deleted_at is null))
    and not exists (
      select 1
      from public.dataset_image_rejections r
      where r.fingerprint in (
        'sha256:' || i.content_sha256,
        'sha256:' || i.stored_sha256,
        'pixel:' || substring(src.dataset_key from '^crawl:v1:([a-f0-9]{64})$'),
        'pixel:' || (src.import_metadata ->> 'pixel_sha256')
      )
    )
)
select coalesce(jsonb_agg(to_jsonb(e) order by e.image_id), '[]'::jsonb) as manifest
from eligible_images e;
