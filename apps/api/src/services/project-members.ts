import {
  lookupEmailSchema,
  type ProjectMember,
  type ProjectMemberCandidate,
  type ProjectMemberInput,
} from '@frameroom/shared';
import type { Transaction } from '../repositories/database.js';
import { findProject } from '../repositories/projects.js';
import { findProfileByVerifiedEmail } from '../repositories/profiles.js';
import { requireCondition } from '../lib/errors.js';

export async function listProjectMembers(tx: Transaction, projectId: string) {
  await findProject(tx, projectId);
  return tx.rows<ProjectMember>(
    `select p.id as user_id,p.user_name,p.display_name,'owner'::text as role
     from creative_projects c join profiles p on p.id=c.owner_id where c.id=$1
     union all
     select p.id,p.user_name,p.display_name,'manager'::text
     from creative_projects c join studio_members sm on sm.studio_id=c.studio_id and sm.role='manager'
     join profiles p on p.id=sm.user_id where c.id=$1
     union all
     select p.id as user_id,p.user_name,p.display_name,'member'::text as role
     from project_members m join profiles p on p.id=m.user_id
     join creative_projects c on c.id=m.project_id
     where m.project_id=$1 and m.user_id is distinct from c.owner_id and not exists (
       select 1 from studio_members sm where sm.studio_id=c.studio_id and sm.user_id=m.user_id and sm.role='manager'
     )
     union all
     select p.id,p.user_name,p.display_name,'pending'::text
     from private.project_invitations i join profiles p on p.id=i.user_id
     join creative_projects c on c.id=i.project_id
     where i.project_id=$1 and i.response is null and (c.owner_id=auth.uid() or private.is_manager(c.studio_id))
     order by role desc,display_name,user_id`,
    [projectId],
  );
}

async function requireRemovableMember(
  tx: Transaction,
  project: Awaited<ReturnType<typeof findProject>>,
  userId: string,
) {
  requireCondition(userId !== project.ownerId, 409, 'project_owner_protected');
  if (project.studioId) {
    const manager = await tx.optional(
      "select 1 from studio_members where studio_id=$1 and user_id=$2 and role='manager'",
      [project.studioId, userId],
    );
    requireCondition(!manager, 409, 'project_owner_protected');
  }
}

export async function addProjectMember(
  tx: Transaction,
  actorId: string,
  projectId: string,
  input: ProjectMemberInput,
) {
  const project = await findProject(tx, projectId, true);
  requireCondition(
    project.ownerId === actorId || project.canManageProject,
    403,
    'project_owner_required',
  );
  requireCondition(!project.rosterLockedAt, 409, 'roster_locked');
  const profile = input.email
    ? await findProfileByVerifiedEmail(tx, input.email)
    : await tx.optional<Omit<ProjectMember, 'role'>>(
        `select id as user_id,user_name,display_name from profiles where ${input.userId ? 'id = $1' : 'lower(user_name) = lower($1)'}`,
        [input.userId ?? input.userName],
      );
  requireCondition(profile, 404, 'project_member_not_found');
  await requireRemovableMember(tx, project, profile.userId);
  const invitation = await tx.optional(
    `insert into private.project_invitations(project_id,user_id,invited_by)
     select $1,$2,$3 where not exists (select 1 from project_members where project_id=$1 and user_id=$2)
     and not exists (select 1 from user_roles where user_id=$2)
     on conflict do nothing returning id`,
    [projectId, profile.userId, actorId],
  );
  requireCondition(invitation, 409, 'project_invite_unavailable');
  return { ...profile, role: 'pending' as const };
}

export async function searchProjectMemberCandidates(
  tx: Transaction,
  actorId: string,
  projectId: string,
  term: string,
) {
  const project = await findProject(tx, projectId);
  requireCondition(
    project.ownerId === actorId || project.canManageProject,
    403,
    'project_owner_required',
  );

  requireCondition(!project.rosterLockedAt, 409, 'roster_locked');
  const email = lookupEmailSchema.safeParse(term);
  if (term.includes('@') && !email.success) return [];
  const account = email.success ? await findProfileByVerifiedEmail(tx, email.data) : undefined;
  if (email.success && !account) return [];

  return tx.rows<ProjectMemberCandidate>(
    `select p.id as user_id, p.user_name, p.display_name, p.avatar_path
     from profiles p
     where p.id <> $2 and not exists (select 1 from user_roles where user_id=p.id)
     and not exists (select 1 from private.project_invitations i where i.project_id=$1 and i.user_id=p.id and i.response is null)
     and not exists (
       select 1 from project_members m where m.project_id = $1 and m.user_id = p.id
     ) and not exists (
       select 1 from creative_projects c join studio_members sm on sm.studio_id=c.studio_id
       where c.id=$1 and sm.user_id=p.id and sm.role='manager'
     ) and ${account ? 'p.id = $3' : '(strpos(lower(p.user_name), lower($3)) > 0 or strpos(lower(p.display_name), lower($3)) > 0)'}
     order by ${account ? '' : '(lower(p.user_name) = lower($3)) desc,'} p.display_name, p.id
     limit 8`,
    [projectId, project.ownerId ?? actorId, account?.userId ?? term],
  );
}

export async function removeProjectMember(
  tx: Transaction,
  actorId: string,
  projectId: string,
  userId: string,
) {
  const project = await findProject(tx, projectId, true);
  requireCondition(
    project.ownerId === actorId || project.canManageProject,
    403,
    'project_owner_required',
  );
  await requireRemovableMember(tx, project, userId);
  await tx.execute('delete from project_members where project_id=$1 and user_id=$2', [
    projectId,
    userId,
  ]);
  await tx.execute(
    "update private.project_invitations set response='revoked',responded_at=now() where project_id=$1 and user_id=$2 and response is null",
    [projectId, userId],
  );
  return { deleted: true as const };
}

export async function answerInvitation(
  tx: Transaction,
  actorId: string,
  id: string,
  accept: boolean,
) {
  // Lock the project first, in the same order as invite and removal.
  const project = await tx.optional<{ id: string; rosterLockedAt: string | null }>(
    `select c.id,c.roster_locked_at from private.project_invitations i
    join creative_projects c on c.id=i.project_id
    where i.id=$1 and i.user_id=$2 and i.response is null and c.deleted_at is null
    for update of c`,
    [id, actorId],
  );
  requireCondition(project, 404, 'project_not_found');
  requireCondition(!accept || !project.rosterLockedAt, 409, 'roster_locked');
  const answered = await tx.optional(
    `update private.project_invitations set response=$3,responded_at=now()
    where id=$1 and user_id=$2 and response is null returning id`,
    [id, actorId, accept ? 'accepted' : 'declined'],
  );
  requireCondition(answered, 409, 'project_not_found');
  if (accept)
    await tx.execute(
      'insert into project_members(project_id,user_id) values($1,$2) on conflict do nothing',
      [project.id, actorId],
    );
  return { accepted: accept };
}
