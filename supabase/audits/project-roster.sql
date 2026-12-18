-- Read-only, before PRJ-03, after PRJ-01. Run only on an authorized target.
-- Report IDs for review without exposing profile data, credentials or brief text.
with booked as (
  select project_id,min(created_at) as first_request from public.bookings group by project_id
)
select b.project_id,b.id as record_id,'client_owner_mismatch' as finding
from public.bookings b join public.creative_projects p on p.id=b.project_id
where p.owner_id is distinct from b.client_id or p.deleted_at is not null
union all
select i.project_id,i.id,'unresolved_invitation' from private.project_invitations i
join booked b on b.project_id=i.project_id where i.response is null
union all
select m.project_id,m.user_id,case when m.created_at>b.first_request then 'joined_after_booking'
  else 'member_without_direct_booking' end
from public.project_members m join booked b on b.project_id=m.project_id
join public.photographers ph on ph.user_id=m.user_id
where m.created_at>b.first_request or not exists (
  select 1 from public.bookings x where x.project_id=m.project_id and x.photographer_id=ph.id)
union all
select b.project_id,b.id,'direct_provider_without_membership'
from public.bookings b join public.photographers ph on ph.id=b.photographer_id
where not exists (select 1 from public.project_members m where m.project_id=b.project_id and m.user_id=ph.user_id)
order by 1,3,2;
