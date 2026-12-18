import type { CacheUpdate } from './optimistic-cache';
import {
  created,
  entity,
  mapItems,
  replaceItem,
  upsert,
  type Mutation,
} from './optimistic-helpers';

export function bookingUpdate(m: Mutation): CacheUpdate | null {
  const { path, body } = m;
  if (path === '/v1/bookings' || path === '/v1/booking-requests')
    return (query, data, result) =>
      query === '/v1/bookings'
        ? upsert(
            data,
            created(
              m,
              {
                clientId: m.userId,
                projectId: null,
                serviceId: null,
                photographerId: null,
                studioId: null,
                assignedPhotographerId: null,
                status: 'pending',
                version: 1,
                agreedBriefVersion: null,
                serviceName: entity(body.brief).title ?? '',
                totalPrice: entity(entity(body.brief).requirements).budget ?? 0,
              },
              result,
            ),
            m.id,
          )
        : data;

  const block = path.match(/^\/v1\/me\/schedule\/blocks(?:\/([^/]+))?$/);
  if (block)
    return (query, data, result) =>
      query !== '/v1/me/schedule'
        ? data
        : block[1]
          ? replaceItem(data, block[1], {}, true)
          : upsert(data, created(m, { bookingId: null }, result), m.id);

  const match = path.match(/^\/v1\/(?:admin\/)?bookings\/([^/]+)\/(.+)$/);
  if (!match) return null;
  const [, id, action] = match;
  const initial = entity(m.lookup(`/v1/bookings/${id}/workspace`));
  const initialRound = Number(entity(initial.gallery).round ?? 1);
  const nextBriefVersion =
    Number(entity((initial.briefs as unknown[] | undefined)?.[0]).version ?? 0) + 1;
  return (query, data, result) => {
    const value = entity(data);
    const workspace = query === `/v1/bookings/${id}/workspace`;
    const booking = entity(value.booking);
    if (
      [
        'transitions',
        'schedule',
        'team',
        'attendance',
        'assignment',
        'reassignment',
        'completion-hold',
      ].includes(action)
    ) {
      const changes =
        action === 'transitions'
          ? { status: body.to }
          : action === 'completion-hold'
            ? { completionHoldAt: body.hold ? m.now : null }
            : action === 'attendance'
              ? {}
              : action === 'team'
                ? { assignedPhotographerId: (body.photographerIds as string[])?.[0] }
                : action === 'schedule'
                  ? {
                      scheduledStart: body.scheduledStart,
                      scheduledEnd: body.scheduledEnd,
                    }
                  : { assignedPhotographerId: body.photographerId };
      const updated = { ...changes, ...entity(result) };
      if (workspace) return { ...value, booking: { ...booking, ...updated } };
      if (query === `/v1/bookings/${id}`) return { ...value, ...updated };
      if (query.startsWith('/v1/bookings?studioId=')) {
        const leavingRequests =
          query.includes('studioStatus=pending') &&
          updated.status !== undefined &&
          updated.status !== 'pending';
        return replaceItem(data, id, updated, leavingRequests);
      }
      if (query === '/v1/bookings' || query === '/v1/admin/booking-completions')
        return replaceItem(data, id, updated);
      if (Array.isArray(value.bookings)) {
        const bookings = replaceItem(value.bookings, id, updated);
        return bookings === value.bookings ? data : { ...value, bookings };
      }
      if (
        query === `/v1/bookings/${id}/available-photographers` &&
        Array.isArray(body.photographerIds)
      )
        return mapItems(data, (person) => ({
          ...person,
          isAssigned: (body.photographerIds as unknown[]).includes(person.id),
        }));
      return data;
    }
    if (!workspace) return data;
    const gallery = entity(value.gallery);
    if (action === 'cancellation') {
      if (m.method === 'POST')
        return {
          ...value,
          cancellation: created(m, { isClientProposal: value.isClient }, result),
        };
      return {
        ...value,
        cancellation: null,
        booking: body.accept ? { ...booking, status: 'cancelled' } : booking,
      };
    }
    if (action === 'brief-versions') {
      const briefs = value.briefs;
      const item = created(
        { ...m, body: {} },
        {
          content: body,
          version: nextBriefVersion,
          clientApproved: Boolean(value.isClient),
          providerApproved: !value.isClient,
          status: 'open',
        },
        result,
      );
      return { ...value, briefs: upsert(briefs, item, m.id) };
    }
    const brief = action.match(/^brief-versions\/([^/]+)\/(approve|revision)$/);
    if (brief)
      return {
        ...value,
        briefs: replaceItem(
          value.briefs,
          brief[1],
          brief[2] === 'revision'
            ? { status: 'closed' }
            : { [value.isClient ? 'clientApproved' : 'providerApproved']: true },
        ),
      };
    if (action === 'selections')
      return {
        ...value,
        selections: (body.imageIds as string[]).length
          ? (body.imageIds as string[]).map((imageId) => ({ imageId }))
          : value.selections,
        gallery: {
          ...gallery,
          status: 'selection_submitted',
          approvedRound: body.approve || body.skipRetouch ? gallery.round : null,
          skippedRetouch: Boolean(body.skipRetouch),
          ...entity(result),
        },
        photoFeedback: [
          ...(Array.isArray(value.photoFeedback) ? value.photoFeedback : []),
          ...(Array.isArray(body.feedback)
            ? body.feedback.map((note, index) => ({
                ...note,
                id: m.id + '-' + index,
                round: gallery.round,
              }))
            : []),
        ],
        roundNotes: body.albumNote
          ? [
              ...((value.roundNotes as unknown[] | undefined) ?? []).filter(
                (note) => entity(note).round !== gallery.round,
              ),
              { round: gallery.round, note: body.albumNote },
            ]
          : value.roundNotes,
      };
    if (action === 'selections/approve')
      return {
        ...value,
        gallery: { ...gallery, approvedRound: gallery.round, ...entity(result) },
      };
    if (action === 'selections/revision-request')
      return {
        ...value,
        gallery: { ...gallery, approvedRound: null, revisionRequestedAt: m.now, ...entity(result) },
      };
    if (action === 'selections/reopen')
      return {
        ...value,
        gallery: {
          ...gallery,
          status: entity(value.proofing).mode ? 'draft' : 'open_for_selection',
          round: initialRound + 1,
          approvedRound: null,
          revisionRequestedAt: null,
          ...entity(result),
        },
      };
    if (action === 'photo-feedback')
      return {
        ...value,
        photoFeedback: upsert(value.photoFeedback, created(m, { x: null, y: null }, result), m.id),
      };
    if (action === 'reviews' || action === 'review')
      return {
        ...value,
        review: { ...entity(value.review), ...body, ...entity(result) },
      };
    if (action === 'deliveries')
      return {
        ...value,
        deliveries: upsert(
          body.originalImageId
            ? mapItems(value.deliveries, (file) =>
                file.originalImageId === body.originalImageId ? null : file,
              )
            : value.deliveries,
          created(m, { url: '', sizeBytes: body.size }, result),
          m.id,
        ),
      };
    return data;
  };
}

export function roomUpdate(m: Mutation): CacheUpdate | null {
  const match = m.path.match(/^\/v1\/shoot-rooms\/([^/]+)\/(milestones|decisions)(?:\/([^/]+))?$/);
  if (!match) return null;
  const [, roomId, collection, id] = match;
  return (query, data, result) => {
    const value = entity(data);
    if (!query.endsWith('/workspace') || entity(value.room).id !== roomId) return data;
    if (id)
      return {
        ...value,
        [collection]: replaceItem(value[collection], id, {
          ...m.body,
          ...entity(result),
          updatedAt: m.now,
          updatedBy: m.userId,
        }),
      };
    const defaults =
      collection === 'milestones'
        ? { status: 'todo', dueAt: null }
        : { status: 'proposed', proposedBy: m.userId };
    const item = created(m, defaults, result);
    if (collection === 'decisions' && m.body.changes && !result)
      item.changes = {
        before: {
          scheduledStart: entity(value.booking).scheduledStart,
          scheduledEnd: entity(value.booking).scheduledEnd,
          quantity: entity(value.booking).quantity,
        },
        proposed: m.body.changes,
      };
    return { ...value, [collection]: upsert(value[collection], item, m.id) };
  };
}
