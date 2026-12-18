import type { z } from 'zod';
import type { projectPatchSchema, CreativeProject } from '@frameroom/shared';
import type { Transaction } from '../repositories/database.js';
import * as projects from '../repositories/projects.js';
import { requireCondition } from '../lib/errors.js';
import type { MediaService } from './media.js';

// A later booking makes the project visible again. Refresh the marker when
// that booking is dismissed or archived. The project row is already locked.
async function markRemoved(tx: Transaction, userId: string, id: string) {
  await tx.execute(
    `delete from private.project_archives a where a.user_id=$1 and a.project_id=$2
     and exists (select 1 from bookings b where b.project_id=$2
       and b.created_at > a.archived_at and private.can_read_booking(b.id))`,
    [userId, id],
  );
  await tx.execute(
    'insert into private.project_archives(user_id,project_id) values($1,$2) on conflict do nothing',
    [userId, id],
  );
}

export async function setProjectArchived(
  tx: Transaction,
  userId: string,
  id: string,
  archived: boolean,
) {
  await projects.findProject(tx, id, true);
  if (archived) {
    await markRemoved(tx, userId, id);
  } else {
    await tx.execute('delete from private.project_archives where user_id=$1 and project_id=$2', [
      userId,
      id,
    ]);
  }
  return { archived };
}

export async function deleteProject(tx: Transaction, userId: string, id: string) {
  const current = await projects.findProject(tx, id, true);
  if (current.ownerId !== userId && !current.canManageProject) {
    // A provider can dismiss their own rejected work, never delete the client's project.
    requireCondition(
      current.bookingRole === 'photographer' || current.bookingRole === 'manager',
      403,
      'project_owner_required',
    );
    requireCondition(
      ['rejected', 'cancelled'].includes(current.bookingStatus ?? '') &&
        current.projectBookings?.every((b) => ['rejected', 'cancelled'].includes(b.status)),
      409,
      'project_has_booking',
    );
    await markRemoved(tx, userId, id);
    return { deleted: true as const };
  }
  // Check all contracts, including ones outside the current workspace.
  const booking = await tx.optional(
    "select id from bookings where project_id=$1 and status not in ('rejected','cancelled') limit 1",
    [id],
  );
  requireCondition(!booking, 409, 'project_has_booking');
  if (current.bookingStatus === 'cancelled') {
    await markRemoved(tx, userId, id);
    return { deleted: true as const };
  }
  const activeJob = await tx.optional(
    "select id from ai_jobs where project_id=$1 and status in ('queued','running') limit 1",
    [id],
  );
  requireCondition(!activeJob, 409, 'project_ai_pending');
  await tx.execute('update creative_projects set deleted_at=now(),version=version+1 where id=$1', [
    id,
  ]);
  return { deleted: true as const };
}

export async function patchProject(
  tx: Transaction,
  userId: string,
  id: string,
  input: z.output<typeof projectPatchSchema>,
  media: MediaService,
) {
  const current = await projects.findProject(tx, id, true);
  requireCondition(
    current.ownerId === userId || current.canManageProject,
    403,
    'project_owner_required',
  );
  if (current.bookingId) {
    const booking = await tx.one<{ status: string }>(
      'select status from bookings where id=$1 for update',
      [current.bookingId],
    );
    requireCondition(
      ['pending', 'confirmed', 'in_progress'].includes(booking.status),
      422,
      'project_closed',
    );
  }
  if (input.selectedArtifactIds) {
    requireCondition(
      new Set(input.selectedArtifactIds).size === input.selectedArtifactIds.length,
      400,
      'duplicate_artifact',
    );
    const matches = await tx.rows(
      'select id from ai_artifacts where project_id=$1 and id=any($2::uuid[])',
      [id, input.selectedArtifactIds],
    );
    requireCondition(matches.length === input.selectedArtifactIds.length, 422, 'invalid_reference');
  }
  for (const path of input.referencePaths ?? [])
    await media.verify('brief-references', path, userId);
  return tx.one<CreativeProject>(
    `update creative_projects set title=$2,idea=$3,brief=$4,reference_paths=$5,selected_artifact_ids=$6,version=version+1 where id=$1 returning *, $7::uuid as booking_id`,
    [
      id,
      input.title ?? current.title,
      input.idea ?? current.idea,
      JSON.stringify(input.brief ?? current.brief),
      input.referencePaths ?? current.referencePaths,
      input.selectedArtifactIds ?? current.selectedArtifactIds,
      current.bookingId,
    ],
  );
}
