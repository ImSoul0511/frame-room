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

// Use the same deterministic recipient for suggestions and submission. A studio
// invitation is independent of any personal invitation sent to its manager.
const eligibleStudio = `from studios s
  cross join lateral (
    select sm.user_id from studio_members sm
    where sm.studio_id=s.id and sm.role='manager'
      and not exists(select 1 from user_roles ur where ur.user_id=sm.user_id)
    order by (sm.user_id=s.created_by) desc,sm.joined_at,sm.user_id limit 1
  ) contact
  where private.provider_visible(null,s.id) and not private.is_manager(s.id)
    and not exists(select 1 from private.project_invitations i where i.project_id=$1
      and i.studio_id=s.id and (i.response is null or i.response='accepted'))`;

export async function listProjectMembers(tx: Transaction, projectId: string) {
  await findProject(tx, projectId);
  return tx.rows<ProjectMember>(
    `select people.*,ph.id as provider_id,case when ph.id is not null then 'photographer' end as provider_type,
     private.provider_visible(ph.id,null) as available from (
     select p.id as user_id,p.user_name,p.display_name,'owner'::text as role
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
     select p.id,p.user_name,p.display_name,'booked'::text
     from profiles p join photographers ph on ph.user_id=p.id
     where exists(select 1 from bookings b where b.project_id=$1 and b.photographer_id=ph.id
       and b.status in ('confirmed','in_progress','proofing','delivered','completed')
       and private.can_read_booking(b.id))
     and not exists(select 1 from project_members m where m.project_id=$1 and m.user_id=p.id)
     and not exists(select 1 from creative_projects c where c.id=$1 and c.owner_id=p.id)
     union all
     select p.id,p.user_name,p.display_name,'pending'::text
     from private.project_invitations i join profiles p on p.id=i.user_id
     join creative_projects c on c.id=i.project_id
     where i.project_id=$1 and i.studio_id is null and i.response is null
     and not exists(select 1 from bookings b join photographers ph on ph.id=b.photographer_id
       where b.project_id=$1 and ph.user_id=i.user_id
       and b.status in ('confirmed','in_progress','proofing','delivered','completed') and private.can_read_booking(b.id))
     and (c.owner_id=auth.uid() or private.is_manager(c.studio_id))
     ) people left join photographers ph on ph.user_id=people.user_id and people.role in ('pending','member','booked')
     union all
     select contact.user_id,s.user_name,s.name,'booked'::text,
       s.id,'studio',private.provider_visible(null,s.id)
     from studios s
     cross join lateral (
       select sm.user_id from studio_members sm where sm.studio_id=s.id and sm.role='manager'
       order by (sm.user_id=s.created_by) desc,sm.joined_at,sm.user_id limit 1
     ) contact
     where exists(select 1 from bookings b where b.project_id=$1 and b.studio_id=s.id
       and b.status in ('confirmed','in_progress','proofing','delivered','completed')
       and private.can_read_booking(b.id))
     union all
     select i.user_id,s.user_name,s.name,case when i.response is null then 'pending' else 'member' end,
       s.id,'studio',private.provider_visible(null,s.id)
     from private.project_invitations i join studios s on s.id=i.studio_id
     join creative_projects c on c.id=i.project_id where i.project_id=$1
       and (i.response='accepted' or (i.response is null and c.owner_id=auth.uid()))
       and not exists(select 1 from bookings b where b.project_id=$1 and b.studio_id=s.id
         and b.status in ('confirmed','in_progress','proofing','delivered','completed')
         and private.can_read_booking(b.id))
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
  if (input.studioId) {
    requireCondition(project.ownerId === actorId, 403, 'project_owner_required');
    const studio = await tx.optional<ProjectMember>(
      `with target as (
      select s.id,s.name,s.user_name,contact.user_id ${eligibleStudio} and s.id=$2
    ), invited as (
      insert into private.project_invitations(project_id,user_id,studio_id,invited_by)
      select $1,user_id,id,$3 from target on conflict do nothing returning studio_id
    )
    select t.user_id,t.user_name,t.name as display_name,'pending' as role,
      t.id as provider_id,'studio' as provider_type,true as available
    from target t join invited i on i.studio_id=t.id`,
      [projectId, input.studioId, actorId],
    );
    requireCondition(studio, 409, 'project_invite_unavailable');
    return studio;
  }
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

  const people = await tx.rows<ProjectMemberCandidate>(
    `select p.id as user_id, p.user_name, p.display_name, p.avatar_path,ph.id as provider_id,
     case when ph.id is not null then 'photographer' end as provider_type
     from profiles p left join photographers ph on ph.user_id=p.id
     where p.id <> $2 and not exists (select 1 from user_roles where user_id=p.id)
     and not exists (select 1 from private.project_invitations i where i.project_id=$1 and i.user_id=p.id and i.studio_id is null and i.response is null)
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
  if (account || project.ownerId !== actorId) return people;
  const studios = await tx.rows<ProjectMemberCandidate>(
    `select contact.user_id,s.user_name,s.name as display_name,
    s.id as provider_id,'studio' as provider_type ${eligibleStudio}
    and (strpos(lower(s.name),lower($2))>0 or strpos(lower(s.user_name),lower($2))>0) order by (lower(s.name)=lower($2)) desc,s.name,s.id limit 8`,
    [projectId, term],
  );
  return [...people, ...studios];
}

export async function removeProjectStudio(
  tx: Transaction,
  actorId: string,
  projectId: string,
  studioId: string,
) {
  const project = await findProject(tx, projectId, true);
  requireCondition(project.ownerId === actorId, 403, 'project_owner_required');
  requireCondition(!project.rosterLockedAt, 409, 'roster_locked');
  await tx.execute(
    `update private.project_invitations set response='revoked',responded_at=now()
    where project_id=$1 and studio_id=$2 and (response is null or response='accepted')`,
    [projectId, studioId],
  );
  return { deleted: true as const };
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
    "update private.project_invitations set response='revoked',responded_at=now() where project_id=$1 and user_id=$2 and studio_id is null and response is null",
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
  const project = await tx.optional<{
    id: string;
    studioId: string | null;
    rosterLockedAt: string | null;
  }>(
    `select c.id,i.studio_id,c.roster_locked_at from private.project_invitations i
    join creative_projects c on c.id=i.project_id
    where i.id=$1 and i.user_id=$2 and i.response is null and c.deleted_at is null
    and (i.studio_id is null or private.is_manager(i.studio_id))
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
  if (accept && !project.studioId)
    await tx.execute(
      'insert into project_members(project_id,user_id) values($1,$2) on conflict do nothing',
      [project.id, actorId],
    );
  return { accepted: accept };
}
