-- Retire Dataset Studio. Keep user-facing photos, source file hashes, tags,
-- embeddings and image rejection history in place. Preserve all import fields.
begin;
set local lock_timeout = '3s';
create schema crawler_archive;
revoke all on schema crawler_archive from public, anon, authenticated, service_role;

-- These columns existed only on the original hosted project. Reading through
-- JSON also supports clean installs built entirely from the migration history.
create table crawler_archive.photographers (
  id uuid primary key, dataset_key text unique, dataset_sort_order integer
);
create table crawler_archive.portfolios (
  id uuid primary key, dataset_key text unique
);
create table private.portfolio_image_imports (
  image_id uuid primary key,
  dataset_key text unique,
  suggested_genre text,
  label_status text,
  import_metadata jsonb,
  collected_at timestamptz
);
revoke all on private.portfolio_image_imports from public, anon, authenticated, service_role;

-- Keep a reversible record of manually reviewed demo duplicates.
create table crawler_archive.duplicate_review (
  hidden_id uuid primary key,
  retained_id uuid not null unique,
  hidden_digest text not null,
  retained_digest text not null,
  previous_updated_at timestamptz not null,
  hidden_at timestamptz not null,
  check (hidden_id <> retained_id)
);

-- No concurrent uploads or metadata changes between the snapshot and removal.
lock table public.photographers, public.portfolios, public.portfolio_images in share row exclusive mode;
insert into crawler_archive.photographers
select ph.id, to_jsonb(ph)->>'dataset_key', (to_jsonb(ph)->>'dataset_sort_order')::integer
from public.photographers ph
where to_jsonb(ph)->>'dataset_key' is not null
   or coalesce((to_jsonb(ph)->>'dataset_sort_order')::integer,0) <> 0;
insert into crawler_archive.portfolios
select p.id, to_jsonb(p)->>'dataset_key' from public.portfolios p
where to_jsonb(p)->>'dataset_key' is not null;
insert into private.portfolio_image_imports
select i.id, i.dataset_key, i.suggested_genre, to_jsonb(i)->>'label_status', i.import_metadata, i.collected_at
from public.portfolio_images i
where i.dataset_key is not null or i.suggested_genre is not null or i.collected_at is not null
   or i.import_metadata <> '{}'::jsonb or coalesce(to_jsonb(i)->>'label_status','unlabeled') <> 'unlabeled';

do $verify$
begin
  if exists (
    select 1 from public.portfolio_images i
    left join private.portfolio_image_imports a on a.image_id=i.id
    where (i.dataset_key, i.suggested_genre, coalesce(to_jsonb(i)->>'label_status','unlabeled'), i.import_metadata, i.collected_at)
      is distinct from (a.dataset_key, a.suggested_genre, coalesce(a.label_status,'unlabeled'), coalesce(a.import_metadata,'{}'::jsonb), a.collected_at)
  ) or exists (
    select 1 from public.photographers ph left join crawler_archive.photographers a using(id)
    where (to_jsonb(ph)->>'dataset_key', coalesce((to_jsonb(ph)->>'dataset_sort_order')::integer,0))
      is distinct from (a.dataset_key, coalesce(a.dataset_sort_order,0))
  ) or exists (
    select 1 from public.portfolios p left join crawler_archive.portfolios a using(id)
    where to_jsonb(p)->>'dataset_key' is distinct from a.dataset_key
  ) then raise exception 'Crawler archive mismatch'; end if;
end;
$verify$;

-- Preserve the original tables, indexes, permissions and function bodies for
-- recovery. Their old RPCs are no longer part of the public schema.
alter table if exists public.dataset_studio_sets set schema crawler_archive;
alter table if exists public.dataset_studio_set_images set schema crawler_archive;
drop trigger if exists reject_deleted_dataset_image on public.portfolio_images;
do $archive$
declare
  signature text;
begin
  foreach signature in array array[
    'dataset_studio_apply(text,jsonb)', 'dataset_studio_sets_apply(text,jsonb)',
    'dataset_studio_delete_images(uuid[])','dataset_image_intake_status(text[],text[])',
    'reject_deleted_dataset_image()'
  ] loop
    if to_regprocedure('public.' || signature) is not null then
      execute 'alter function public.' || signature || ' set schema crawler_archive';
    end if;
  end loop;
end;
$archive$;

-- Search keeps the two legacy pixel rejection checks via the private import row.
create or replace function public.search_portfolio_photos(
  keyword text, query_embedding extensions.vector(768), embedding_model text,
  genre_filter text, city_names text[], tag_slugs text[],
  photographer_filter uuid, studio_filter uuid, order_by text, page_limit integer, page_offset integer
) returns table (
  id uuid, portfolio_id uuid, width integer, height integer, caption text,
  storage_path text, owner_name text, tags jsonb
)
language sql stable security definer set search_path = '' as $$
  with rejected as materialized (
    select fingerprint from public.dataset_image_rejections where fingerprint is not null
  ), eligible as materialized (
    select pi.id, pi.portfolio_id, pi.width, pi.height, pi.caption, pi.storage_path,
           pi.created_at, pi.content_sha256, pi.stored_sha256, pf.title, pf.description, pf.genre::text as genre,
           coalesce(ph.display_name, st.name) as owner_name
    from public.portfolio_images pi
    left join private.portfolio_image_imports src on src.image_id=pi.id
    join public.portfolios pf on pf.id = pi.portfolio_id
    left join public.photographers ph on ph.id = pf.photographer_id
    left join public.studios st on st.id = pf.studio_id
    where pf.status = 'published' and pf.deleted_at is null and not pi.is_hidden
      and ((ph.id is not null and not ph.is_hidden) or
        (st.id is not null and not st.is_hidden and st.deleted_at is null))
      and (genre_filter is null or pf.genre::text = genre_filter)
      and (city_names is null or lower(coalesce(ph.city, st.city)) = any(city_names))
      and (photographer_filter is null or pf.photographer_id = photographer_filter)
      and (studio_filter is null or pf.studio_id = studio_filter)
      and coalesce('sha256:' || pi.content_sha256,'') not in (select fingerprint from rejected)
      and coalesce('sha256:' || pi.stored_sha256,'') not in (select fingerprint from rejected)
      and coalesce('pixel:' || substring(src.dataset_key from '^crawl:v1:([a-f0-9]{64})$'),'') not in (select fingerprint from rejected)
      and coalesce('pixel:' || (src.import_metadata->>'pixel_sha256'),'') not in (select fingerprint from rejected)
      and (coalesce(cardinality(tag_slugs), 0) = 0 or pi.id in (
        select it.portfolio_image_id from public.image_tags it join public.tags t on t.id=it.tag_id
        where t.is_active and t.slug=any(tag_slugs)
        group by it.portfolio_image_id
        having count(distinct t.slug)=(select count(distinct slug) from unnest(tag_slugs) slug)
      ))
  ), search_phrase as (
    select trim(private.photo_search_text(left(keyword, 120))) as phrase
  ), terms as materialized (
    select phrase, array(
      select distinct word from unnest(string_to_array(replace(' ' || phrase || ' ', ' ban dem ', ' dem '), ' ')) word
      where word not in ('', 'chup', 'anh', 'hinh', 'buc', 'tam', 'photo', 'photos')
         -- After accent folding, “ánh sáng” still needs both words. “ảnh” alone is generic.
         or (word='anh' and strpos(' ' || phrase || ' ', ' anh sang ')>0)
    ) as required
    from search_phrase
  ), vocabulary as materialized (
    select t.id, private.photo_search_text(concat_ws(' ', t.name, t.slug, t.name_vi,
      array_to_string(t.aliases, ' '))) as words
    from public.tags t where t.is_active
  ), tag_words as (
    select it.portfolio_image_id, string_agg(t.words, ' ') as words
    from public.image_tags it join vocabulary t on t.id=it.tag_id
    join eligible e on e.id=it.portfolio_image_id
    group by it.portfolio_image_id
  ), albums as materialized (
    select e.portfolio_id, private.photo_search_text(e.title) as title_text,
      private.photo_search_text(concat_ws(' ', e.description, e.owner_name, e.genre,
        case e.genre when 'portrait' then 'chân dung' when 'fashion' then 'thời trang'
        when 'wedding' then 'cưới' when 'family' then 'gia đình' when 'product' then 'sản phẩm'
        when 'food' then 'ẩm thực món ăn' when 'event' then 'sự kiện' when 'cosplay' then 'hóa trang'
        when 'drink' then 'đồ uống' when 'yearbook' then 'kỷ yếu' when 'outdoor' then 'ngoại cảnh'
        when 'tet_holiday' then 'Tết' end)) as words
    from (select distinct portfolio_id, title, description, owner_name, genre from eligible) e
  ), documents as materialized (
    select e.id, e.content_sha256, e.stored_sha256, concat_ws(' ', private.photo_search_text(e.caption), a.title_text) as caption_text,
      concat_ws(' ', a.words, tags.words) as words
    from eligible e join albums a on a.portfolio_id=e.portfolio_id
    left join tag_words tags on tags.portfolio_image_id=e.id
  ), lexical as materialized (
    select d.id, d.content_sha256, d.stored_sha256,
      (strpos(' ' || d.caption_text || ' ', ' ' || t.phrase || ' ') > 0)::int * 3
      + (strpos(' ' || d.words || ' ', ' ' || t.phrase || ' ') > 0)::int * 2
      + (t.required <@ string_to_array(d.caption_text, ' '))::int as score
    from documents d cross join terms t
    where keyword <> '' and t.phrase <> ''
      and (case when cardinality(t.required)>0 then t.required
                else string_to_array(t.phrase, ' ') end)
          <@ string_to_array(d.caption_text || ' ' || d.words, ' ')
  ), matched as materialized (
    -- Visual similarity breaks ties. A vector must never bypass a word or filter.
    select l.id, l.score + coalesce((1 - (v.embedding operator(extensions.<=>) query_embedding)) * 0.4, 0) as relevance
    from lexical l
    left join public.image_embeddings v on query_embedding is not null and v.image_id=l.id
      and v.model=embedding_model and v.source_sha256 in (l.stored_sha256, l.content_sha256)
    union all
    select id, 0 from eligible where keyword=''
  ), page as materialized (
    select e.*, m.relevance from eligible e join matched m on m.id = e.id
    order by case when order_by = 'name' then e.caption end asc,
      case when order_by = 'oldest' then e.created_at end asc,
      case when order_by = 'newest' then e.created_at end desc,
      m.relevance desc, e.id
    limit least(greatest(coalesce(page_limit, 12), 1), 100)
    offset greatest(coalesce(page_offset, 0), 0)
  )
  select e.id, e.portfolio_id, e.width, e.height, e.caption, e.storage_path, e.owner_name,
    coalesce(tags.items, '[]'::jsonb)
  from page e
  cross join lateral (
    select jsonb_agg(jsonb_build_object('id', t.id, 'name', t.name, 'slug', t.slug,
      'kind', t.kind, 'nameVi', t.name_vi, 'category', t.category)
      order by t.kind, t.name) as items
    from public.image_tags it join public.tags t on t.id = it.tag_id
    where it.portfolio_image_id = e.id and t.is_active
  ) tags
  order by case when order_by = 'name' then e.caption end asc,
    case when order_by = 'oldest' then e.created_at end asc,
    case when order_by = 'newest' then e.created_at end desc,
    e.relevance desc, e.id;
$$;

alter table public.portfolio_images
  drop column dataset_key, drop column import_metadata, drop column suggested_genre,
  drop column if exists label_status, drop column collected_at;
alter table public.portfolios drop column if exists dataset_key;
alter table public.photographers drop column if exists dataset_key, drop column if exists dataset_sort_order;
notify pgrst, 'reload schema';
commit;
