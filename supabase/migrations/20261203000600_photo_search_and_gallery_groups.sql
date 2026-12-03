alter table public.image_embeddings add column if not exists source_sha256 text
  check (source_sha256 ~ '^[a-f0-9]{64}$');
alter table public.gallery_images add column if not exists similarity_group_key text;

create table if not exists public.dataset_image_rejections (
  fingerprint text primary key check (fingerprint ~ '^(pixel|sha256):[a-f0-9]{64}$'),
  reason text not null default 'deleted' check (reason in ('deleted', 'legacy_orphan'))
);
alter table public.dataset_image_rejections enable row level security;
revoke all on public.dataset_image_rejections from public, anon, authenticated;
grant select on public.dataset_image_rejections to service_role;

create table private.gallery_group_jobs (
  gallery_id uuid not null references public.galleries(id) on delete cascade,
  proof_round integer not null check (proof_round > 0),
  revision bigint not null default 1,
  status text not null default 'pending' check (status in ('pending', 'running', 'ready', 'failed')),
  attempts integer not null default 0,
  run_after timestamptz not null default now(),
  lease_until timestamptz,
  primary key (gallery_id, proof_round)
);

create index gallery_group_jobs_due on private.gallery_group_jobs (run_after, gallery_id, proof_round)
  where status in ('pending', 'running');

revoke all on private.gallery_group_jobs from public, anon, authenticated;

create function private.enqueue_gallery_groups(target_gallery uuid, target_round integer)
returns void language sql set search_path = '' as $$
  insert into private.gallery_group_jobs as j (gallery_id, proof_round, run_after)
  values (target_gallery, target_round, now() + interval '4 seconds')
  on conflict (gallery_id, proof_round) do update
  set revision = j.revision + 1, status = 'pending', attempts = 0,
      run_after = excluded.run_after, lease_until = null;
$$;
revoke all on function private.enqueue_gallery_groups(uuid, integer) from public, anon, authenticated;

create function private.queue_gallery_image_change()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op in ('DELETE', 'UPDATE') and exists (
    select 1 from public.galleries where id = old.gallery_id
  ) then
    perform private.enqueue_gallery_groups(old.gallery_id, old.proof_round);
  end if;
  if tg_op = 'INSERT' or (tg_op = 'UPDATE' and
    (new.gallery_id, new.proof_round) is distinct from (old.gallery_id, old.proof_round)) then
    perform private.enqueue_gallery_groups(new.gallery_id, new.proof_round);
  end if;
  return null;
end;
$$;
revoke all on function private.queue_gallery_image_change() from public, anon, authenticated;

create trigger queue_gallery_image_change
after insert or delete or update of gallery_id, proof_round, storage_path on public.gallery_images
for each row execute function private.queue_gallery_image_change();

insert into private.gallery_group_jobs (gallery_id, proof_round)
select distinct gallery_id, proof_round from public.gallery_images
on conflict do nothing;

create function private.photo_search_text(value text)
returns text language sql immutable parallel safe set search_path = '' as $$
  select regexp_replace(translate(lower(normalize(coalesce(value, ''))),
    'àáảãạăằắẳẵặâầấẩẫậèéẻẽẹêềếểễệìíỉĩịòóỏõọôồốổỗộơờớởỡợùúủũụưừứửữựỳýỷỹỵđ',
    'aaaaaaaaaaaaaaaaaeeeeeeeeeeeiiiiiooooooooooooooooouuuuuuuuuuuyyyyyd'),
    '[^[:alnum:]]+', ' ', 'g');
$$;
revoke all on function private.photo_search_text(text) from public, anon, authenticated;

create function public.search_portfolio_photos(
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
           pi.created_at, to_jsonb(pi)->>'content_sha256' as content_sha256,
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
          'sha256:' || (to_jsonb(pi)->>'content_sha256'),
          'pixel:' || substring(to_jsonb(pi)->>'dataset_key' from '^crawl:v1:([a-f0-9]{64})$'),
          'pixel:' || (to_jsonb(pi)->'import_metadata'->>'pixel_sha256')
        )
      )
      and (coalesce(cardinality(tag_slugs), 0) = 0 or exists (
        select 1 from public.image_tags it join public.tags t on t.id = it.tag_id
        where it.portfolio_image_id = pi.id and t.slug = any(tag_slugs)
          and coalesce((to_jsonb(t)->>'is_active')::boolean, true)
      ))
  ), search_phrase as (
    select trim(private.photo_search_text(left(keyword, 120))) as phrase
  ), terms as (
    select distinct term
    from search_phrase, regexp_split_to_table(phrase, ' +') as term
    where term <> ''
  ), documents as (
    select e.id, private.photo_search_text(e.caption) as caption_text, tag_text.words
    from eligible e
    cross join lateral (
      select private.photo_search_text(string_agg(concat_ws(' ', t.name, t.slug,
        to_jsonb(t)->>'name_vi', to_jsonb(t)->>'aliases'), ' ')) as words
      from public.image_tags it join public.tags t on t.id = it.tag_id
      where it.portfolio_image_id = e.id
        and coalesce((to_jsonb(t)->>'is_active')::boolean, true)
    ) tag_text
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
      and exists (
        select 1 from public.image_tags it join public.tags t on t.id = it.tag_id
        where it.portfolio_image_id = e.id and (to_jsonb(t)->>'is_active')::boolean
          and to_jsonb(t)->>'category' <> 'genre'
      )
    order by rank limit 200
  ), matched as (
    select coalesce(l.id, s.id) as id,
      coalesce(1.0 / (60 + l.rank), 0) + coalesce(1.0 / (60 + s.rank), 0) as relevance
    from lexical l full join semantic s on s.id = l.id
  )
  select e.id, e.portfolio_id, e.width, e.height, e.caption, e.storage_path, e.owner_name,
    coalesce(tags.items, '[]'::jsonb)
  from eligible e join matched m on m.id = e.id
  cross join lateral (
    select jsonb_agg(jsonb_build_object('id', t.id, 'name', t.name, 'slug', t.slug,
      'kind', t.kind, 'nameVi', to_jsonb(t)->>'name_vi', 'category', to_jsonb(t)->>'category')
      order by t.kind, t.name) as items
    from public.image_tags it join public.tags t on t.id = it.tag_id
    where it.portfolio_image_id = e.id and coalesce((to_jsonb(t)->>'is_active')::boolean, true)
  ) tags
  order by case when order_by = 'name' then e.caption end asc,
    case when order_by = 'oldest' then e.created_at end asc,
    case when order_by = 'newest' then e.created_at end desc,
    m.relevance desc, e.id
  limit least(greatest(coalesce(page_limit, 12), 1), 100)
  offset greatest(coalesce(page_offset, 0), 0);
$$;

revoke all on function public.search_portfolio_photos(text, extensions.vector, text, text,
  text[], text[], uuid, uuid, text, integer, integer) from public;
grant execute on function public.search_portfolio_photos(text, extensions.vector, text, text,
  text[], text[], uuid, uuid, text, integer, integer) to anon, authenticated, service_role;
