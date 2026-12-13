-- Candidate pairs for manual review only. Mirrors the registration test, including both detail checks.
with active as materialized (
  select i.id, i.portfolio_id, p.photographer_id, p.studio_id, i.width::float/nullif(i.height,0) as ratio,
         i.visual_edges, decode(i.visual_colors, 'hex') as colors, i.stored_sha256
  from public.portfolio_images i join public.portfolios p on p.id=i.portfolio_id
  where p.status='published' and p.deleted_at is null and not i.is_hidden
), candidates as materialized (
  select a.id as first_id,b.id as second_id,a.portfolio_id as first_album,b.portfolio_id as second_album,
    (a.photographer_id,a.studio_id) is distinct from (b.photographer_id,b.studio_id) as cross_profile,
    a.stored_sha256=b.stored_sha256 as exact,bit_count(a.visual_edges # b.visual_edges) as changed_edges,
    a.colors as a,b.colors as b
  from active a join active b on a.id<b.id
  where a.stored_sha256=b.stored_sha256 or
    (bit_count(a.visual_edges # b.visual_edges)<=3 and abs(ln(a.ratio/b.ratio))<0.015)
)
select c.first_id,c.second_id,c.first_album,c.second_album,c.cross_profile,c.exact,c.changed_edges,s.distance
from candidates c cross join lateral (
  select avg(delta) as distance,max(detail_a) as detail_a,max(detail_b) as detail_b
  from (
    select avg(abs(get_byte(c.a,i)-get_byte(c.b,i))) as delta,
      max(get_byte(c.a,i))-min(get_byte(c.a,i)) as detail_a,
      max(get_byte(c.b,i))-min(get_byte(c.b,i)) as detail_b
    from generate_series(0,215) as i
    where octet_length(c.a)=216 and octet_length(c.b)=216
    group by i%3
  ) channels
) s
where c.exact or (s.distance<=3 and s.detail_a>=48 and s.detail_b>=48)
order by c.cross_profile desc, c.exact desc, s.distance, c.first_id, c.second_id;