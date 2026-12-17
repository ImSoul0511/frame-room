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

const projection = `p.*, b.id as booking_id,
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
export async function findProject(
  tx: Transaction,
  id: string,
  lock = false,
  studioId?: string,
): Promise<CreativeProject> {
  const row = await tx.optional<CreativeProject>(
    `select ${projection}, coalesce(private.can_read_booking(b.id),false) as can_access_booking,
       case when private.can_read_booking(b.id) then b.status end as booking_status,
       exists (select 1 from private.project_archives a
               where a.user_id=auth.uid() and a.project_id=p.id) as archived
     from creative_projects p left join bookings b on b.project_id=p.id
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
     left join bookings b on b.project_id=p.id and private.can_read_booking(b.id)
     left join galleries g on g.booking_id=b.id and b.status='proofing'
     where p.deleted_at is null and private.can_read_project_details(p.id)
       and ${studioScope}
       and exists (select 1 from private.project_archives a
                   where a.user_id=auth.uid() and a.project_id=p.id) = $1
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
