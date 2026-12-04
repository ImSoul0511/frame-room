import { z } from 'zod';
import {
  messageInputSchema,
  briefContentSchema,
  milestoneInputSchema,
  decisionInputSchema,
  reviewInputSchema,
  selectionInputSchema,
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

export function proofingTerms(b: Booking & { serviceSnapshot?: unknown }) {
  const parsed = z
    .object({
      selectionQuota: z.number().int().min(0).max(200000).nullish(),
      revisionLimit: z.number().int().min(0).max(100).nullish(),
      retouchedCount: z.number().int().nonnegative().optional(),
      proofingMode: z.enum(['select', 'album', 'print']).optional(),
    })
    .safeParse(b.serviceSnapshot);
  const terms = parsed.data;
  return {
    quota: terms?.selectionQuota ?? Math.min(200, Math.max(1, terms?.retouchedCount ?? 5)),
    revisions: terms?.revisionLimit ?? 2,
    mode: terms?.proofingMode,
  };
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
  const b = await booking(tx, room.bookingId);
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
    const version = await createBrief(tx, b.id, d.proposedBy, {
      ...content,
      requirements: {
        ...content.requirements,
        ...d.changes.proposed,
        scheduledStart: d.changes.proposed.scheduledStart,
        scheduledEnd: d.changes.proposed.scheduledEnd,
      },
    });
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
  const sources = input.driveSelections ?? [];
  requireCondition(
    !(sources.length && driveNames.length) &&
      new Set(sources.map((s) => s.sourceId)).size === sources.length,
    422,
    'invalid_selection',
  );
  const count =
    input.imageIds.length + driveNames.length + sources.reduce((sum, s) => sum + s.names.length, 0);
  requireCondition(count <= 10000, 422, 'selection_quota');
  requireCondition(
    terms.mode === 'album' ||
      (terms.mode
        ? count === (g.round === 1 ? terms.quota : 0)
        : count > 0 && count <= terms.quota),
    422,
    'selection_quota',
  );
  const images = await tx.rows<{ id: string }>(
    'select id from gallery_images where gallery_id=$1 and id=any($2::uuid[])',
    [g.id, input.imageIds],
  );
  requireCondition(images.length === input.imageIds.length, 422, 'invalid_selection');
  const feedback = input.feedback ?? [];
  const feedbackImageIds = [...new Set(feedback.map((item) => item.imageId))];
  const feedbackImages = feedbackImageIds.length
    ? await tx.rows<{ id: string }>(
        'select id from gallery_images where gallery_id=$1 and id=any($2::uuid[])',
        [g.id, feedbackImageIds],
      )
    : [];
  requireCondition(
    feedbackImages.length === feedbackImageIds.length &&
      (terms.mode === 'album' ||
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
  if (g.round > 1)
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
  return tx.one("update galleries set status='selection_submitted' where id=$1 returning *", [
    g.id,
  ]);
}

export async function approveProof(tx: Transaction, bookingId: string, actorId: string) {
  const b = await booking(tx, bookingId, true);
  requireCondition(b.clientId === actorId);
  requireCondition(b.status === 'proofing', 422, 'selection_locked');
  return tx.one(
    `update galleries set approved_round=round where booking_id=$1 and status='selection_submitted'
      and revision_requested_at is null and ($2::boolean=false or round>=2) returning *`,
    [bookingId, proofingTerms(b).mode === 'print'],
  );
}
export async function reopenSelection(tx: Transaction, bookingId: string) {
  const b = await booking(tx, bookingId, true);
  await providerSide(tx, bookingId);
  requireCondition(b.status === 'proofing', 422, 'selection_locked');
  const gallery = await tx.one<{ round: number; revisionRequestedAt: string | null }>(
    "select * from galleries where booking_id=$1 and status='selection_submitted' for update",
    [bookingId],
  );
  requireCondition(
    gallery.round <=
      Math.max(proofingTerms(b).mode === 'print' ? 1 : 0, proofingTerms(b).revisions),
    422,
    'revision_limit',
  );
  requireCondition(gallery.revisionRequestedAt, 422, 'revision_request_required');
  const updated = await tx.one(
    "update galleries set status='open_for_selection',round=round+1,revision_requested_at=null,approved_round=null where booking_id=$1 returning *",
    [bookingId],
  );
  await tx.execute(
    `insert into gallery_selections(gallery_id,image_id,round,selected_by)
     select gallery_id,image_id,round+1,selected_by from gallery_selections where gallery_id=(
       select id from galleries where booking_id=$1) and round=$2`,
    [bookingId, gallery.round],
  );
  return updated;
}

export async function requestSelectionRevision(
  tx: Transaction,
  bookingId: string,
  actorId: string,
) {
  const b = await booking(tx, bookingId, true);
  requireCondition(b.clientId === actorId);
  requireCondition(b.status === 'proofing', 422, 'selection_locked');
  const gallery = await tx.one<{ round: number }>(
    "select round from galleries where booking_id=$1 and status='selection_submitted' for update",
    [bookingId],
  );
  requireCondition(
    gallery.round <=
      Math.max(proofingTerms(b).mode === 'print' ? 1 : 0, proofingTerms(b).revisions),
    422,
    'revision_limit',
  );
  return tx.one(
    'update galleries set approved_round=null,revision_requested_at=coalesce(revision_requested_at,now()) where booking_id=$1 returning *',
    [bookingId],
  );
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
    'select g.* from galleries g join gallery_images i on i.gallery_id=g.id where g.booking_id=$1 and i.id=$2 for update of g',
    [bookingId, input.imageId],
  );
  requireCondition(
    g.status === 'open_for_selection' && g.round === input.round,
    422,
    'selection_locked',
  );
  return tx.one(
    'insert into photo_feedback(image_id,round,author_id,note,x,y) values($1,$2,$3,$4,$5,$6) returning *',
    [input.imageId, input.round, actorId, input.note, input.x, input.y],
  );
}

export async function requireSubmittedSelection(tx: Transaction, bookingId: string) {
  const gallery = await tx.optional<{ round: number; approvedRound?: number | null }>(
    "select round from galleries where booking_id=$1 and status='selection_submitted' and revision_requested_at is null",
    [bookingId],
  );
  requireCondition(gallery, 422, 'selection_delivery_required');
  return gallery.round;
}
export async function requireApprovedProof(tx: Transaction, b: Booking) {
  const approved = await tx.optional(
    `select id from galleries where booking_id=$1
    and approved_round=round and revision_requested_at is null`,
    [b.id],
  );
  requireCondition(approved, 422, 'selection_delivery_required');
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
