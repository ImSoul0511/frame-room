-- Only objects explicitly staged by this API are eligible for expiry.
create table private.pending_portfolio_uploads (
  storage_path text primary key,
  created_at timestamptz not null default now()
);
create index pending_portfolio_uploads_created on private.pending_portfolio_uploads(created_at);
revoke all on private.pending_portfolio_uploads from public, anon, authenticated;
grant select, insert, delete, update on private.pending_portfolio_uploads to service_role;

-- The legacy import created these columns out of band on the hosted database.
alter table public.portfolio_images
  add column if not exists content_sha256 text,
  add column if not exists dataset_key text,
  add column if not exists import_metadata jsonb not null default '{}'::jsonb,
  -- Imported content hashes may describe pre-conversion bytes and are globally unique.
  add column if not exists stored_sha256 text check (stored_sha256 ~ '^[a-f0-9]{64}$'),
  add column if not exists visual_edges bit(64),
  add column if not exists visual_colors text check (length(visual_colors)=432);
alter table public.tags
  add column if not exists name_vi text,
  add column if not exists aliases text[] not null default '{}',
  add column if not exists category text;
create index if not exists portfolio_images_visible_stored_hash on public.portfolio_images(stored_sha256)
  where not is_hidden;

create or replace function public.search_portfolio_photos(
  keyword text, query_embedding extensions.vector(768), embedding_model text,
  genre_filter text, city_names text[], tag_slugs text[],
  photographer_filter uuid, studio_filter uuid, order_by text, page_limit integer, page_offset integer
) returns table (
  id uuid, portfolio_id uuid, width integer, height integer, caption text,
  storage_path text, owner_name text, tags jsonb
)
language sql stable security definer set search_path = '' as $$
  with eligible as materialized (
    select pi.id, pi.portfolio_id, pi.width, pi.height, pi.caption, pi.storage_path,
           pi.created_at, coalesce(pi.content_sha256, pi.stored_sha256) as content_sha256, pf.title, pf.description, pf.genre::text as genre,
           coalesce(ph.display_name, st.name) as owner_name
    from public.portfolio_images pi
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
      and not exists (
        select 1 from public.dataset_image_rejections r
        where r.fingerprint in (
          'sha256:' || pi.content_sha256,
          'sha256:' || pi.stored_sha256,
          'pixel:' || substring(pi.dataset_key from '^crawl:v1:([a-f0-9]{64})$'),
          'pixel:' || (pi.import_metadata->>'pixel_sha256')
        )
      )
      and (coalesce(cardinality(tag_slugs), 0) = 0 or exists (
        select 1 from public.image_tags it join public.tags t on t.id = it.tag_id
        where it.portfolio_image_id = pi.id and t.slug = any(tag_slugs)
          and t.is_active
      ))
  ), search_phrase as (
    select trim(private.photo_search_text(left(keyword, 120))) as phrase
  ), terms as (
    select distinct term
    from search_phrase, regexp_split_to_table(phrase, ' +') as term
    where term <> ''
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
    select e.id, concat_ws(' ', private.photo_search_text(e.caption), a.title_text) as caption_text,
      concat_ws(' ', a.words, tags.words) as words
    from eligible e join albums a on a.portfolio_id=e.portfolio_id
    left join tag_words tags on tags.portfolio_image_id=e.id
  ), lexical as (
    select d.id, row_number() over (order by
      (strpos(d.caption_text, phrase) > 0)::int * 2 + sum(
      (strpos(' ' || d.words || ' ', ' ' || term || ' ') > 0)::int * 2
      + (strpos(' ' || d.caption_text || ' ', ' ' || term || ' ') > 0)::int
    ) desc, d.id) as rank
    from documents d cross join terms cross join search_phrase
    group by d.id, d.caption_text, phrase
    having strpos(d.caption_text, phrase) > 0
      or bool_or(strpos(' ' || d.words || ' ', ' ' || term || ' ') > 0
      or strpos(' ' || d.caption_text || ' ', ' ' || term || ' ') > 0)
  ), semantic as (
    select e.id, row_number() over (
      order by v.embedding operator(extensions.<=>) query_embedding, e.id
    ) as rank
    from eligible e join public.image_embeddings v on v.image_id = e.id
    where query_embedding is not null and v.model = embedding_model
      and v.source_sha256 is not distinct from e.content_sha256
    order by rank limit 200
  ), matched as (
    select coalesce(l.id, s.id) as id,
      coalesce(1.0 / (60 + l.rank), 0) + coalesce(1.0 / (60 + s.rank), 0) as relevance
    from lexical l full join semantic s on s.id = l.id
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

grant execute on function private.photo_search_text(text) to anon, authenticated, service_role;
create or replace function public.search_provider_names(keyword text)
returns setof public.providers language sql stable security invoker set search_path = '' as $$
  select p.* from public.providers p
  where length(trim(keyword)) between 1 and 320
    and (strpos(private.photo_search_text(p.display_name), private.photo_search_text(keyword)) > 0
      or (p.type='photographer' and exists (
        select 1 from public.photographers ph join public.profiles pr on pr.id=ph.user_id
        where ph.id=p.id and (strpos(lower(pr.user_name), lower(keyword)) > 0
          or strpos(private.photo_search_text(pr.display_name), private.photo_search_text(keyword)) > 0)
      )));
$$;
revoke all on function public.search_provider_names(text) from public;
grant execute on function public.search_provider_names(text) to anon, authenticated, service_role;
