-- Read only. Unmatched is a review queue, not permission to delete.
-- Match hidden and soft-deleted entries too. Live uploads can arrive before registration.
with paths as (
  select i.storage_path as path, 'main' as kind from public.portfolio_images i
  union all
  select regexp_replace(i.storage_path, '[.]webp$', '_thumb.webp'), 'thumbnail'
  from public.portfolio_images i where i.storage_path like '%.webp'
), staged as (
  select storage_path as path from private.pending_portfolio_uploads
  union all
  select regexp_replace(storage_path, '[.]webp$', '_thumb.webp') from private.pending_portfolio_uploads
), objects as (
  select name,metadata->>'mimetype' as mime,created_at,updated_at
  from storage.objects where bucket_id='portfolio-images'
)
select coalesce(o.name,p.path) as path, o.mime, o.updated_at,
  case when o.name is null then 'missing_' || p.kind
       when p.path is not null then p.kind
       when exists(select 1 from staged s where s.path=o.name) then 'staged'
       when greatest(o.created_at,o.updated_at) >= now()-interval '7 days' then 'recent'
       else 'unmatched' end as relation,
  o.mime='image/webp' and o.name not like '%.webp' as extension_mismatch
from objects o full join paths p on p.path=o.name
order by relation,path;