import { proofingTerms } from '../services/proofing-terms.js';
import { proofingStage, type CreativeProject } from '@frameroom/shared';
import type { Transaction } from './database.js';
import { ApiError } from '../lib/errors.js';

// A project may be owned by the studio, or owned by a client hiring that studio.
// An explicit project invite alone does not grant access to a studio workspace.
const studioScope = `($2::uuid is null or (
  exists (select 1 from studio_members m join studios s on s.id=m.studio_id
          where m.studio_id=$2 and m.user_id=auth.uid() and s.deleted_at is null)
  and (p.studio_id=$2 or (p.studio_id is null and b.studio_id=$2
       and b.client_id<>auth.uid() and private.provider_side(b.id)))
))`;

// Keep one row per project. Never select a sibling contract from another provider or workspace.
const readable = `x.project_id=p.id and private.can_read_booking(x.id)
  and ($2::uuid is null or x.studio_id=$2)`;
const primaryBooking = `left join lateral (
  select x.* from bookings x where ${readable}
  order by case when x.status in ('cancelled','rejected') then 2 when x.status='completed' then 1 else 0 end,
    x.created_at desc,x.id desc limit 1
) b on true`;
const projection = `p.*, b.id as booking_id,
  case when p.owner_id=auth.uid() then (
    select count(*)::int from private.project_invitations i left join photographers ph on ph.user_id=i.user_id
    where i.project_id=p.id and i.response is null and (i.studio_id is not null or ph.id is not null)
  ) else 0 end as pending_photographers,
  case when p.owner_id=auth.uid() then coalesce((
    select jsonb_agg(jsonb_build_object('provider_id',coalesce(r.photographer_id,r.studio_id),
      'provider_type',case when r.studio_id is null then 'photographer' else 'studio' end,
      'name',coalesce(ph.display_name,s.name),'available',private.provider_visible(r.photographer_id,r.studio_id))
      order by coalesce(ph.display_name,s.name),r.photographer_id)
    from private.project_roster r left join photographers ph on ph.id=r.photographer_id
    left join studios s on s.id=r.studio_id where r.project_id=p.id and (not r.member_required or exists (
      select 1 from project_members m where m.project_id=p.id and m.user_id=ph.user_id))
  ),'[]'::jsonb) else '[]'::jsonb end as roster,
  coalesce((select jsonb_agg(jsonb_build_object('id',x.id,'provider_id',coalesce(x.photographer_id,x.studio_id),
      'provider_type',x.owner_type,'name',coalesce(ph.display_name,s.name),'status',x.status,
      'scheduled_start',x.scheduled_start,'service_name',x.service_name) order by x.created_at desc,x.id desc)
    from bookings x left join photographers ph on ph.id=x.photographer_id
    left join studios s on s.id=x.studio_id where ${readable}),'[]'::jsonb) as project_bookings,
  case when private.can_read_booking(b.id) then b.studio_id end as service_studio_id,
  case when b.client_id=auth.uid() then 'client'
    when private.provider_side(b.id) then
      case when b.studio_id is not null and private.is_manager(b.studio_id)
        then 'manager' else 'photographer' end
  end as booking_role,
  case when b.client_id=auth.uid() and b.status='pending' then json_build_object(
    'service_name', b.service_name,
    'recipient_name', coalesce((select s.name from studios s where s.id=b.studio_id),
                               (select ph.display_name from photographers ph where ph.id=b.photographer_id)),
    'scheduled_start', b.scheduled_start
  ) end as sent_invitation,
  (select s.name from studios s where s.id=p.studio_id) as studio_name,
  (select s.name from studios s where s.id=b.studio_id) as service_studio_name,
  (coalesce(p.owner_id=auth.uid(),false) or private.is_manager(p.studio_id)) as can_manage_project,
  (select c.id from conversations c where c.project_id=p.id and private.can_read_conversation(c.id)) as group_id`;
// Rejected work dismissed by a provider stays out of both lists. A new
// booking must not inherit a previous booking's visibility marker.
const removedFromList = `exists (select 1 from private.project_archives a
  where a.user_id=auth.uid() and a.project_id=p.id
    and (b.id is null or a.archived_at >= b.created_at))`;

export async function findProject(
  tx: Transaction,
  id: string,
  lock = false,
  studioId?: string,
): Promise<CreativeProject> {
  const row = await tx.optional<CreativeProject>(
    `select ${projection}, coalesce(private.can_read_booking(b.id),false) as can_access_booking,
       case when private.can_read_booking(b.id) then b.status end as booking_status,
       ${removedFromList} as archived
     from creative_projects p ${primaryBooking}
     where p.id=$1 and p.deleted_at is null and private.can_read_project_details(p.id)
       and ${studioScope}${lock ? ' for update of p' : ''}`,
    [id, studioId ?? null],
  );
  if (!row) throw new ApiError(404, 'NOT_FOUND', 'project_not_found');
  return row;
}
export async function listProjects(tx: Transaction, archived = false, studioId?: string) {
  const rows = await tx.rows<
    CreativeProject & {
      gallery?: Parameters<typeof proofingStage>[1] | null;
      serviceSnapshot?: unknown;
    }
  >(
    `select ${projection}, b.status as booking_status,b.scheduled_start, $1::boolean as archived,
      case when b.status='completed' then exists (
        select 1 from (
          select distinct on (e.details->>'deliveryId',ph.id) e.details->>'status' as state
          from private.booking_events e join photographers ph on ph.id::text=e.details->>'photographerId'
          where e.booking_id=b.id and e.event='portfolio_sample' and (b.client_id=auth.uid() or ph.user_id=auth.uid())
          order by e.details->>'deliveryId',ph.id,e.created_at desc,e.id desc
        ) latest where state=case when b.client_id=auth.uid() then 'pending' else 'approved' end
      ) else false end as sample_action,
      case when g.id is not null then b.service_snapshot end as service_snapshot,
      case when g.id is not null then json_build_object('status',g.status,'round',g.round,
        'approvedRound',g.approved_round,'revisionRequestedAt',g.revision_requested_at) end as gallery
     from creative_projects p
     ${primaryBooking}
     left join galleries g on g.booking_id=b.id and b.status='proofing'
     where p.deleted_at is null and private.can_read_project_details(p.id)
       and ${studioScope}
       and ${removedFromList} = $1
     order by p.updated_at desc,p.id limit 100`,
    [archived, studioId ?? null],
  );
  return rows.map(({ gallery, serviceSnapshot, ...project }) =>
    gallery
      ? { ...project, proofingStage: proofingStage(proofingTerms({ serviceSnapshot }), gallery) }
      : project,
  );
}
export async function insertProject(
  tx: Transaction,
  userId: string,
  title: string,
  idea: string,
  studioId?: string,
) {
  if (studioId) {
    const allowed = await tx.optional(
      'select id from studios where id=$1 and private.is_manager(id) for update',
      [studioId],
    );
    if (!allowed) throw new ApiError(403, 'FORBIDDEN', 'project_owner_required');
    const created = await tx.one<{ id: string }>(
      'insert into creative_projects(studio_id,title,idea) values($1,$2,$3) returning id',
      [studioId, title, idea],
    );
    return findProject(tx, created.id);
  }
  return tx.one<CreativeProject>(
    'insert into creative_projects(owner_id,title,idea) values($1,$2,$3) returning *,null::uuid as booking_id',
    [userId, title, idea],
  );
}
