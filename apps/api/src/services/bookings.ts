import { z } from 'zod';
import {
  bookingInputSchema,
  completionHoldInputSchema,
  scheduleInputSchema,
  transitionInputSchema,
  briefContentSchema,
  initialBookingInputSchema,
  assignmentInputSchema,
  bookingDeliveryDeadlines,
  bookingDurationMinutes,
  bookingSchedule,
  deliveryTermsSchema,
  maxBookingDurationMinutes,
  quoteInputSchema,
  type Booking,
  type BookingCompletion,
  type CreativeProject,
  type Service,
} from '@frameroom/shared';
import type { Transaction } from '../repositories/database.js';
import { booking, manageProvider, project, providerSide } from './access.js';
import { requireCondition } from '../lib/errors.js';
import { isRetouch, proofingTerms, skippedRetouchSql } from './collaboration.js';
import { bookingEvent } from './booking-event.js';
import { portfolioSamples } from './portfolio-samples.js';
import { postBookingInvitation } from './conversations.js';

type BookingScope = Pick<Service, 'genre' | 'photoCount' | 'retouchedCount' | 'revisionLimit'>;

export async function createBooking(
  tx: Transaction,
  userId: string,
  input: Omit<z.infer<typeof bookingInputSchema>, 'serviceId'> & { serviceId?: string },
) {
  const p = await project(tx, input.projectId, true);
  requireCondition(p.ownerId === userId);
  // The insert trigger snapshots the first roster. Provider-specific indexes
  // serialize duplicate requests, including the quote and assistant paths.
  if (input.quoteId)
    await tx.one(
      'select c.id from conversations c join conversation_quotes q on q.conversation_id=c.id where q.id=$1 and c.client_id=$2 for update of c',
      [input.quoteId, userId],
    );
  const quote = input.quoteId
    ? await tx.one<{
        conversationId: string;
        photographerId: string | null;
        studioId: string | null;
        terms: unknown;
      }>(
        `select q.conversation_id,c.photographer_id,c.studio_id,q.terms
       from conversation_quotes q join conversations c on c.id=q.conversation_id
       where q.id=$1 and c.client_id=$2
         and private.provider_visible(c.photographer_id,c.studio_id)
         and q.version=(select max(version) from conversation_quotes where conversation_id=c.id)
       `,
        [input.quoteId, userId],
      )
    : undefined;
  const terms = quote ? quoteInputSchema.parse(quote.terms) : undefined;
  const s =
    quote && terms
      ? {
          ...terms,
          id: null,
          photographerId: quote.photographerId,
          studioId: quote.studioId,
          ownerType: quote.studioId ? 'studio' : 'photographer',
        }
      : await tx.one<Service>(
          `select s.* from services s where id=$1 and is_active and deleted_at is null and private.provider_visible(photographer_id,studio_id) for share`,
          [input.serviceId],
        );
  if (s.photographerId) {
    const confirmed = await tx.optional(
      "select id from bookings where project_id=$1 and status='confirmed' and photographer_id is distinct from $2 limit 1",
      [p.id, s.photographerId],
    );
    requireCondition(!confirmed, 409, 'roster_ineligible');
  }
  const own = await tx.one<{ own: boolean }>('select private.owns_provider($1,$2) as own', [
    s.photographerId,
    s.studioId,
  ]);
  requireCondition(!own.own, 422, 'self_booking');
  const addons = s.id
    ? await tx.rows<{ id: string; name: string; price: number }>(
        'select id,name,price from service_add_ons where id=any($1::uuid[]) and service_id=$2 and is_active and deleted_at is null for share',
        [input.addOnIds, s.id],
      )
    : [];
  requireCondition(addons.length === input.addOnIds.length, 422, 'invalid_add_on');
  const quantity = terms?.quantity ?? input.quantity ?? 1;
  const total = s.price * quantity + addons.reduce((sum, addon) => sum + addon.price, 0);
  requireCondition(total <= 2147483647, 422, 'invalid_input');
  const duration = bookingDurationMinutes(s, quantity);
  const start = Date.parse(input.scheduledStart);
  const end = start + duration * 60000;
  requireCondition(
    start > Date.now() &&
      duration <= maxBookingDurationMinutes &&
      (!input.scheduledEnd ||
        Date.parse(input.scheduledEnd) - start <= maxBookingDurationMinutes * 60000),
    422,
    'invalid_interval',
  );
  requireCondition(
    !input.scheduledEnd || Date.parse(input.scheduledEnd) === end,
    422,
    'service_duration_mismatch',
  );
  requireCondition(
    s.photoCount * quantity <= 10000 &&
      s.retouchedCount * quantity <= 10000 &&
      (s.selectionQuota ?? 0) * quantity <= 10000,
    422,
    'invalid_input',
  );
  if (s.photographerId) {
    const conflict = await tx.optional(
      "select id from schedule_entries where photographer_id=$1 and during && tstzrange($2,$3,'[)') limit 1",
      [s.photographerId, new Date(start).toISOString(), new Date(end).toISOString()],
    );
    requireCondition(!conflict, 409, 'slot_overlap');
  }
  const result = await tx.one<Booking & { serviceSnapshot?: BookingScope }>(
    `insert into bookings(client_id,project_id,service_id,owner_type,photographer_id,studio_id,assigned_photographer_id,scheduled_start,scheduled_end,total_price,service_name,service_snapshot,note,quote_id,quantity)
    values($1,$2,$3,$4,$5,$6,$5,$7,$8,$9,$10,$11,$12,$13,$14) returning *`,
    [
      userId,
      p.id,
      s.id,
      s.ownerType,
      s.photographerId,
      s.studioId,
      input.scheduledStart,
      new Date(end).toISOString(),
      total,
      s.name,
      JSON.stringify({
        ...s,
        deliveryDays: s.deliveryDays ?? null,
        highlightsDays: s.highlightsDays ?? null,
        addOns: addons,
        unitPhotoCount: s.photoCount,
        unitRetouchedCount: s.retouchedCount,
        unitSelectionQuota: s.selectionQuota ?? Math.min(200, s.retouchedCount),
        photoCount: s.photoCount * quantity,
        retouchedCount: s.retouchedCount * quantity,
        selectionQuota: (s.selectionQuota ?? Math.min(200, s.retouchedCount)) * quantity,
        proofingMode:
          s.proofingMode ?? (s.genre === 'event' || s.genre === 'yearbook' ? 'album' : 'select'),
        revisionLimit: s.revisionLimit ?? 2,
      }),
      input.note,
      input.quoteId ?? null,
      quantity,
    ],
  );
  for (const addon of addons) {
    await tx.execute(
      'insert into booking_add_ons(booking_id,add_on_id,name,quantity,unit_price) values($1,$2,$3,1,$4)',
      [result.id, addon.id, addon.name, addon.price],
    );
  }
  await tx.execute('update creative_projects set version=version+1 where id=$1', [p.id]);
  await postBookingInvitation(tx, result.id);
  return result;
}

export async function requestBooking(
  tx: Transaction,
  userId: string,
  input: z.output<typeof initialBookingInputSchema>,
  requestKey: string,
) {
  await tx.execute('select pg_advisory_xact_lock(hashtextextended($1, 0))', [
    `booking:${userId}:${requestKey}`,
  ]);
  const existing = await tx.optional<Booking>(
    'select * from bookings where client_id=$1 and request_key=$2',
    [userId, requestKey],
  );
  if (existing) return existing;
  if (input.quoteId) {
    await tx.execute('select pg_advisory_xact_lock(hashtextextended($1, 0))', [
      `quote:${input.quoteId}`,
    ]);
    const accepted = await tx.optional<Booking>(
      'select * from bookings where quote_id=$1 and client_id=$2',
      [input.quoteId, userId],
    );
    if (accepted) return accepted;
  }
  requireCondition(Date.parse(input.scheduledStart) > Date.now(), 422, 'invalid_interval');
  const projectId =
    input.projectId ??
    (
      await tx.one<{ id: string }>(
        'insert into creative_projects(owner_id,title,idea) values($1,$2,$3) returning id',
        [userId, input.brief.title, input.brief.concept],
      )
    ).id;
  const created = await createBooking(tx, userId, { ...input, projectId });
  const scope = created.serviceSnapshot;
  await tx.execute('update bookings set request_key=$2 where id=$1', [created.id, requestKey]);
  await createBrief(
    tx,
    created.id,
    userId,
    {
      ...input.brief,
      requirements: {
        ...input.brief.requirements,
        quantity: created.quantity ?? input.quantity ?? 1,
        ...(scope && {
          genre: scope.genre,
          photoCount: scope.photoCount,
          retouchedCount: scope.retouchedCount,
          revisionLimit: scope.revisionLimit ?? 2,
          budget: created.totalPrice,
        }),
        scheduledStart: created.scheduledStart,
        scheduledEnd: created.scheduledEnd,
      },
    },
    'initialRequest',
  );
  return created;
}
export async function transition(
  tx: Transaction,
  id: string,
  input: z.infer<typeof transitionInputSchema>,
) {
  if (input.to === 'proofing' || input.to === 'delivered') {
    const current = await booking(tx, id, true);
    if (current.studioId) {
      await providerSide(tx, id);
      await tx.execute(
        `insert into booking_attendance(booking_id,photographer_id)
         select $1,t.photographer_id from booking_team t
         where t.booking_id=$1 and not exists
           (select 1 from booking_attendance a where a.booking_id=$1)
         on conflict do nothing`,
        [id],
      );
      if (current.assignedPhotographerId)
        await tx.execute(
          `insert into booking_attendance(booking_id,photographer_id)
           select $1,$2 where not exists
             (select 1 from booking_attendance where booking_id=$1)
           on conflict do nothing`,
          [id, current.assignedPhotographerId],
        );
    }
  }
  return tx.one<Booking>('select * from public.frameroom_transition($1,$2,$3,$4,$5,$6,$7,$8)', [
    id,
    input.to,
    input.version,
    input.reason,
    input.scheduledStart ?? null,
    input.scheduledEnd ?? null,
    input.assignedPhotographerId ?? null,
    input.resourceIds,
  ]);
}

export async function acceptBooking(
  tx: Transaction,
  id: string,
  actorId: string,
  input: { version: number; briefId: string; photographerIds?: string[]; resourceIds?: string[] },
) {
  const b = await booking(tx, id, true);
  await manageProvider(tx, b.photographerId, b.studioId);
  requireCondition(b.version === input.version, 409, 'stale_version');
  requireCondition(b.status === 'pending', 422, 'invalid_transition');
  requireCondition(Boolean(b.studioId) || !input.photographerIds, 422, 'invalid_assignment');
  const latest = await tx.optional<{
    id: string;
    status: string;
    clientApproved: boolean;
    providerApproved: boolean;
  }>(
    'select id,status,client_approved,provider_approved from brief_versions where booking_id=$1 order by version desc limit 1',
    [id],
  );
  requireCondition(latest?.id === input.briefId, 409, 'stale_brief');
  requireCondition(latest.clientApproved && latest.status === 'open', 422, 'brief_required');

  if (!latest.providerApproved) await approveBrief(tx, id, latest.id, actorId);
  const current = await booking(tx, id);
  const assigned = input.photographerIds
    ? await updateTeam(tx, id, actorId, {
        photographerIds: input.photographerIds,
        version: current.version,
        reason: '',
      })
    : current;
  return transition(tx, id, {
    version: assigned.version,
    to: 'confirmed',
    reason: '',
    resourceIds: input.resourceIds ?? [],
  });
}

async function reservedResources(tx: Transaction, id: string) {
  const rows = await tx.rows<{ resourceId: string }>(
    'select resource_id from booking_resources where booking_id=$1',
    [id],
  );
  return rows.map((row) => row.resourceId);
}

export async function reschedule(
  tx: Transaction,
  id: string,
  input: z.infer<typeof scheduleInputSchema>,
) {
  const current = await booking(tx, id, true);
  requireBeforeShoot(current);
  return tx.one<Booking>('select * from public.frameroom_reschedule($1,$2,$3,$4,$5,$6)', [
    id,
    input.version,
    input.scheduledStart,
    input.scheduledEnd,
    input.assignedPhotographerId ?? null,
    input.resourceIds ?? (await reservedResources(tx, id)),
  ]);
}

export async function assignPhotographer(
  tx: Transaction,
  id: string,
  actorId: string,
  input: z.output<typeof assignmentInputSchema> & { reason?: string },
) {
  const b = await booking(tx, id, true);
  requireCondition(b.studioId, 422, 'invalid_assignment');
  await manageProvider(tx, null, b.studioId);
  const replacement = Boolean(input.reason);
  requireCondition(b.version === input.version, 409, 'stale_version');
  requireCondition(
    replacement
      ? ['confirmed', 'in_progress'].includes(b.status) && b.assignedPhotographerId
      : b.status === 'pending',
    422,
    'invalid_assignment',
  );
  if (!replacement) {
    const latest = await tx.optional<{
      clientApproved: boolean;
      providerApproved: boolean;
      status: string;
    }>(
      'select client_approved,provider_approved,status from brief_versions where booking_id=$1 order by version desc limit 1',
      [id],
    );
    requireCondition(
      latest?.status === 'open' && latest.clientApproved && latest.providerApproved,
      422,
      'brief_required',
    );
  }
  requireCondition(b.assignedPhotographerId !== input.photographerId, 422, 'invalid_assignment');
  await tx.one('select id from studios where id=$1 and deleted_at is null for update', [
    b.studioId,
  ]);
  await manageProvider(tx, null, b.studioId);
  const eligible = await tx.optional(
    `select p.id from studio_members m join photographers p on p.user_id=m.user_id
     where m.studio_id=$1 and p.id=$2 and not p.is_hidden`,
    [b.studioId, input.photographerId],
  );
  requireCondition(eligible, 422, 'invalid_assignment');
  await tx.execute('delete from booking_team where booking_id=$1 and photographer_id=$2', [
    id,
    b.assignedPhotographerId,
  ]);
  await tx.execute('insert into booking_team values($1,$2) on conflict do nothing', [
    id,
    input.photographerId,
  ]);
  if (replacement) {
    const resources = await reservedResources(tx, id);
    await tx.execute('select private.reserve_booking($1,$2,$3,$4,$5)', [
      id,
      b.scheduledStart,
      b.scheduledEnd,
      input.photographerId,
      resources,
    ]);
  } else {
    const conflict = await tx.optional(
      "select id from schedule_entries where photographer_id=$1 and during && tstzrange($2,$3,'[)') limit 1",
      [input.photographerId, b.scheduledStart, b.scheduledEnd],
    );
    requireCondition(!conflict, 409, 'slot_overlap');
  }
  const updated = await tx.one<Booking>(
    'update bookings set assigned_photographer_id=$2,version=version+1 where id=$1 returning *',
    [id, input.photographerId],
  );
  await bookingEvent(
    tx,
    id,
    actorId,
    replacement ? 'reassigned' : 'assigned',
    {
      previousPhotographerId: b.assignedPhotographerId,
      photographerId: input.photographerId,
      reason: input.reason ?? '',
      validation: 'eligible',
    },
    'assignmentUpdated',
  );
  if (b.assignedPhotographerId)
    await tx.execute(
      `insert into notifications(recipient_id,booking_id,event)
     select user_id,null,'assignmentUpdated' from photographers where id=$1 and user_id<>$2`,
      [b.assignedPhotographerId, actorId],
    );
  return updated;
}

export async function availablePhotographers(
  tx: Transaction,
  id: string,
  attendance = false,
  forAcceptance = false,
) {
  const b = await booking(tx, id);
  requireCondition(b.studioId, 422, 'invalid_assignment');
  await manageProvider(tx, null, b.studioId);
  if (attendance)
    return tx.rows(
      `with eligible as (
      select photographer_id as id from booking_team where booking_id=$1
      union select jsonb_array_elements_text(details->'previousPhotographerIds')::uuid
        from private.booking_events where booking_id=$1 and event='reassigned'
      union select (details->>'previousPhotographerId')::uuid
        from private.booking_events where booking_id=$1 and event='reassigned'
    ) select p.id,p.display_name,true as is_available,
      case when exists (select 1 from booking_attendance where booking_id=$1)
        then exists (select 1 from booking_attendance where booking_id=$1 and photographer_id=p.id)
        else exists (select 1 from booking_team where booking_id=$1 and photographer_id=p.id)
      end as is_assigned
    from eligible e join photographers p on p.id=e.id order by p.display_name,p.id`,
      [id],
    );
  const latest =
    forAcceptance && b.status === 'pending'
      ? await tx.optional<{ content: unknown }>(
          'select content from brief_versions where booking_id=$1 order by version desc limit 1',
          [id],
        )
      : undefined;
  const scope = briefContentSchema.safeParse(latest?.content).data?.requirements;
  return tx.rows(
    `select p.id,p.display_name, busy.conflicts='[]'::jsonb as is_available, busy.conflicts,
      exists (select 1 from booking_team t where t.booking_id=$2 and t.photographer_id=p.id) as is_assigned
    from studio_members m join photographers p on p.user_id=m.user_id
    cross join lateral (
      select coalesce(jsonb_agg(jsonb_build_object('start',lower(e.during),'end',upper(e.during))
        order by lower(e.during)), '[]'::jsonb) as conflicts
      from schedule_entries e where e.photographer_id=p.id and e.booking_id is distinct from $2::uuid
        and e.during && tstzrange($3,$4,'[)')
    ) busy
     where m.studio_id=$1 and not p.is_hidden order by p.display_name,p.id`,
    [
      b.studioId,
      id,
      scope?.scheduledStart ?? b.scheduledStart,
      scope?.scheduledEnd ?? b.scheduledEnd,
    ],
  );
}

export async function availableResources(tx: Transaction, id: string) {
  const b = await booking(tx, id);
  requireCondition(b.studioId, 422, 'invalid_assignment');
  await manageProvider(tx, null, b.studioId);
  const latest = await tx.optional<{ content: unknown }>(
    'select content from brief_versions where booking_id=$1 order by version desc limit 1',
    [id],
  );
  const scope =
    b.status === 'pending'
      ? briefContentSchema.safeParse(latest?.content).data?.requirements
      : undefined;
  return tx.rows(
    `select r.id,r.name,r.type,not exists (
       select 1 from schedule_entries e where e.resource_id=r.id and e.booking_id is distinct from $2::uuid
         and e.during && tstzrange($3,$4,'[)')
     ) as is_available from studio_resources r where r.studio_id=$1 and r.is_active
       and r.deleted_at is null order by r.type,r.name,r.id`,
    [
      b.studioId,
      id,
      scope?.scheduledStart ?? b.scheduledStart,
      scope?.scheduledEnd ?? b.scheduledEnd,
    ],
  );
}

export async function updateTeam(
  tx: Transaction,
  id: string,
  actorId: string,
  input: { photographerIds: string[]; resourceIds?: string[]; version: number; reason: string },
) {
  const b = await booking(tx, id, true);
  requireCondition(
    b.studioId && ['pending', 'confirmed', 'in_progress'].includes(b.status),
    422,
    'invalid_assignment',
  );
  await tx.one('select id from studios where id=$1 and deleted_at is null for update', [
    b.studioId,
  ]);
  await manageProvider(tx, null, b.studioId);
  requireCondition(b.version === input.version, 409, 'stale_version');
  const pending = b.status === 'pending';
  requireCondition(!pending || !input.resourceIds?.length, 422, 'invalid_assignment');
  requireCondition(pending || input.reason, 422, 'reason_required');
  const candidates = (await availablePhotographers(tx, id)) as {
    id: string;
    isAvailable: boolean;
    isAssigned: boolean;
  }[];
  const eligible = input.photographerIds.every((id) =>
    candidates.some((person) => person.id === id),
  );
  requireCondition(eligible, 422, 'invalid_assignment');
  requireCondition(
    input.photographerIds.every((id) =>
      candidates.some((person) => person.id === id && person.isAvailable),
    ),
    409,
    'slot_overlap',
  );
  if (pending) {
    const latest = await tx.optional<{ ready: boolean }>(
      "select status='open' and client_approved and provider_approved as ready from brief_versions where booking_id=$1 order by version desc limit 1",
      [id],
    );
    requireCondition(latest?.ready, 422, 'brief_required');
  }
  await tx.execute('delete from booking_team where booking_id=$1', [id]);
  await tx.execute('insert into booking_team select $1,person from unnest($2::uuid[]) person', [
    id,
    input.photographerIds,
  ]);
  const primary =
    b.assignedPhotographerId && input.photographerIds.includes(b.assignedPhotographerId)
      ? b.assignedPhotographerId
      : input.photographerIds[0];
  const previousResources = pending ? [] : await reservedResources(tx, id);
  if (!pending) {
    const resources = input.resourceIds ?? previousResources;
    await tx.execute('select private.reserve_booking($1,$2,$3,$4,$5)', [
      id,
      b.scheduledStart,
      b.scheduledEnd,
      primary,
      resources,
    ]);
  }
  const result = await tx.one<Booking>(
    'update bookings set assigned_photographer_id=$2,version=version+1 where id=$1 returning *',
    [id, primary],
  );
  await bookingEvent(
    tx,
    id,
    actorId,
    pending ? 'assigned' : 'reassigned',
    {
      previousPhotographerIds: candidates
        .filter((person) => person.isAssigned)
        .map((person) => person.id),
      photographerIds: input.photographerIds,
      ...(input.resourceIds && {
        previousResourceIds: previousResources,
        resourceIds: input.resourceIds,
      }),
      reason: input.reason,
    },
    'assignmentUpdated',
  );
  return result;
}

export async function recordAttendance(
  tx: Transaction,
  id: string,
  actorId: string,
  ids: string[],
) {
  const b = await booking(tx, id, true);
  requireCondition(
    b.studioId && ['in_progress', 'proofing'].includes(b.status),
    422,
    'invalid_assignment',
  );
  await manageProvider(tx, null, b.studioId);
  const eligible = await tx.rows<{ id: string }>(
    `select photographer_id as id from booking_team where booking_id=$1
    union select jsonb_array_elements_text(details->'previousPhotographerIds')::uuid
      from private.booking_events where booking_id=$1 and event='reassigned'
    union select (details->>'previousPhotographerId')::uuid
      from private.booking_events where booking_id=$1 and event='reassigned'`,
    [id],
  );
  requireCondition(
    ids.every((person) => eligible.some((record) => record.id === person)),
    422,
    'invalid_assignment',
  );
  await tx.execute('delete from booking_attendance where booking_id=$1', [id]);
  await tx.execute(
    'insert into booking_attendance select $1,person from unnest($2::uuid[]) person',
    [id, ids],
  );
  await bookingEvent(tx, id, actorId, 'attendance_recorded', { photographerIds: ids });
  return { photographerIds: ids };
}

export async function closeBrief(
  tx: Transaction,
  id: string,
  briefId: string,
  actorId: string,
  reason: string,
) {
  const b = await booking(tx, id, true);
  requireEditableBrief(b);
  if (b.clientId !== actorId) await manageProvider(tx, b.photographerId, b.studioId);
  const latest = await tx.one<{
    id: string;
    version: number;
    clientApproved: boolean;
    providerApproved: boolean;
    status: string;
  }>('select * from brief_versions where booking_id=$1 order by version desc limit 1', [id]);
  requireCondition(
    latest.id === briefId && latest.status === 'open' && latest.version !== b.agreedBriefVersion,
    409,
    'stale_brief',
  );
  requireCondition(
    (b.status === 'pending' && b.clientId !== actorId) ||
      !(b.clientId === actorId ? latest.clientApproved : latest.providerApproved),
    403,
    'counterparty_required',
  );
  const result = await tx.one("update brief_versions set status='closed' where id=$1 returning *", [
    briefId,
  ]);
  await bookingEvent(
    tx,
    id,
    actorId,
    'brief_revision_requested',
    { briefId, reason },
    'briefChangesRequested',
  );
  return result;
}

function requireBeforeShoot(b: Booking) {
  requireCondition(Date.parse(b.scheduledStart) > Date.now(), 422, 'booking_started');
}

function requireEditableBrief(b: Booking) {
  requireCondition(['pending', 'confirmed'].includes(b.status), 422, 'brief_locked');
  requireBeforeShoot(b);
}

function requireCancellableBooking(b: Booking) {
  requireCondition(b.status === 'confirmed', 422, 'invalid_transition');
  requireBeforeShoot(b);
}

export async function proposeCancellation(
  tx: Transaction,
  id: string,
  actorId: string,
  reason: string,
) {
  const b = await booking(tx, id, true);
  requireCancellableBooking(b);
  if (b.clientId !== actorId) await manageProvider(tx, b.photographerId, b.studioId);
  const proposal = await tx.one(
    'insert into booking_cancellations(booking_id,proposed_by,is_client_proposal,reason) values($1,$2,$3,$4) returning *',
    [id, actorId, b.clientId === actorId, reason],
  );
  await bookingEvent(tx, id, actorId, 'cancellation_proposed', { reason }, 'cancellationRequested');
  return proposal;
}

export async function decideCancellation(
  tx: Transaction,
  id: string,
  actorId: string,
  accept: boolean,
) {
  const b = await booking(tx, id, true);
  requireCancellableBooking(b);
  if (b.clientId !== actorId) await manageProvider(tx, b.photographerId, b.studioId);
  const proposal = await tx.one<{ id: string; isClientProposal: boolean; reason: string }>(
    "select * from booking_cancellations where booking_id=$1 and status='proposed' for update",
    [id],
  );
  requireCondition(
    proposal.isClientProposal !== (b.clientId === actorId),
    403,
    'counterparty_required',
  );
  const result = await tx.one(
    'update booking_cancellations set status=$2,decided_by=$3,decided_at=now() where id=$1 returning *',
    [proposal.id, accept ? 'accepted' : 'declined', actorId],
  );
  if (accept) {
    await tx.execute('delete from schedule_entries where booking_id=$1', [id]);
    await tx.execute("update shoot_rooms set status='closed' where booking_id=$1", [id]);
    await tx.execute("update bookings set status='cancelled',version=version+1 where id=$1", [id]);
  }
  await bookingEvent(
    tx,
    id,
    actorId,
    accept ? 'cancellation_accepted' : 'cancellation_declined',
    {
      proposalId: proposal.id,
      reason: proposal.reason,
    },
    accept ? undefined : 'cancellationDeclined',
  );
  return result;
}

const completionColumns =
  'id, service_name, version, completion_due_at, completion_hold_at, completion_remaining_ms';

export async function listCompletions(tx: Transaction, page: number) {
  const rows = await tx.rows<BookingCompletion>(
    `select ${completionColumns},
     case when private.is_admin() then (
       select jsonb_agg(jsonb_build_object('id',e.id,'event',e.event,'occurredAt',e.occurred_at,'reason',e.reason)
         order by e.occurred_at desc,e.id desc)
       from private.booking_completion_events e
       where e.booking_id=bookings.id and e.event in ('held','resumed')
     ) end as interventions
     from bookings where status='delivered'
     and (completion_due_at is not null or completion_hold_at is not null)
     order by (completion_hold_at is not null) desc, id desc limit 51 offset $1`,
    [(page - 1) * 50],
  );
  return { items: rows.slice(0, 50), hasNext: rows.length > 50 };
}

export async function setCompletionHold(
  tx: Transaction,
  id: string,
  input: z.infer<typeof completionHoldInputSchema>,
) {
  return tx.one<BookingCompletion>(
    `select ${completionColumns} from public.frameroom_set_completion_hold($1,$2,$3,$4)`,
    [id, input.hold, input.version, input.reason],
  );
}
const scopedTermsSchema = z.object({
  price: z.number().int().nonnegative(),
  unitPhotoCount: z.number().int().nonnegative(),
  unitRetouchedCount: z.number().int().nonnegative(),
  unitSelectionQuota: z.number().int().nonnegative(),
  addOns: z.array(z.object({ price: z.number().int().nonnegative() })).default([]),
});

function quantityTerms(b: Booking & { serviceSnapshot?: unknown }, quantity: number) {
  const parsed = scopedTermsSchema.safeParse(b.serviceSnapshot);
  if (!parsed.success) return;
  const units = parsed.data;
  const budget = units.price * quantity + units.addOns.reduce((sum, addon) => sum + addon.price, 0);
  const photoCount = units.unitPhotoCount * quantity;
  const retouchedCount = units.unitRetouchedCount * quantity;
  const selectionQuota = units.unitSelectionQuota * quantity;
  requireCondition(
    budget <= 2147483647 && photoCount <= 10000 && selectionQuota <= 10000,
    422,
    'invalid_input',
  );
  return { budget, photoCount, retouchedCount, selectionQuota };
}

export function proposedBookingSchedule(
  b: Booking & { serviceSnapshot?: unknown },
  scope: { scheduledStart?: string; scheduledEnd?: string; quantity?: number },
) {
  const scheduledStart = scope.scheduledStart ?? b.scheduledStart;
  const start = Date.parse(scheduledStart);
  const { end, changed } = bookingSchedule(b, start, scope.quantity);
  requireCondition(
    !scope.scheduledEnd || Date.parse(scope.scheduledEnd) === end,
    422,
    'service_duration_mismatch',
  );
  if (changed)
    requireCondition(
      (start === Date.parse(b.scheduledStart) || start > Date.now()) &&
        end > start &&
        end - start <= maxBookingDurationMinutes * 60000,
      422,
      'invalid_interval',
    );
  return { scheduledStart, scheduledEnd: new Date(end).toISOString(), changed };
}

async function updatePendingSchedule(tx: Transaction, id: string, start: string, end: string) {
  await tx.execute('delete from booking_team where booking_id=$1', [id]);
  await tx.execute(
    `update bookings set scheduled_start=$2,scheduled_end=$3,version=version+1,
       assigned_photographer_id=case when studio_id is null then assigned_photographer_id else null end
     where id=$1`,
    [id, start, end],
  );
}

export async function createBrief(
  tx: Transaction,
  id: string,
  userId: string,
  content: z.infer<typeof briefContentSchema>,
  source: 'client' | 'agreedDecision' | 'initialRequest' = 'client',
) {
  const b = await booking(tx, id, true);
  requireEditableBrief(b);
  requireCondition(b.clientId === userId || source === 'agreedDecision', 403, 'forbidden');
  const requirements = content.requirements;
  if (requirements) {
    const schedule = proposedBookingSchedule(b, requirements);
    const quantity = requirements.quantity ?? b.quantity ?? 1;
    const terms = quantityTerms(b, quantity);
    const delivery = deliveryTermsSchema.safeParse(b.serviceSnapshot).data;
    const deadlines =
      delivery && Object.values(delivery).some((value) => value !== undefined)
        ? bookingDeliveryDeadlines(Date.parse(schedule.scheduledEnd), delivery)
        : await previousDeliveryDeadlines(tx, id);
    content = {
      ...content,
      requirements: {
        ...requirements,
        scheduledStart: schedule.scheduledStart,
        scheduledEnd: schedule.scheduledEnd,
        ...(terms && {
          quantity,
          budget: terms.budget,
          photoCount: terms.photoCount,
          retouchedCount: terms.retouchedCount,
          revisionLimit: proofingTerms(b).revisions,
        }),
        ...deadlines,
      },
    };
    if (schedule.changed && b.status === 'pending' && quantity === (b.quantity ?? 1))
      await updatePendingSchedule(tx, id, schedule.scheduledStart, schedule.scheduledEnd);
  }
  const created = await tx.one<{ id: string; version: number }>(
    `insert into brief_versions(booking_id,version,content,created_by,client_approved,provider_approved)
    select $1,coalesce(max(version),0)+1,$2,$3,$4,not $4 from brief_versions where booking_id=$1 returning *`,
    [id, JSON.stringify(content), userId, b.clientId === userId],
  );
  await bookingEvent(
    tx,
    id,
    userId,
    'brief_submitted',
    {
      briefId: created.id,
      version: created.version,
    },
    source === 'client' ? 'briefReviewRequired' : undefined,
  );
  return created;
}

async function previousDeliveryDeadlines(tx: Transaction, bookingId: string) {
  type Scope = NonNullable<z.output<typeof briefContentSchema>['requirements']>;
  const previous = await tx.optional<
    Pick<Scope, 'deliveryDueAt' | 'highlightsDueAt' | 'previewDueAt' | 'selectionDueAt'>
  >(
    `select content->'requirements'->>'deliveryDueAt' as delivery_due_at,
            content->'requirements'->>'highlightsDueAt' as highlights_due_at,
            content->'requirements'->>'previewDueAt' as preview_due_at,
            content->'requirements'->>'selectionDueAt' as selection_due_at
     from brief_versions where booking_id=$1 and content ? 'requirements'
     order by version desc limit 1`,
    [bookingId],
  );
  return {
    deliveryDueAt: previous?.deliveryDueAt ?? undefined,
    highlightsDueAt: previous?.highlightsDueAt ?? undefined,
    previewDueAt: previous?.previewDueAt ?? undefined,
    selectionDueAt: previous?.selectionDueAt ?? undefined,
  };
}

export async function approveBrief(
  tx: Transaction,
  bookingId: string,
  briefId: string,
  userId: string,
) {
  const b = await booking(tx, bookingId, true);
  requireEditableBrief(b);
  if (b.clientId !== userId) await manageProvider(tx, b.photographerId, b.studioId);
  const v = await tx.one<{
    version: number;
    content: unknown;
    clientApproved: boolean;
    providerApproved: boolean;
    status: string;
    latestVersion: number;
  }>(
    `select v.*, (select max(version) from brief_versions where booking_id=$2) as latest_version
      from brief_versions v where id=$1 and booking_id=$2 for update`,
    [briefId, bookingId],
  );
  requireCondition(v.version === v.latestVersion && v.status !== 'closed', 409, 'stale_brief');
  if (b.clientId === userId ? v.clientApproved : v.providerApproved) return v;
  const updated = await tx.one<{ clientApproved: boolean; providerApproved: boolean }>(
    `update brief_versions set client_approved=client_approved or $2,provider_approved=provider_approved or not $2 where id=$1 returning *`,
    [briefId, b.clientId === userId],
  );
  const scope = briefContentSchema.safeParse(v.content).data?.requirements;
  if (
    updated.clientApproved &&
    updated.providerApproved &&
    scope?.quantity !== undefined &&
    scope.quantity !== b.quantity
  ) {
    const terms = quantityTerms(b, scope.quantity);
    if (terms)
      await tx.execute(
        `update bookings set quantity=$2,total_price=$3,version=version+1,
        service_snapshot=service_snapshot || jsonb_build_object('photoCount',$4::integer,'retouchedCount',$5::integer,'selectionQuota',$6::integer)
        where id=$1`,
        [
          bookingId,
          scope.quantity,
          terms.budget,
          terms.photoCount,
          terms.retouchedCount,
          terms.selectionQuota,
        ],
      );
  }
  if (updated.clientApproved && updated.providerApproved) {
    if (
      scope?.scheduledStart &&
      scope.scheduledEnd &&
      (Date.parse(scope.scheduledStart) !== Date.parse(b.scheduledStart) ||
        Date.parse(scope.scheduledEnd) !== Date.parse(b.scheduledEnd))
    ) {
      requireCondition(
        Date.parse(scope.scheduledStart) === Date.parse(b.scheduledStart) ||
          Date.parse(scope.scheduledStart) > Date.now(),
        422,
        'invalid_interval',
      );
      if (b.status === 'pending') {
        await updatePendingSchedule(tx, bookingId, scope.scheduledStart, scope.scheduledEnd);
      } else {
        const resources = await reservedResources(tx, bookingId);
        await tx.execute('select private.reserve_booking($1,$2,$3,$4,$5)', [
          bookingId,
          scope.scheduledStart,
          scope.scheduledEnd,
          b.assignedPhotographerId,
          resources,
        ]);
      }
    }
    if (b.status !== 'pending')
      await tx.execute(
        'update bookings set agreed_brief_version=$2,version=version+1 where id=$1',
        [bookingId, v.version],
      );
  }
  const timeChanged =
    (scope?.scheduledStart && Date.parse(scope.scheduledStart) !== Date.parse(b.scheduledStart)) ||
    (scope?.scheduledEnd && Date.parse(scope.scheduledEnd) !== Date.parse(b.scheduledEnd));
  await bookingEvent(
    tx,
    bookingId,
    userId,
    'brief_approved',
    { briefId, version: v.version },
    b.status === 'confirmed' && !timeChanged ? 'briefAccepted' : undefined,
  );
  return updated;
}
export async function workspace(
  tx: Transaction,
  id: string,
  userId: string,
  briefOnly = false,
  studioScope?: string,
) {
  const b = await booking(tx, id);
  const p = await tx.one<CreativeProject>(
    'select *, $2::uuid as booking_id from creative_projects where id=$1',
    [b.projectId, id],
  );
  const room = await tx.optional<{ id: string; status: string }>(
    'select * from shoot_rooms where booking_id=$1',
    [id],
  );
  const isProvider = await tx.one<{
    value: boolean;
    previewSentAt: string | null;
    finalSentAt: string | null;
  }>(
    `select private.provider_side($1) as value,
      min(created_at) filter(where event='proofing') as preview_sent_at,
      min(created_at) filter(where event='delivered') as final_sent_at
      from private.booking_events where booking_id=$1 and event in ('proofing','delivered')`,
    [id],
  );
  const canManage = await tx.one<{ value: boolean }>(
    'select private.owns_provider($1,$2) as value',
    [b.photographerId, b.studioId],
  );
  const gallery = await tx.optional<{
    id: string;
    status: string;
    round: number;
    revisionRequestedAt: string | null;
    skippedRetouch: boolean;
  }>(
    `select g.*, ($3::boolean and ${skippedRetouchSql}) as skipped_retouch from galleries g where booking_id=$1 and (status<>'draft' or round>1 or $2)`,
    [id, isProvider.value, isRetouch(b)],
  );
  const hiddenRound = gallery?.status === 'draft' && !isProvider.value ? gallery.round : null;
  return {
    booking: b,
    studioName: b.studioId
      ? (await tx.one<{ name: string }>('select name from studios where id=$1', [b.studioId])).name
      : null,
    photographers: await tx.rows(
      `select p.id,p.display_name from photographers p where p.id=$2 or exists
       (select 1 from booking_team t where t.booking_id=$1 and t.photographer_id=p.id)
       order by p.display_name,p.id`,
      [id, b.photographerId],
    ),
    project: p,
    room: room ?? null,
    isProvider: isProvider.value,
    previewSentAt: isProvider.previewSentAt,
    finalSentAt: isProvider.finalSentAt,
    canManage: canManage.value,
    isClient: b.clientId === userId,
    briefs: await tx.rows(
      `select v.*, (select p.display_name from profiles p where p.id=v.created_by) as author_name, case when $2::boolean then (
         select e.details->>'reason' from private.booking_events e
         where e.booking_id=v.booking_id and e.event='brief_revision_requested'
           and e.details->>'briefId'=v.id::text
         order by e.created_at desc,e.id desc limit 1
       ) end as revision_reason
       from brief_versions v where v.booking_id=$1 order by v.version desc`,
      [id, b.clientId === userId || canManage.value],
    ),
    cancellation:
      b.status === 'confirmed' && Date.parse(b.scheduledStart) > Date.now()
        ? ((await tx.optional(
            "select * from booking_cancellations where booking_id=$1 and status='proposed'",
            [id],
          )) ?? null)
        : null,
    messages:
      !briefOnly && room && ['confirmed', 'in_progress'].includes(b.status)
        ? await tx.rows(
            'select * from (select * from room_messages where room_id=$1 and not is_hidden order by created_at desc,id desc limit 100) m order by created_at,id',
            [room.id],
          )
        : [],
    decisions:
      room && ['confirmed', 'in_progress'].includes(b.status)
        ? await tx.rows('select * from room_decisions where room_id=$1 order by created_at', [
            room.id,
          ])
        : [],
    milestones:
      room && ['confirmed', 'in_progress'].includes(b.status)
        ? await tx.rows(
            'select * from room_milestones where room_id=$1 order by due_at nulls last,created_at',
            [room.id],
          )
        : [],
    gallery: gallery
      ? {
          ...gallery,
          groupingStatus: hiddenRound
            ? null
            : ((
                await tx.optional<{ status: string }>(
                  'select status from private.gallery_group_jobs where gallery_id=$1 and proof_round=$2',
                  [gallery.id, gallery.round],
                )
              )?.status ?? null),
        }
      : null,
    proofing: proofingTerms(b),
    roundNotes:
      !briefOnly && gallery
        ? await tx.rows(
            'select round,note from gallery_round_notes where gallery_id=$1 order by round',
            [gallery.id],
          )
        : [],
    driveSources:
      !briefOnly && gallery
        ? await tx.rows(
            'select id,round,url,label,selected_names from gallery_drive_sources where gallery_id=$1 and round is distinct from $2::int order by round,id',
            [gallery.id, hiddenRound],
          )
        : [],
    photoFeedback:
      !briefOnly && gallery && (gallery.status !== 'draft' || gallery.round > 1)
        ? await tx.rows(
            `select f.* from photo_feedback f join gallery_images i on i.id=f.image_id
           where i.gallery_id=$1 and ($2 or f.author_id=$3 or f.round<$4 or $5<>'open_for_selection')
           order by f.round,f.created_at,f.id`,
            [gallery.id, !isProvider.value, userId, gallery.round, gallery.status],
          )
        : [],
    images:
      gallery && !briefOnly
        ? await tx.rows(
            `select i.*, case when j.status='ready' or i.similarity_group_key like 'manual:%' then i.similarity_group_key end as similarity_group_key
           from gallery_images i
           left join private.gallery_group_jobs j on j.gallery_id=i.gallery_id and j.proof_round=i.proof_round
           where i.gallery_id=$1 and i.proof_round is distinct from $2::int
           order by i.proof_round desc,i.created_at,i.id`,
            [gallery.id, hiddenRound],
          )
        : [],
    selections:
      !briefOnly && gallery
        ? await tx.rows('select * from gallery_selections where gallery_id=$1 and round=$2', [
            gallery.id,
            isRetouch(b) ? 1 : gallery.round,
          ])
        : [],
    portfolioSamples:
      !briefOnly && b.status === 'completed'
        ? await portfolioSamples(tx, b, userId, isProvider.value, studioScope)
        : null,
    deliveries:
      !briefOnly && (isProvider.value || ['delivered', 'completed'].includes(b.status))
        ? await tx.rows(
            'select * from deliveries where booking_id=$1 and (selection_round=$2 or selection_round is null)',
            [id, gallery?.round ?? null],
          )
        : [],
    resources: await tx.rows('select * from booking_resources where booking_id=$1', [id]),
    review:
      (await tx.optional(
        `select id, rating, comment, is_hidden, deleted_at, moderation_reason, reassessment_requested_at
         from reviews where booking_id=$1 and (author_id=$2 or (not is_hidden and deleted_at is null))`,
        [id, userId],
      )) ?? null,
  };
}
