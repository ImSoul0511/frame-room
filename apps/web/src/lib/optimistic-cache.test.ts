import { afterEach, describe, expect, it, vi } from 'vitest';
import { QueryClient } from '@tanstack/react-query';
import { OptimisticCache } from './optimistic-cache';
import { createOptimisticUpdate } from './optimistic-updates';

const clients: QueryClient[] = [];
afterEach(() => clients.splice(0).forEach((client) => client.clear()));

function setup(
  path = '/v1/me/services',
  data: unknown = [{ id: 'service', name: 'Original', price: 10 }],
) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: Infinity } },
  });
  clients.push(client);
  const cache = new OptimisticCache(client);
  const key = ['api', 'alice', path];
  client.setQueryData(key, data);
  const begin = (route: string, body: unknown = {}, method = 'PATCH', userId = 'alice') => {
    const update = createOptimisticUpdate(
      route,
      { method, body: JSON.stringify(body) },
      userId,
      (path) => client.getQueryData(['api', userId, path]),
    );
    if (!update) throw new Error('Expected a mutation');
    return cache.begin(userId, update);
  };
  return { client, cache, key, begin, data: () => client.getQueryData(key) };
}

describe('optimistic cache journal', () => {
  it('isolates studio lists from personal bookings, projects in other studios and archived projects', async () => {
    const s = setup('/v1/creative-projects?studioId=A', []);
    const keys = [
      '/v1/creative-projects?studioId=B',
      '/v1/creative-projects?studioId=A&archived=true',
      '/v1/bookings?studioId=A',
      '/v1/bookings?studioId=B&studioStatus=pending',
    ].map((path) => ['api', 'alice', path]);
    for (const key of keys) s.client.setQueryData(key, []);
    const project = await s.begin(
      '/v1/creative-projects',
      { studioId: 'A', title: 'A only' },
      'POST',
    );
    const booking = await s.begin('/v1/bookings', {}, 'POST');
    expect(s.data()).toMatchObject([{ studioId: 'A', ownerId: null, title: 'A only' }]);
    for (const key of keys) expect(s.client.getQueryData(key)).toEqual([]);
    project.commit({ id: 'project-A' });
    booking.commit({ id: 'personal-client' });
    for (const key of keys) expect(s.client.getQueryData(key)).toEqual([]);
  });

  it('updates immediately and rolls back a rejected request', async () => {
    const s = setup();
    const transaction = await s.begin('/v1/services/service', { name: 'Edited' });
    expect(s.data()).toEqual([{ id: 'service', name: 'Edited', price: 10 }]);
    expect(s.cache.getSnapshot().pending).toBe(1);
    transaction.rollback(new Error('Rejected'));
    expect(s.data()).toEqual([{ id: 'service', name: 'Original', price: 10 }]);
    expect(s.cache.getSnapshot()).toMatchObject({ pending: 0, error: { message: 'Rejected' } });
  });

  it('does not resurrect failed edits when overlapping requests both fail', async () => {
    const s = setup();
    const first = await s.begin('/v1/services/service', { name: 'First' });
    const second = await s.begin('/v1/services/service', { price: 20 });
    first.rollback(new Error('First failed'));
    expect(s.data()).toEqual([{ id: 'service', name: 'Original', price: 20 }]);
    second.rollback(new Error('Second failed'));
    expect(s.data()).toEqual([{ id: 'service', name: 'Original', price: 10 }]);
  });

  it('keeps a later successful edit when an older request fails', async () => {
    const s = setup();
    const first = await s.begin('/v1/services/service', { name: 'First' });
    const second = await s.begin('/v1/services/service', { name: 'Second' });
    second.commit({ id: 'service', name: 'Server second', price: 10 });
    first.rollback(new Error('First failed'));
    expect(s.data()).toEqual([{ id: 'service', name: 'Server second', price: 10 }]);
  });

  it('keeps a newer pending value when an older request succeeds', async () => {
    const s = setup();
    const first = await s.begin('/v1/services/service', { name: 'First' });
    const second = await s.begin('/v1/services/service', { name: 'Second' });
    first.commit({ id: 'service', name: 'Server first', price: 10 });
    expect(s.data()).toEqual([{ id: 'service', name: 'Second', price: 10 }]);
    second.rollback(new Error('Second failed'));
    expect(s.data()).toEqual([{ id: 'service', name: 'Server first', price: 10 }]);
  });

  it('reapplies pending changes after a poll and preserves unrelated server updates', async () => {
    const s = setup();
    const transaction = await s.begin('/v1/services/service', { name: 'Edited' });
    s.client.setQueryData(s.key, [{ id: 'service', name: 'Original', price: 30 }]);
    expect(s.data()).toEqual([{ id: 'service', name: 'Edited', price: 30 }]);
    transaction.rollback(new Error('Rejected'));
    expect(s.data()).toEqual([{ id: 'service', name: 'Original', price: 30 }]);
  });

  it('cancels an in-flight fetch before applying a pending edit', async () => {
    const s = setup();
    let aborted = false;
    const request = s.client
      .fetchQuery({
        queryKey: s.key,
        queryFn: ({ signal }) => {
          signal.addEventListener('abort', () => {
            aborted = true;
          });
          return new Promise(() => {});
        },
      })
      .catch(() => {});
    const transaction = await s.begin('/v1/services/service', { name: 'Edited' });
    await request;
    expect(aborted).toBe(true);
    expect(s.data()).toEqual([{ id: 'service', name: 'Edited', price: 10 }]);
    transaction.rollback(new Error('Rejected'));
  });

  it('deduplicates created records and replaces the temporary ID with the real one', async () => {
    const s = setup('/v1/creative-projects', []);
    const archive = ['api', 'alice', '/v1/creative-projects?archived=true'];
    s.client.setQueryData(archive, []);
    const transaction = await s.begin(
      '/v1/creative-projects',
      { title: 'New', idea: 'Shoot' },
      'POST',
    );
    expect(s.data()).toEqual([
      expect.objectContaining({ id: expect.stringMatching(/^pending-/), title: 'New' }),
    ]);
    transaction.commit({ id: 'real', title: 'New', idea: 'Shoot' });
    expect(s.data()).toEqual([expect.objectContaining({ id: 'real' })]);
    expect(s.client.getQueryData(archive)).toEqual([]);
  });

  it('scopes changes to the current account', async () => {
    const s = setup();
    const otherKey = ['api', 'bob', '/v1/me/services'];
    s.client.setQueryData(otherKey, [{ id: 'service', name: 'Bob' }]);
    const transaction = await s.begin('/v1/services/service', { name: 'Alice' });
    expect(s.client.getQueryData(otherKey)).toEqual([{ id: 'service', name: 'Bob' }]);
    transaction.commit(undefined);
  });

  it('ignores late responses after an account change', async () => {
    const s = setup();
    const transaction = await s.begin('/v1/services/service', { name: 'Edited' });
    s.cache.clear();
    s.client.clear();
    transaction.commit({ id: 'service', name: 'Late' });
    expect(s.client.getQueryCache().getAll()).toEqual([]);
    expect(s.cache.getSnapshot()).toEqual({ pending: 0, error: null });
  });

  it('applies an active change to a page loaded after the mutation started', async () => {
    const s = setup();
    const transaction = await s.begin('/v1/services/service', { name: 'Edited' });
    const detailKey = ['api', 'alice', '/v1/photographers/p'];
    s.client.setQueryData(detailKey, {
      provider: { id: 'p' },
      services: [{ id: 'service', name: 'Original' }],
    });
    expect(s.client.getQueryData(detailKey)).toMatchObject({ services: [{ name: 'Edited' }] });
    transaction.rollback(new Error('Rejected'));
    expect(s.client.getQueryData(detailKey)).toMatchObject({ services: [{ name: 'Original' }] });
  });

  it('invalidates only after the last concurrent request settles', async () => {
    const s = setup();
    const invalidate = vi.spyOn(s.client, 'invalidateQueries');
    const first = await s.begin('/v1/services/service', { name: 'First' });
    const second = await s.begin('/v1/services/service', { price: 20 });
    first.commit(undefined);
    expect(invalidate).not.toHaveBeenCalled();
    second.commit(undefined);
    expect(invalidate).toHaveBeenCalledTimes(1);
  });
});

describe('feature projections', () => {
  it.each([
    [
      '/v1/me',
      { displayName: 'Old' },
      '/v1/me',
      { displayName: 'New' },
      'PATCH',
      { displayName: 'New' },
    ],
    [
      '/v1/studios/s/availability-setting',
      { availabilityPublic: false },
      '/v1/studios/s/availability-setting',
      { availabilityPublic: true },
      'PATCH',
      { availabilityPublic: true },
    ],
    [
      '/v1/photographers/p/availability-setting',
      { availabilityPublic: false },
      '/v1/photographers/p/availability-setting',
      { availabilityPublic: true },
      'PATCH',
      { availabilityPublic: true },
    ],
    [
      '/v1/me/portfolios/p',
      { portfolio: { id: 'p', status: 'draft' } },
      '/v1/portfolios/p',
      { status: 'published' },
      'PATCH',
      { portfolio: { id: 'p', status: 'published' } },
    ],
    [
      '/v1/bookings/b/workspace',
      { booking: { id: 'b', status: 'pending', version: 4 } },
      '/v1/bookings/b/transitions',
      { to: 'confirmed', version: 4 },
      'POST',
      { booking: { id: 'b', status: 'confirmed', version: 4 } },
    ],
    [
      '/v1/bookings/b/workspace',
      { booking: { id: 'b' }, gallery: { round: 1, status: 'open_for_selection' }, selections: [] },
      '/v1/bookings/b/selections',
      { imageIds: ['image'] },
      'POST',
      { gallery: { status: 'selection_submitted' }, selections: [{ imageId: 'image' }] },
    ],
    [
      '/v1/bookings/b/workspace',
      { booking: { id: 'b' }, review: null },
      '/v1/bookings/b/reviews',
      { rating: 5, comment: 'Great' },
      'POST',
      { review: { rating: 5, comment: 'Great' } },
    ],
    [
      '/v1/me/notifications/pages?page=1',
      { items: [{ id: 'notice', readAt: null }], hasMore: true },
      '/v1/me/notifications/notice',
      {},
      'PATCH',
      { items: [{ id: 'notice', readAt: expect.any(String) }], hasMore: true },
    ],
    [
      '/v1/admin/reports',
      [{ id: 'r', status: 'open' }],
      '/v1/admin/reports/r/decisions',
      { decision: 'deferred', reason: 'Check the evidence' },
      'POST',
      [{ id: 'r', status: 'open', awaitingVerification: true, outcome: null }],
    ],
    [
      '/v1/admin/reports/r',
      { report: { id: 'r', status: 'open' } },
      '/v1/admin/reports/r/decisions',
      { decision: 'dismissed', reason: 'Reviewed' },
      'POST',
      { report: { id: 'r', status: 'resolved', outcome: 'dismissed' } },
    ],
  ])(
    'updates %s before a response and restores it on failure',
    async (path, original, route, body, method, expected) => {
      const s = setup(path as string, original);
      const transaction = await s.begin(route as string, body, method as string);
      expect(s.data()).toMatchObject(expected as object);
      transaction.rollback(new Error('Rejected'));
      expect(s.data()).toEqual(original);
    },
  );

  it('updates room milestones without replacing other workspace data', async () => {
    const original = {
      booking: { id: 'b' },
      room: { id: 'room' },
      milestones: [{ id: 'm', status: 'todo' }],
      messages: [],
    };
    const s = setup('/v1/bookings/b/workspace', original);
    const transaction = await s.begin('/v1/shoot-rooms/room/milestones/m', { status: 'done' });
    expect(s.data()).toMatchObject({ milestones: [{ id: 'm', status: 'done' }], messages: [] });
    transaction.rollback(new Error('Rejected'));
    expect(s.data()).toEqual(original);
  });

  it('preserves automatic tags while editing a photo and rolls back its caption', async () => {
    const automatic = { id: 'auto', assignmentSource: 'ai' };
    const initial = {
      images: [{ id: 'image', caption: 'Cũ', tags: [automatic, { id: 'manual' }] }],
    };
    const s = setup('/v1/me/portfolios/p', initial);
    s.client.setQueryData(['api', 'alice', '/v1/tags'], []);
    const tx = await s.begin('/v1/portfolio-images/image', { caption: 'Mới', tagIds: [] }, 'PATCH');
    expect(s.data()).toMatchObject({ images: [{ caption: 'Mới', tags: [automatic] }] });
    tx.rollback(new Error('failed'));
    expect(s.data()).toEqual(initial);
  });

  it('uses real tag metadata for image tag edits', async () => {
    const s = setup('/v1/me/portfolios/p', { images: [{ id: 'image', tags: [] }] });
    s.client.setQueryData(['api', 'alice', '/v1/tags'], [{ id: 'tag', name: 'Soft' }]);
    const transaction = await s.begin('/v1/portfolio-images/image/tags', { tagIds: ['tag'] });
    expect(s.data()).toMatchObject({ images: [{ tags: [{ id: 'tag', name: 'Soft' }] }] });
    transaction.commit(undefined);
  });
});
