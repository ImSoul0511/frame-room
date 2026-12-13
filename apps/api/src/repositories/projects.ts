import type { CreativeProject } from '@frameroom/shared';
import type { Transaction } from './database.js';
import { ApiError } from '../lib/errors.js';

const projection = `p.*, b.id as booking_id,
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
): Promise<CreativeProject> {
  const row = await tx.optional<CreativeProject>(
    `select ${projection}, coalesce(private.can_read_booking(b.id),false) as can_access_booking
     from creative_projects p left join bookings b on b.project_id=p.id
     where p.id=$1 and p.deleted_at is null and private.can_read_project_details(p.id)${lock ? ' for update of p' : ''}`,
    [id],
  );
  if (!row) throw new ApiError(404, 'NOT_FOUND', 'project_not_found');
  return row;
}
export function listProjects(tx: Transaction) {
  return tx.rows<CreativeProject>(
    `select ${projection} from creative_projects p left join bookings b on b.project_id=p.id where p.deleted_at is null and private.can_read_project_details(p.id) order by p.updated_at desc,p.id limit 100`,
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
