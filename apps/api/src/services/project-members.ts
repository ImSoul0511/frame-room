import type { ProjectMember } from '@frameroom/shared';
import type { Transaction } from '../repositories/database.js';
import { findProject } from '../repositories/projects.js';
import { requireCondition } from '../lib/errors.js';

export async function listProjectMembers(tx: Transaction, projectId: string) {
  await findProject(tx, projectId);
  return tx.rows<ProjectMember>(
    `select p.id as user_id,p.user_name,p.display_name,'owner'::text as role
     from creative_projects c join profiles p on p.id=c.owner_id where c.id=$1
     union all
     select p.id as user_id,p.user_name,p.display_name,'member'::text as role
     from project_members m join profiles p on p.id=m.user_id
     join creative_projects c on c.id=m.project_id
     where m.project_id=$1 and m.user_id<>c.owner_id
     order by role desc,display_name,user_id`,
    [projectId],
  );
}

export async function addProjectMember(
  tx: Transaction,
  actorId: string,
  projectId: string,
  userName: string,
) {
  const project = await findProject(tx, projectId, true);
  requireCondition(project.ownerId === actorId, 403, 'project_owner_required');
  const profile = await tx.optional<Omit<ProjectMember, 'role'>>(
    'select id as user_id,user_name,display_name from profiles where lower(user_name)=lower($1)',
    [userName],
  );
  requireCondition(profile, 404, 'project_member_not_found');
  requireCondition(profile.userId !== project.ownerId, 409, 'project_owner_protected');
  await tx.execute(
    'insert into project_members(project_id,user_id) values($1,$2) on conflict do nothing',
    [projectId, profile.userId],
  );
  return { ...profile, role: 'member' as const };
}

export async function removeProjectMember(
  tx: Transaction,
  actorId: string,
  projectId: string,
  userId: string,
) {
  const project = await findProject(tx, projectId, true);
  requireCondition(project.ownerId === actorId, 403, 'project_owner_required');
  requireCondition(userId !== project.ownerId, 409, 'project_owner_protected');
  await tx.execute('delete from project_members where project_id=$1 and user_id=$2', [
    projectId,
    userId,
  ]);
  return { deleted: true as const };
}
