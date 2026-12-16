-- Studios have their own public URL namespace, independent of manager accounts.
alter table public.studios add column user_name text;
update public.studios
set user_name = coalesce(nullif(trim(both '_' from left(
  regexp_replace(private.photo_search_text(name), '[^a-z0-9]+', '_', 'g'), 17)), ''), 'studio')
  || '_' || right(id::text, 12);
alter table public.studios
  alter column user_name set default ('studio_' || right(gen_random_uuid()::text, 12)),
  alter column user_name set not null,
  add constraint studios_user_name_format check (user_name ~ '^[a-z0-9][a-z0-9_]{2,29}$'),
  add constraint studios_user_name_key unique (user_name);

create or replace function public.search_provider_names(keyword text)
returns setof public.providers language sql stable security invoker set search_path = '' as $$
  select p.* from public.providers p
  where length(trim(keyword)) between 1 and 320 and trim(private.photo_search_text(keyword)) <> ''
    and (strpos(private.photo_search_text(array_to_string(p.styles, ' ')), private.photo_search_text(keyword)) > 0
      or strpos(private.photo_search_text(p.display_name), private.photo_search_text(keyword)) > 0
      or (p.type='studio' and exists (
        select 1 from public.studios s where s.id=p.id
          and strpos(s.user_name, lower(ltrim(keyword,'@'))) > 0
      ))
      or (p.type='photographer' and exists (
        select 1 from public.photographers ph join public.profiles pr on pr.id=ph.user_id
        where ph.id=p.id and (strpos(lower(pr.user_name), lower(ltrim(keyword,'@'))) > 0
          or strpos(private.photo_search_text(pr.display_name), private.photo_search_text(keyword)) > 0)
      )));
$$;
