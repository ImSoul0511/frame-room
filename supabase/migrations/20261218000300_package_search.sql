-- Return only public provider data and the minimum qualifying package price.
-- Do not grant access to individual schedules or accept arbitrary time probes.
create function public.match_provider_packages(
  wanted_genre public.genre, minimum_price integer, maximum_price integer,
  wanted_day date, wanted_hour integer, keyword text
) returns setof public.providers
language sql stable security definer set search_path = '' as $$
  with days as (
    select (now() at time zone 'Asia/Ho_Chi_Minh')::date + n as day
    from generate_series(0,6) n
  ), starts as (
    select (day + make_time(h,0,0)) at time zone 'Asia/Ho_Chi_Minh' as at_time, h
    from days cross join unnest(array[9,11,13,15]) as hours(h)
    where (wanted_day is null or day=wanted_day) and (wanted_hour is null or h=wanted_hour)
  )
  select p.id,p.type,p.display_name,p.bio,p.city,p.district,p.genres,p.styles,
    min(s.price) as price_from,p.rating_avg,p.review_count
  from public.providers p
  join public.services s on (p.type='studio' and s.studio_id=p.id)
    or (p.type='photographer' and s.photographer_id=p.id)
  where s.is_active and s.deleted_at is null
    and (keyword is null or exists (select 1 from public.search_provider_names(keyword) q where q.id=p.id and q.type=p.type))
    and (wanted_genre is null or s.genre=wanted_genre)
    and (minimum_price is null or s.price>=minimum_price)
    and (maximum_price is null or s.price<=maximum_price)
    and ((wanted_day is null and wanted_hour is null) or (
      case p.type when 'studio' then (select st.availability_public from public.studios st where st.id=p.id)
        else (select ph.availability_public from public.photographers ph where ph.id=p.id) end
      and exists (
        select 1 from starts t cross join public.photographers crew
        where t.at_time>now() and t.h*60+s.duration_minutes<=17*60
          and not crew.is_hidden and (
            (p.type='photographer' and crew.id=p.id)
            or (p.type='studio' and s.genre=any(crew.genres) and exists (
              select 1 from public.studio_members m where m.studio_id=p.id and m.user_id=crew.user_id
            ))
          ) and not exists (
            select 1 from public.schedule_entries e where e.photographer_id=crew.id
            and e.during && tstzrange(t.at_time,t.at_time+make_interval(mins=>s.duration_minutes),'[)')
          )
      )
    ))
  group by p.id,p.type,p.display_name,p.bio,p.city,p.district,p.genres,p.styles,p.rating_avg,p.review_count;
$$;
revoke all on function public.match_provider_packages(public.genre,integer,integer,date,integer,text) from public;
grant execute on function public.match_provider_packages(public.genre,integer,integer,date,integer,text) to anon,authenticated,service_role;
