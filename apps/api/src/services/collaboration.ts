import { z } from 'zod';
import { proofingTerms } from './proofing-terms.js';
export { proofingTerms } from './proofing-terms.js';
import {
  messageInputSchema,
  briefContentSchema,
  milestoneInputSchema,
  decisionInputSchema,
  reviewInputSchema,
  selectionInputSchema,
  isValidSelectionCount,
  canStageDelivery,
  proofingStage,
  photoFeedbackInputSchema,
  type Booking,
} from '@frameroom/shared';
import type { Transaction } from '../repositories/database.js';
import { access, booking, manageProvider, providerSide } from './access.js';
import { requireCondition } from '../lib/errors.js';
import { approveBrief, createBrief, proposedBookingSchedule } from './bookings.js';
import {
  findOrCreateConversation,
  persistMessage,
  type ConversationPair,
} from './conversations.js';

export async function openRoom(tx: Transaction, id: string, forMessage = false) {
  await access(tx, 'room', id);
  const roomBooking = await tx.one<{ bookingId: string }>(
    'select booking_id from shoot_rooms where id=$1',
    [id],
  );
  const current = await booking(tx, roomBooking.bookingId, true);
  requireCondition(
    ['confirmed', 'in_progress'].includes(current.status) ||
      (forMessage && ['proofing', 'delivered'].includes(current.status)),
    422,
    'room_closed',
  );
  await access(tx, 'room', id);
  const room = await tx.one<{ id: string; bookingId: string; status: string }>(
    'select * from shoot_rooms where id=$1 for update',
    [id],
  );
  requireCondition(room.status === 'open', 422, 'room_closed');
  return room;
}

type ProofingBooking = Pick<Booking, 'id'> & { serviceSnapshot?: unknown };
export function isRetouch(b: ProofingBooking) {
  const terms = proofingTerms(b);
  return terms.mode === 'select' && terms.quota > 0;
}

export async function selectedOriginal(tx: Transaction, bookingId: string, imageId: string) {
  const original = await tx.optional<{ caption: string }>(
    `select i.caption from galleries g
     join gallery_selections s on s.gallery_id=g.id and s.round=1
     join gallery_images i on i.id=s.image_id and i.gallery_id=g.id and i.original_image_id is null
     where g.booking_id=$1 and s.image_id=$2`,
    [bookingId, imageId],
  );
  requireCondition(original, 422, 'invalid_selection');
  return original;
}

async function includeRetouchTargets(
  tx: Transaction,
  galleryId: string,
  imageIds: string[],
  actorId: string,
) {
  if (!imageIds.length) return;
  // The first-round selection is the cumulative set of originals to retouch.
  // Feedback in later rounds can add another photo without removing prior picks.
  await tx.execute(
    `insert into gallery_selections(gallery_id,image_id,round,selected_by)
     select distinct i.gallery_id,coalesce(i.original_image_id,i.id),1,$3::uuid
     from gallery_images i where i.gallery_id=$1 and i.id=any($2::uuid[])
     on conflict do nothing`,
    [galleryId, imageIds, actorId],
  );
}
export async function sendMessage(
  tx: Transaction,
  userId: string,
  roomId: string,
  input: z.infer<typeof messageInputSchema>,
  submissionId: string,
) {
  await access(tx, 'room', roomId);
  const pair = await tx.one<ConversationPair>(
    'select b.client_id,b.photographer_id,b.studio_id from bookings b join shoot_rooms r on r.booking_id=b.id where r.id=$1',
    [roomId],
  );
  const conversation = await findOrCreateConversation(tx, pair);
  await openRoom(tx, roomId, true);
  return persistMessage(tx, userId, conversation.id, roomId, { ...input, submissionId });
}
export async function milestone(
  tx: Transaction,
  userId: string,
  roomId: string,
  input: z.infer<typeof milestoneInputSchema>,
) {
  const room = await openRoom(tx, roomId);
  await providerSide(tx, room.bookingId);
  return tx.one(
    'insert into room_milestones(room_id,title,due_at,created_by) values($1,$2,$3,$4) returning *',
    [roomId, input.title, input.dueAt, userId],
  );
}
export async function decision(
  tx: Transaction,
  userId: string,
  roomId: string,
  input: z.infer<typeof decisionInputSchema>,
) {
  const room = await openRoom(tx, roomId);
  if (input.changes) {
    const b = await booking(tx, room.bookingId);
    requireCondition(Date.parse(b.scheduledStart) > Date.now(), 422, 'booking_started');
    if (b.clientId !== userId) await manageProvider(tx, b.photographerId, b.studioId);
    const { quantity, notes } = input.changes;
    const schedule = proposedBookingSchedule(b, input.changes);
    return tx.one(
      'insert into room_decisions(room_id,title,description,proposed_by,changes,booking_version) values($1,$2,$3,$4,$5,$6) returning *',
      [
        roomId,
        input.title,
        input.description,
        userId,
        JSON.stringify({
          before: {
            scheduledStart: b.scheduledStart,
            scheduledEnd: b.scheduledEnd,
            quantity: b.quantity,
          },
          proposed: {
            ...(schedule.changed && {
              scheduledStart: schedule.scheduledStart,
              scheduledEnd: schedule.scheduledEnd,
            }),
            quantity,
            notes,
          },
        }),
        b.version,
      ],
    );
  }
  return tx.one(
    'insert into room_decisions(room_id,title,description,proposed_by) values($1,$2,$3,$4) returning *',
    [roomId, input.title, input.description, userId],
  );
}
export async function updateDecision(
  tx: Transaction,
  userId: string,
  roomId: string,
  id: string,
  status: string,
) {
  const room = await openRoom(tx, roomId);
  const b = await booking(tx, room.bookingId, true);
  const d = await tx.one<{
    proposedBy: string;
    status: string;
    bookingVersion?: number;
    changes?: { proposed: NonNullable<z.output<typeof decisionInputSchema>['changes']> };
  }>('select * from room_decisions where id=$1 and room_id=$2 for update', [id, roomId]);
  requireCondition(d.status === 'proposed', 409, 'decision_resolved');
  requireCondition(
    (d.proposedBy === b.clientId) !== (userId === b.clientId),
    403,
    'counterparty_required',
  );
  if (d.changes && status === 'agreed') {
    requireCondition(b.version === d.bookingVersion, 409, 'stale_version');
    if (b.clientId !== userId) await manageProvider(tx, b.photographerId, b.studioId);
    if (b.clientId !== d.proposedBy) {
      const owns = await tx.one<{ allowed: boolean }>(
        `select exists(
        select 1 from photographers where id=$1 and user_id=$3
        union all select 1 from studio_members where studio_id=$2 and user_id=$3 and role='manager'
      ) as allowed`,
        [b.photographerId, b.studioId, d.proposedBy],
      );
      requireCondition(owns.allowed);
    }
    const agreed = await tx.one<{ content: unknown }>(
      'select content from brief_versions where booking_id=$1 and version=$2',
      [b.id, b.agreedBriefVersion],
    );
    const content = briefContentSchema.parse(agreed.content);
    requireCondition(content.requirements, 422, 'brief_required');
    const version = await createBrief(
      tx,
      b.id,
      d.proposedBy,
      {
        ...content,
        requirements: {
          ...content.requirements,
          ...d.changes.proposed,
          scheduledStart: d.changes.proposed.scheduledStart,
          scheduledEnd: d.changes.proposed.scheduledEnd,
        },
      },
      'agreedDecision',
    );
    await approveBrief(tx, b.id, version.id, userId);
  }
  return tx.one(
    'update room_decisions set status=$2,resolved_by=$3,resolved_at=now() where id=$1 returning *',
    [id, status, userId],
  );
}
export async function submitSelection(
  tx: Transaction,
  userId: string,
  bookingId: string,
  input: z.infer<typeof selectionInputSchema>,
) {
  const b = await booking(tx, bookingId, true);
  requireCondition(b.clientId === userId);
  const g = await tx.one<{ id: string; status: string; round: number }>(
    'select * from galleries where booking_id=$1 for update',
    [bookingId],
  );
  requireCondition(
    b.status === 'proofing' && g.status === 'open_for_selection',
    422,
    'selection_locked',
  );
  const terms = proofingTerms(b);
  const driveNames = input.drivePhotoNames ?? [];
  requireCondition(input.round === undefined || input.round === g.round, 409, 'stale_version');
  const review = terms.mode === 'album' || terms.quota === 0 || (terms.mode && g.round > 1);
  const hasNotes = Boolean(input.feedback?.length || input.albumNote?.trim());
  if (input.skipRetouch) {
    requireCondition(
      isRetouch(b) &&
        g.round === 1 &&
        input.round === 1 &&
        !input.approve &&
        !hasNotes &&
        !input.imageIds.length &&
        !driveNames.length &&
        !input.driveSelections?.length,
      422,
      'invalid_selection',
    );
    return tx.one(
      `update galleries set status='selection_submitted',approved_round=round where id=$1 returning *`,
      [g.id],
    );
  }
  if (input.approve)
    requireCondition(
      review && input.round === g.round && !hasNotes && !(terms.mode === 'print' && g.round === 1),
      422,
      'invalid_selection',
    );
  const sources = input.driveSelections ?? [];
  requireCondition(
    !(sources.length && driveNames.length) &&
      new Set(sources.map((s) => s.sourceId)).size === sources.length,
    422,
    'invalid_selection',
  );
  const count =
    input.imageIds.length + driveNames.length + sources.reduce((sum, s) => sum + s.names.length, 0);
  requireCondition(isValidSelectionCount(count, terms, g.round), 422, 'selection_quota');
  if (review && !input.approve) requireCondition(hasNotes, 422, 'feedback_required');
  const images = await tx.rows<{ id: string }>(
    'select id from gallery_images where gallery_id=$1 and id=any($2::uuid[])',
    [g.id, input.imageIds],
  );
  requireCondition(images.length === input.imageIds.length, 422, 'invalid_selection');
  const feedback = input.feedback ?? [];
  const feedbackImageIds = [...new Set(feedback.map((item) => item.imageId))];
  const feedbackImages = feedbackImageIds.length
    ? await tx.rows<{ id: string }>(
        'select id from gallery_images where gallery_id=$1 and id=any($2::uuid[]) and proof_round<=$3',
        [g.id, feedbackImageIds, g.round],
      )
    : [];
  requireCondition(
    feedbackImages.length === feedbackImageIds.length &&
      (terms.mode === 'album' ||
        terms.quota === 0 ||
        g.round > 1 ||
        feedbackImageIds.every((id) => input.imageIds.includes(id))),
    422,
    'invalid_selection',
  );
  const drive =
    driveNames.length || (terms.mode && g.round > 1)
      ? await tx.optional<{ url: string }>(
          `select url from gallery_drive_sources where gallery_id=$1 and round=$2 and
             ($3::boolean=false or (select count(*) from gallery_drive_sources where gallery_id=$1 and round=$2)=1) limit 1`,
          [g.id, g.round, Boolean(driveNames.length)],
        )
      : undefined;
  if (driveNames.length) {
    requireCondition(
      drive && new Set(driveNames).size === driveNames.length,
      422,
      'invalid_selection',
    );
  }
  if (terms.mode && g.round > 1 && !drive) {
    const revisions = await tx.optional(
      'select id from gallery_images where gallery_id=$1 and proof_round=$2 limit 1',
      [g.id, g.round],
    );
    requireCondition(revisions, 422, 'gallery_required');
  }
  if (input.albumNote)
    await tx.execute(
      'insert into gallery_round_notes values($1,$2,$3) on conflict(gallery_id,round) do update set note=excluded.note',
      [g.id, g.round, input.albumNote],
    );
  if (g.round > 1 && !isRetouch(b))
    await tx.execute('delete from gallery_selections where gallery_id=$1 and round=$2', [
      g.id,
      g.round,
    ]);
  for (const image of images)
    await tx.execute(
      'insert into gallery_selections(gallery_id,image_id,round,selected_by) values($1,$2,$3,$4)',
      [g.id, image.id, g.round, userId],
    );
  for (const item of feedback)
    await tx.execute(
      'insert into photo_feedback(image_id,round,author_id,note,x,y) values($1,$2,$3,$4,$5,$6)',
      [item.imageId, g.round, userId, item.note, item.x, item.y],
    );
  if (isRetouch(b) && g.round > 1) await includeRetouchTargets(tx, g.id, feedbackImageIds, userId);
  for (const source of sources) {
    requireCondition(new Set(source.names).size === source.names.length, 422, 'invalid_selection');
    const saved = await tx.optional(
      'update gallery_drive_sources set selected_names=$4 where gallery_id=$1 and round=$2 and id=$3 returning id',
      [g.id, g.round, source.sourceId, source.names],
    );
    requireCondition(saved, 422, 'invalid_selection');
  }
  if (driveNames.length)
    await tx.execute(
      'update gallery_drive_sources set selected_names=$3 where gallery_id=$1 and round=$2',
      [g.id, g.round, driveNames],
    );
  const requestNextRound = Boolean(
    terms.mode && g.round > 1 && hasNotes && g.round <= terms.revisions,
  );
  const submitted = await tx.one(
    `update galleries set status='selection_submitted',
      approved_round=case when $2 then round end,
      revision_requested_at=case when $3 then now() else revision_requested_at end
      where id=$1 returning *`,
    [g.id, Boolean(input.approve), requestNextRound],
  );
  if (requestNextRound)
    await tx.execute("select private.notify_booking_parties($1,'proofRevisionRequested',$2)", [
      bookingId,
      userId,
    ]);
  if (input.approve) await stageApprovedRetouches(tx, b, g.round);
  return submitted;
}

// Resolve the newest edit before joining its original. A missing file must
// never fall back to a previous edit or make an incomplete set look ready.
async function stageApprovedRetouches(tx: Transaction, b: ProofingBooking, round: number) {
  if (round < 2 || !isRetouch(b)) return;
  await tx.execute(
    `with latest as (
    select distinct on (s.image_id) s.image_id,i.storage_path
    from galleries g join gallery_selections s on s.gallery_id=g.id and s.round=1
    join gallery_images i on i.gallery_id=g.id and i.original_image_id=s.image_id and i.proof_round<=g.round
    where g.booking_id=$1 and g.round=$2 and g.approved_round=g.round
      and not exists (select 1 from gallery_drive_sources src where src.gallery_id=g.id
        and (src.round=g.round or (src.round=1 and cardinality(src.selected_names)>0)))
    order by s.image_id,i.proof_round desc
  ), ready as (
    select l.image_id,o.* from latest l join private.retouch_originals o
      on o.preview_path=l.storage_path and o.booking_id=$1
    join storage.objects f on f.bucket_id='deliveries' and f.name=o.storage_path
  )
  insert into deliveries(booking_id,selection_round,original_image_id,storage_path,file_name,mime_type,size_bytes)
    select booking_id,$2,image_id,storage_path,file_name,mime_type,size_bytes from ready
    where (select count(*) from ready)=(select count(*) from gallery_selections s
      join galleries g on g.id=s.gallery_id where g.booking_id=$1 and s.round=1)
      and not exists (select 1 from deliveries d where d.booking_id=$1 and d.selection_round=$2)
    on conflict(storage_path) do update set selection_round=excluded.selection_round
      where deliveries.booking_id=excluded.booking_id and deliveries.original_image_id=excluded.original_image_id`,
    [b.id, round],
  );
}

export async function approveProof(tx: Transaction, bookingId: string, actorId: string) {
  const b = await booking(tx, bookingId, true);
  requireCondition(b.clientId === actorId);
  requireCondition(b.status === 'proofing', 422, 'selection_locked');
  const approved = await tx.one<{ round: number }>(
    `update galleries set approved_round=round where booking_id=$1 and status='selection_submitted'
      and revision_requested_at is null and approved_round is distinct from round
      and ($2::boolean=false or round>=2) returning *`,
    [bookingId, proofingTerms(b).mode === 'print'],
  );
  await stageApprovedRetouches(tx, b, approved.round);
  await tx.execute("select private.notify_booking_parties($1,'proofApproved',$2)", [
    bookingId,
    actorId,
  ]);
  return approved;
}
export async function reopenSelection(tx: Transaction, bookingId: string) {
  const b = await booking(tx, bookingId, true);
  await providerSide(tx, bookingId);
  requireCondition(b.status === 'proofing', 422, 'selection_locked');
  const gallery = await tx.one<{
    id: string;
    round: number;
    revisionRequestedAt: string | null;
    approvedRound: number | null;
  }>("select * from galleries where booking_id=$1 and status='selection_submitted' for update", [
    bookingId,
  ]);
  requireCondition(
    gallery.round <=
      Math.max(proofingTerms(b).mode === 'print' ? 1 : 0, proofingTerms(b).revisions),
    422,
    'revision_limit',
  );
  // Feedback already submitted before automatic revision requests was introduced
  // must still let the provider prepare the next proof.
  const submittedFeedback =
    !gallery.revisionRequestedAt && gallery.round > 1 && gallery.approvedRound !== gallery.round
      ? await tx.optional(
          `select g.id from galleries g where g.id=$1 and (
            exists(select 1 from photo_feedback f join gallery_images i on i.id=f.image_id
              where i.gallery_id=g.id and f.round=g.round)
            or exists(select 1 from gallery_round_notes n where n.gallery_id=g.id
              and n.round=g.round and length(trim(n.note))>0))`,
          [gallery.id],
        )
      : undefined;
  requireCondition(
    gallery.revisionRequestedAt || submittedFeedback,
    422,
    'revision_request_required',
  );
  const updated = await tx.one(
    'update galleries set status=$2,round=round+1,revision_requested_at=null,approved_round=null where booking_id=$1 returning *',
    [bookingId, proofingTerms(b).mode ? 'draft' : 'open_for_selection'],
  );
  await tx.execute(
    `insert into gallery_selections(gallery_id,image_id,round,selected_by)
     select gallery_id,image_id,$3,selected_by from gallery_selections where gallery_id=(
       select id from galleries where booking_id=$1) and round=$2`,
    [bookingId, isRetouch(b) ? 1 : gallery.round, gallery.round + 1],
  );
  return updated;
}

export async function publishProof(tx: Transaction, bookingId: string, round: number) {
  const b = await booking(tx, bookingId, true);
  await providerSide(tx, bookingId);
  requireSubmissionStart(b.scheduledStart);
  requireCondition(b.status === 'proofing' && round > 1, 422, 'gallery_locked');
  const draft = await tx.optional<{ id: string }>(
    "select id from galleries where booking_id=$1 and round=$2 and status='draft' for update",
    [bookingId, round],
  );
  requireCondition(draft, 409, 'stale_version');
  const published = await tx.optional(
    `update galleries set status='open_for_selection' where id=$1 and (
      exists (select 1 from gallery_images where gallery_id=$1 and proof_round=$2)
      or exists (select 1 from gallery_drive_sources where gallery_id=$1 and round=$2)
    ) returning *`,
    [draft.id, round],
  );
  requireCondition(published, 422, 'gallery_required');
  await tx.execute(
    "insert into notifications(recipient_id,booking_id,event) values($1,$2,'revisedProofReady')",
    [b.clientId, bookingId],
  );
  return published;
}

// Only a first-round retouch approval without local or Drive picks means keep the originals.
export const skippedRetouchSql = `(g.round=1 and g.approved_round is not distinct from 1
  and not exists(select 1 from gallery_selections s where s.gallery_id=g.id and s.round=1)
  and not exists(select 1 from gallery_drive_sources d where d.gallery_id=g.id and d.round=1 and cardinality(d.selected_names)>0))`;

export async function requestSelectionRevision(
  tx: Transaction,
  bookingId: string,
  actorId: string,
) {
  const b = await booking(tx, bookingId, true);
  requireCondition(b.clientId === actorId);
  requireCondition(b.status === 'proofing', 422, 'selection_locked');
  const gallery = await tx.one<{ round: number; skipped: boolean }>(
    `select round,${skippedRetouchSql} as skipped from galleries g where booking_id=$1 and status='selection_submitted' for update`,
    [bookingId],
  );
  requireCondition(
    gallery.round <=
      Math.max(proofingTerms(b).mode === 'print' ? 1 : 0, proofingTerms(b).revisions),
    422,
    'revision_limit',
  );
  requireCondition(!gallery.skipped || !isRetouch(b), 422, 'selection_locked');
  const requested = await tx.one(
    'update galleries set approved_round=null,revision_requested_at=now() where booking_id=$1 and revision_requested_at is null returning *',
    [bookingId],
  );
  await tx.execute("select private.notify_booking_parties($1,'proofRevisionRequested',$2)", [
    bookingId,
    actorId,
  ]);
  return requested;
}

export async function addPhotoFeedback(
  tx: Transaction,
  bookingId: string,
  actorId: string,
  input: z.output<typeof photoFeedbackInputSchema>,
) {
  const b = await booking(tx, bookingId, true);
  requireCondition(b.clientId === actorId);
  requireCondition(b.status === 'proofing', 422, 'selection_locked');
  const g = await tx.one<{ id: string; round: number; status: string }>(
    `select g.* from galleries g join gallery_images i on i.gallery_id=g.id
     where g.booking_id=$1 and i.id=$2 and i.proof_round<=g.round for update of g`,
    [bookingId, input.imageId],
  );
  requireCondition(
    g.status === 'open_for_selection' && g.round === input.round,
    422,
    'selection_locked',
  );
  const saved = await tx.one(
    'insert into photo_feedback(image_id,round,author_id,note,x,y) values($1,$2,$3,$4,$5,$6) returning *',
    [input.imageId, input.round, actorId, input.note, input.x, input.y],
  );
  if (isRetouch(b) && g.round > 1) await includeRetouchTargets(tx, g.id, [input.imageId], actorId);
  return saved;
}

export async function requireDeliveryRound(tx: Transaction, b: ProofingBooking) {
  const gallery = await tx.optional<{ round: number; approvedRound?: number | null }>(
    "select round,approved_round from galleries where booking_id=$1 and status='selection_submitted' and revision_requested_at is null",
    [b.id],
  );
  requireCondition(
    gallery &&
      canStageDelivery(
        proofingStage(proofingTerms(b), { ...gallery, status: 'selection_submitted' }),
      ),
    422,
    'selection_delivery_required',
  );
  return gallery.round;
}
export async function review(
  tx: Transaction,
  userId: string,
  bookingId: string,
  input: z.infer<typeof reviewInputSchema>,
) {
  const b = await booking(tx, bookingId, true);
  requireCondition(b.clientId === userId);
  requireCondition(b.status === 'completed', 422, 'booking_not_completed');
  return tx.one(
    'insert into reviews(booking_id,author_id,photographer_id,studio_id,rating,comment) values($1,$2,$3,$4,$5,$6) returning *',
    [
      bookingId,
      userId,
      b.studioId &&
      (await tx.optional('select booking_id from booking_attendance where booking_id=$1 limit 1', [
        bookingId,
      ]))
        ? null
        : (b.assignedPhotographerId ?? b.photographerId),
      b.studioId,
      input.rating,
      input.comment,
    ],
  );
}
export function requireSubmissionStart(start: string) {
  requireCondition(Date.parse(start) <= Date.now(), 422, 'submission_too_early');
}
