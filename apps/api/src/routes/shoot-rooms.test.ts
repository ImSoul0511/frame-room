import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const verifyMock = vi.fn();
const urlMock = vi.fn().mockResolvedValue('https://signed.example.com/file');

vi.mock('../services/media.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../services/media.js')>();
  return {
    ...actual,
    MediaService: vi.fn(function () {
      return {
        url: urlMock,
        verify: verifyMock,
      };
    }),
  };
});

import { buildApp } from '../app.js';
import { envSchema } from '../config/env.js';
import { ApiError } from '../lib/errors.js';
import type { Database, Transaction } from '../repositories/database.js';

const CLIENT_ID = '11111111-1111-4111-8111-111111111111';
const PROVIDER_ID = '22222222-2222-4222-8222-222222222222';
const OUTSIDER_ID = '33333333-3333-4333-8333-333333333333';
const BOOKING_ID = '44444444-4444-4444-8444-444444444444';
const ROOM_ID = '55555555-5555-4555-8555-555555555555';
const MILESTONE_ID = '66666666-6666-4666-8666-666666666666';
const DECISION_ID = '77777777-7777-4777-8777-777777777777';
const GALLERY_ID = '88888888-8888-4888-8888-888888888888';
const IMAGE_1_ID = '99999999-9999-4999-8999-999999999991';
const IMAGE_2_ID = '99999999-9999-4999-8999-999999999992';
const PHOTOGRAPHER_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';

type QueryResponse =
  | { kind: 'one'; value: unknown }
  | { kind: 'optional'; value: unknown }
  | { kind: 'rows'; value: unknown[] }
  | { kind: 'execute'; value?: number }
  | { kind: 'throw'; error: unknown };

const queue: QueryResponse[] = [];
const executedSql: Array<{ sql: string; params?: unknown[] }> = [];

function nextResponse(kind: string, sql: string, params?: unknown[]) {
  executedSql.push({ sql, params });
  const item = queue.shift();
  if (!item) {
    throw new Error(`Unexpected ${kind} query with empty mock queue: ${sql}`);
  }
  if (item.kind === 'throw') {
    throw item.error;
  }
  if (item.kind !== kind) {
    throw new Error(`Expected query kind ${item.kind} but got ${kind} for SQL: ${sql}`);
  }
  return item.value;
}

const mockTx = {
  one: vi.fn(async (sql: string, params?: unknown[]) => nextResponse('one', sql, params)),
  optional: vi.fn(async (sql: string, params?: unknown[]) => nextResponse('optional', sql, params)),
  rows: vi.fn(async (sql: string, params?: unknown[]) => nextResponse('rows', sql, params)),
  execute: vi.fn(async (sql: string, params?: unknown[]) => nextResponse('execute', sql, params)),
} as unknown as Transaction;

const mockDb: Database = {
  isConfigured: true,
  async run(_userId, action) {
    return action(mockTx);
  },
  async close() {},
};

const apps: ReturnType<typeof buildApp>[] = [];

function createTestApp() {
  const app = buildApp(envSchema.parse({ LOG_LEVEL: 'silent' }), {
    db: mockDb,
    authenticate: async (header) => {
      if (header === 'Bearer client') return { id: CLIENT_ID, isVerified: true };
      if (header === 'Bearer provider') return { id: PROVIDER_ID, isVerified: true };
      if (header === 'Bearer outsider') return { id: OUTSIDER_ID, isVerified: true };
      throw new ApiError(401, 'UNAUTHORIZED', 'invalid_session');
    },
  });
  apps.push(app);
  return app;
}

it('checks message activity with one authenticated read across direct, team and shoot rooms', async () => {
  const app = createTestApp();
  const url = '/v1/me/message-activity';
  expect((await app.inject({ method: 'GET', url })).statusCode).toBe(401);
  const value = [{ id: ROOM_ID, latestIncomingMessageId: IMAGE_1_ID }];
  queue.push({ kind: 'rows', value });
  const res = await app.inject({ method: 'GET', url, headers: { authorization: 'Bearer client' } });
  expect(res.json().data).toEqual(value);
  expect(executedSql).toHaveLength(1);
  expect(executedSql[0].sql.match(/private\.can_read_conversation_message/g)).toHaveLength(3);
});

function sampleBooking(status = 'in_progress') {
  return {
    id: BOOKING_ID,
    clientId: CLIENT_ID,
    projectId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
    serviceId: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
    ownerType: 'photographer',
    photographerId: PHOTOGRAPHER_ID,
    studioId: null,
    assignedPhotographerId: PHOTOGRAPHER_ID,
    status,
    scheduledStart: '2026-11-22T09:00:00.000Z',
    scheduledEnd: '2026-11-22T12:00:00.000Z',
    totalPrice: 2500000,
    serviceName: 'Editorial Portrait',
    version: 2,
    agreedBriefVersion: 1,
    createdAt: '2026-11-20T00:00:00.000Z',
    updatedAt: '2026-11-20T00:00:00.000Z',
  };
}

function roomAccess(status = 'open'): QueryResponse[] {
  return [
    { kind: 'one', value: { allowed: true } },
    { kind: 'one', value: { bookingId: BOOKING_ID } },
    { kind: 'one', value: { allowed: true } },
    { kind: 'one', value: sampleBooking('confirmed') },
    { kind: 'one', value: { allowed: true } },
    { kind: 'one', value: { id: ROOM_ID, bookingId: BOOKING_ID, status } },
  ];
}

function roomMessageAccess(status = 'open'): QueryResponse[] {
  return [
    { kind: 'one', value: { allowed: true } },
    { kind: 'one', value: { allowed: true } },
    {
      kind: 'one',
      value: { clientId: CLIENT_ID, photographerId: PHOTOGRAPHER_ID, studioId: null },
    },
    { kind: 'execute' },
    { kind: 'optional', value: { id: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc' } },
    ...roomAccess(status),
  ];
}

beforeEach(() => {
  queue.length = 0;
  executedSql.length = 0;
  verifyMock.mockReset();
  urlMock.mockClear();
});

afterEach(async () => {
  await Promise.all(apps.splice(0).map((app) => app.close()));
});

describe('shoot room collaboration (106a)', () => {
  it('posts a text message and an image attachment message in an open room', async () => {
    const app = createTestApp();

    queue.push(...roomMessageAccess(), {
      kind: 'optional',
      value: {
        id: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd',
        roomId: ROOM_ID,
        senderId: CLIENT_ID,
        text: 'Confirmed call time at 8:45 AM.',
        storagePath: null,
        type: 'text',
      },
    });

    const textRes = await app.inject({
      method: 'POST',
      url: `/v1/shoot-rooms/${ROOM_ID}/messages`,
      headers: { authorization: 'Bearer client' },
      payload: { text: 'Confirmed call time at 8:45 AM.' },
    });
    expect(textRes.statusCode).toBe(201);
    expect(textRes.json().data.type).toBe('text');

    verifyMock.mockResolvedValueOnce({
      width: 1200,
      height: 800,
      mimeType: 'image/jpeg',
    });
    queue.push(...roomMessageAccess(), {
      kind: 'optional',
      value: {
        id: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee',
        roomId: ROOM_ID,
        senderId: PROVIDER_ID,
        text: 'Lighting diagram',
        storagePath: `${ROOM_ID}/diagram.jpg`,
        type: 'image',
      },
    });

    const imgRes = await app.inject({
      method: 'POST',
      url: `/v1/shoot-rooms/${ROOM_ID}/messages`,
      headers: { authorization: 'Bearer provider' },
      payload: { text: 'Lighting diagram', storagePath: `${ROOM_ID}/diagram.jpg` },
    });
    expect(imgRes.statusCode).toBe(201);
    expect(verifyMock).toHaveBeenCalledWith('room-files', `${ROOM_ID}/diagram.jpg`, ROOM_ID);
    expect(imgRes.json().data.type).toBe('image');
  });

  it('rejects non-participants (404) and closed rooms (422 room_closed)', async () => {
    const app = createTestApp();

    queue.push({ kind: 'one', value: { allowed: false } });
    const outsiderRes = await app.inject({
      method: 'POST',
      url: `/v1/shoot-rooms/${ROOM_ID}/messages`,
      headers: { authorization: 'Bearer outsider' },
      payload: { text: 'Hello?' },
    });
    expect(outsiderRes.statusCode).toBe(404);

    queue.push(...roomMessageAccess('closed'));
    const closedRes = await app.inject({
      method: 'POST',
      url: `/v1/shoot-rooms/${ROOM_ID}/messages`,
      headers: { authorization: 'Bearer client' },
      payload: { text: 'Late follow-up' },
    });
    expect(closedRes.statusCode).toBe(422);
    expect(closedRes.json().error.details).toEqual([{ reason: 'room_closed' }]);
  });

  it('creates and updates milestones in an open shoot room', async () => {
    const app = createTestApp();

    queue.push(
      ...roomAccess(),
      { kind: 'one', value: { allowed: true } },
      {
        kind: 'one',
        value: {
          id: MILESTONE_ID,
          roomId: ROOM_ID,
          title: 'Wardrobe fitting',
          dueAt: '2026-11-21T10:00:00.000Z',
          status: 'todo',
          createdBy: PROVIDER_ID,
        },
      },
    );

    const createRes = await app.inject({
      method: 'POST',
      url: `/v1/shoot-rooms/${ROOM_ID}/milestones`,
      headers: { authorization: 'Bearer provider' },
      payload: { title: 'Wardrobe fitting', dueAt: '2026-11-21T10:00:00.000Z' },
    });
    expect(createRes.statusCode).toBe(201);
    expect(createRes.json().data.status).toBe('todo');

    queue.push(
      ...roomAccess(),
      { kind: 'one', value: { allowed: true } },
      {
        kind: 'one',
        value: {
          id: MILESTONE_ID,
          roomId: ROOM_ID,
          title: 'Wardrobe fitting',
          status: 'done',
        },
      },
    );

    const patchRes = await app.inject({
      method: 'PATCH',
      url: `/v1/shoot-rooms/${ROOM_ID}/milestones/${MILESTONE_ID}`,
      headers: { authorization: 'Bearer provider' },
      payload: { status: 'done' },
    });
    expect(patchRes.statusCode).toBe(200);
    expect(patchRes.json().data.status).toBe('done');
  });

  it.each(['POST', 'PATCH'] as const)(
    'rejects customer %s requests for work milestones',
    async (method) => {
      const app = createTestApp();
      queue.push(...roomAccess(), { kind: 'one', value: { allowed: false } });
      const res = await app.inject({
        method,
        url: `/v1/shoot-rooms/${ROOM_ID}/milestones${method === 'PATCH' ? `/${MILESTONE_ID}` : ''}`,
        headers: { authorization: 'Bearer client' },
        payload:
          method === 'POST' ? { title: 'Client-assigned work', dueAt: null } : { status: 'done' },
      });
      expect(res.statusCode).toBe(403);
      expect(
        executedSql.some(({ sql }) => /(?:insert into|update) room_milestones/.test(sql)),
      ).toBe(false);
    },
  );

  it('requires counterparty approval for decisions and prevents self-approval or double resolution', async () => {
    const app = createTestApp();

    // Propose decision as client
    queue.push(...roomAccess(), {
      kind: 'one',
      value: {
        id: DECISION_ID,
        roomId: ROOM_ID,
        title: 'Switch to outdoor rooftop',
        description: 'Golden hour natural light',
        proposedBy: CLIENT_ID,
        status: 'proposed',
      },
    });
    const proposeRes = await app.inject({
      method: 'POST',
      url: `/v1/shoot-rooms/${ROOM_ID}/decisions`,
      headers: { authorization: 'Bearer client' },
      payload: { title: 'Switch to outdoor rooftop', description: 'Golden hour natural light' },
    });
    expect(proposeRes.statusCode).toBe(201);

    // Client tries to approve own decision -> 403 counterparty_required
    queue.push(
      ...roomAccess(),
      { kind: 'one', value: { allowed: true } },
      { kind: 'one', value: sampleBooking('confirmed') },
      { kind: 'one', value: { proposedBy: CLIENT_ID, status: 'proposed' } },
    );
    const selfApproveRes = await app.inject({
      method: 'PATCH',
      url: `/v1/shoot-rooms/${ROOM_ID}/decisions/${DECISION_ID}`,
      headers: { authorization: 'Bearer client' },
      payload: { status: 'agreed' },
    });
    expect(selfApproveRes.statusCode).toBe(403);
    expect(selfApproveRes.json().error.details).toEqual([{ reason: 'counterparty_required' }]);

    // Provider approves decision -> 200
    queue.push(
      ...roomAccess(),
      { kind: 'one', value: { allowed: true } },
      { kind: 'one', value: sampleBooking('confirmed') },
      { kind: 'one', value: { proposedBy: CLIENT_ID, status: 'proposed' } },
      {
        kind: 'one',
        value: { id: DECISION_ID, roomId: ROOM_ID, status: 'agreed' },
      },
    );
    const agreeRes = await app.inject({
      method: 'PATCH',
      url: `/v1/shoot-rooms/${ROOM_ID}/decisions/${DECISION_ID}`,
      headers: { authorization: 'Bearer provider' },
      payload: { status: 'agreed' },
    });
    expect(agreeRes.statusCode).toBe(200);
    expect(agreeRes.json().data.status).toBe('agreed');

    // Re-resolving an already agreed decision -> 409 decision_resolved
    queue.push(
      ...roomAccess(),
      { kind: 'one', value: { allowed: true } },
      { kind: 'one', value: sampleBooking('confirmed') },
      { kind: 'one', value: { proposedBy: CLIENT_ID, status: 'agreed' } },
    );
    const conflictRes = await app.inject({
      method: 'PATCH',
      url: `/v1/shoot-rooms/${ROOM_ID}/decisions/${DECISION_ID}`,
      headers: { authorization: 'Bearer provider' },
      payload: { status: 'rejected' },
    });
    expect(conflictRes.statusCode).toBe(409);
    expect(conflictRes.json().error.details).toEqual([{ reason: 'decision_resolved' }]);
  });
});

describe('gallery proofing and selections (106b)', () => {
  it('publishes only a nonempty draft once and notifies only the booking client', async () => {
    const app = createTestApp();
    const publish = () =>
      app.inject({
        method: 'POST',
        url: `/v1/bookings/${BOOKING_ID}/gallery/publish`,
        headers: { authorization: 'Bearer provider' },
        payload: { round: 2 },
      });
    const prepare = (allowed: boolean, draft = true) => {
      queue.push(
        { kind: 'one', value: { allowed: true } },
        { kind: 'one', value: sampleBooking('proofing') },
        { kind: 'one', value: { allowed } },
      );
      if (allowed) queue.push({ kind: 'optional', value: draft ? { id: GALLERY_ID } : undefined });
    };
    prepare(false);
    expect((await publish()).statusCode).toBe(403);
    prepare(true);
    queue.push({ kind: 'optional', value: undefined });
    expect((await publish()).statusCode).toBe(422);
    prepare(true);
    queue.push(
      { kind: 'optional', value: { id: GALLERY_ID, round: 2, status: 'open_for_selection' } },
      { kind: 'execute' },
    );
    expect((await publish()).statusCode).toBe(201);
    prepare(true, false);
    expect((await publish()).statusCode).toBe(409);
    expect(executedSql.filter((row) => row.sql.includes('revisedProofReady'))).toEqual([
      {
        sql: expect.stringContaining('insert into notifications'),
        params: [CLIENT_ID, BOOKING_ID],
      },
    ]);
  });
  it('requires a selected original for each retouch and upserts one preview per round', async () => {
    const app = createTestApp();
    const replace = (originalImageId?: string) => {
      queue.push(
        { kind: 'one', value: { allowed: true } },
        {
          kind: 'one',
          value: { ...sampleBooking('proofing'), serviceSnapshot: { proofingMode: 'select' } },
        },
        { kind: 'one', value: { allowed: true } },
        { kind: 'optional', value: { id: GALLERY_ID, round: 2 } },
      );
      if (originalImageId)
        queue.push({
          kind: 'optional',
          value: originalImageId === IMAGE_1_ID ? { caption: 'original.jpg' } : undefined,
        });
      else queue.push({ kind: 'optional', value: { imageId: IMAGE_1_ID } });
      if (originalImageId === IMAGE_1_ID)
        queue.push({ kind: 'optional', value: { id: IMAGE_2_ID } });
      return app.inject({
        method: 'POST',
        url: `/v1/bookings/${BOOKING_ID}/gallery-images`,
        headers: { authorization: 'Bearer provider' },
        payload: { storagePath: `${BOOKING_ID}/round-2/revision.webp`, round: 2, originalImageId },
      });
    };
    expect((await replace()).statusCode).toBe(422);
    expect((await replace(IMAGE_2_ID)).statusCode).toBe(422);
    expect(verifyMock).not.toHaveBeenCalled();
    verifyMock.mockResolvedValue({ width: 100, height: 200 });
    expect((await replace(IMAGE_1_ID)).statusCode).toBe(201);
    expect(executedSql.at(-1)?.sql).toContain('on conflict(original_image_id,proof_round)');
    expect(executedSql.at(-1)?.sql).toContain('provenance=excluded.provenance');
    expect(executedSql.at(-1)?.params?.slice(-4)).toEqual([
      'original.jpg',
      'captured',
      2,
      IMAGE_1_ID,
    ]);
  });
  it('accepts direct retouch uploads when Drive picks have no local original to replace', async () => {
    const app = createTestApp();
    verifyMock.mockResolvedValueOnce({ width: 1280, height: 853 });
    queue.push(
      { kind: 'one', value: { allowed: true } },
      {
        kind: 'one',
        value: { ...sampleBooking('proofing'), serviceSnapshot: { proofingMode: 'select' } },
      },
      { kind: 'one', value: { allowed: true } },
      { kind: 'optional', value: { id: GALLERY_ID, round: 2 } },
      { kind: 'optional', value: undefined },
      { kind: 'optional', value: { id: IMAGE_2_ID } },
    );
    const response = await app.inject({
      method: 'POST',
      url: `/v1/bookings/${BOOKING_ID}/gallery-images`,
      headers: { authorization: 'Bearer provider' },
      payload: {
        storagePath: `${BOOKING_ID}/round-2/revision.webp`,
        round: 2,
        caption: 'revision.jpg',
      },
    });
    expect(response.statusCode).toBe(201);
    expect(response.json().data.id).toBe(IMAGE_2_ID);
    expect(verifyMock).toHaveBeenCalled();
    expect(executedSql.at(-1)?.sql).toContain('insert into gallery_images');
  });
  it('attaches a Drive folder only in an editable round and saves the customer’s selected filenames', async () => {
    const app = createTestApp();
    const url = 'https://drive.google.com/drive/folders/preview-set';
    const patchDrive = (url: string) =>
      app.inject({
        method: 'PATCH',
        url: `/v1/bookings/${BOOKING_ID}/gallery-drive`,
        headers: { authorization: 'Bearer provider' },
        payload: { url, add: true },
      });
    expect(
      (await patchDrive('https://drive.google.com.example.org/drive/folders/example')).statusCode,
    ).toBe(400);
    queue.push(
      { kind: 'one', value: { allowed: true } },
      { kind: 'one', value: sampleBooking('in_progress') },
      { kind: 'one', value: { allowed: true } },
      { kind: 'one', value: { id: GALLERY_ID, round: 1 } },
      { kind: 'execute' },
    );
    expect((await patchDrive(url)).statusCode).toBe(200);

    const drivePhotoNames = ['portrait-a.webp', 'portrait-b.webp'];
    queue.push(
      { kind: 'one', value: { allowed: true } },
      { kind: 'one', value: sampleBooking('proofing') },
      { kind: 'one', value: { id: GALLERY_ID, status: 'open_for_selection', round: 1 } },
      { kind: 'rows', value: [] },
      { kind: 'optional', value: { url } },
      { kind: 'execute' },
      { kind: 'one', value: { id: GALLERY_ID, status: 'selection_submitted', round: 1 } },
    );
    const selected = await app.inject({
      method: 'POST',
      url: `/v1/bookings/${BOOKING_ID}/selections`,
      headers: { authorization: 'Bearer client' },
      payload: { imageIds: [], drivePhotoNames },
    });
    expect(selected.statusCode).toBe(201);
    expect(executedSql).toContainEqual(
      expect.objectContaining({
        sql: expect.stringContaining('update gallery_drive_sources set selected_names'),
        params: [GALLERY_ID, 1, drivePhotoNames],
      }),
    );
  });

  const groupUrl = '/v1/bookings/' + BOOKING_ID + '/gallery-groups';
  const groupInput = {
    round: 1,
    action: 'group',
    images: [
      { id: IMAGE_1_ID, key: null },
      { id: IMAGE_2_ID, key: null },
    ],
  };
  const changeGroups = (payload: unknown) =>
    createTestApp().inject({
      method: 'PATCH',
      url: groupUrl,
      headers: { authorization: 'Bearer provider' },
      payload: payload as Record<string, unknown>,
    });
  function editableGroup(round = 1) {
    queue.push(
      { kind: 'one', value: { allowed: true } },
      { kind: 'one', value: sampleBooking('in_progress') },
      { kind: 'one', value: { allowed: true } },
      { kind: 'one', value: { id: GALLERY_ID, round } },
    );
  }
  it('requires distinct images, provider access and the current proof round', async () => {
    expect(
      (await changeGroups({ ...groupInput, images: [groupInput.images[0], groupInput.images[0]] }))
        .statusCode,
    ).toBe(400);
    expect((await changeGroups({ ...groupInput, images: [groupInput.images[0]] })).statusCode).toBe(
      400,
    );
    queue.push(
      { kind: 'one', value: { allowed: true } },
      { kind: 'one', value: sampleBooking('in_progress') },
      { kind: 'one', value: { allowed: false } },
    );
    expect((await changeGroups(groupInput)).statusCode).toBe(403);
    editableGroup(2);
    expect((await changeGroups(groupInput)).statusCode).toBe(409);
    expect(executedSql.some((row) => row.sql.includes('update gallery_images'))).toBe(false);
  });
  it('rejects a running group job and incomplete edits from a stale or foreign group', async () => {
    editableGroup();
    queue.push({ kind: 'optional', value: { status: 'running' } });
    expect((await changeGroups(groupInput)).statusCode).toBe(409);
    editableGroup();
    queue.push(
      { kind: 'optional', value: { status: 'ready' } },
      { kind: 'rows', value: [{ id: IMAGE_1_ID }] },
    );
    expect((await changeGroups(groupInput)).statusCode).toBe(409);
    expect(executedSql.at(-1)?.sql).toContain('is not distinct from chosen.key');
  });
  it.each(['group', 'separate', 'automatic'])(
    'saves %s only for the submitted images in this gallery',
    async (action) => {
      editableGroup();
      queue.push(
        { kind: 'optional', value: { status: 'ready' } },
        { kind: 'rows', value: groupInput.images },
      );
      if (action === 'automatic') queue.push({ kind: 'execute' });
      const result = await changeGroups({ ...groupInput, action });
      expect(result.statusCode).toBe(200);
      const update = executedSql.find((row) => row.sql.includes('update gallery_images'));
      expect(update?.params?.slice(0, 4)).toEqual([
        GALLERY_ID,
        1,
        JSON.stringify(groupInput.images),
        action,
      ]);
      if (action === 'group') expect(update?.params?.[4]).toMatch(/^manual:/);
      expect(executedSql.some((row) => row.sql.includes('enqueue_gallery_groups'))).toBe(
        action === 'automatic',
      );
    },
  );
  it('allows initial uploads and blocks proofing uploads outside an open revision round', async () => {
    const app = createTestApp();

    verifyMock.mockResolvedValueOnce({
      width: 1280,
      height: 853,
      mimeType: 'image/jpeg',
    });
    queue.push(
      { kind: 'one', value: { allowed: true } },
      { kind: 'one', value: sampleBooking('in_progress') },
      { kind: 'one', value: { allowed: true } },
      { kind: 'one', value: { id: GALLERY_ID } },
      {
        kind: 'optional',
        value: {
          id: IMAGE_1_ID,
          galleryId: GALLERY_ID,
          storagePath: `${BOOKING_ID}/shot-01.jpg`,
          width: 1280,
          height: 853,
          caption: 'Look 1',
          provenance: 'captured',
        },
      },
    );

    const uploadRes = await app.inject({
      method: 'POST',
      url: `/v1/bookings/${BOOKING_ID}/gallery-images`,
      headers: { authorization: 'Bearer provider' },
      payload: {
        storagePath: `${BOOKING_ID}/shot-01.jpg`,
        caption: 'Look 1',
        provenance: 'captured',
      },
    });
    expect(uploadRes.statusCode).toBe(201);
    expect(uploadRes.json().data.id).toBe(IMAGE_1_ID);

    // Locked once booking moves to proofing -> 422 gallery_locked
    queue.push(
      { kind: 'one', value: { allowed: true } },
      { kind: 'one', value: sampleBooking('proofing') },
      { kind: 'one', value: { allowed: true } },
      { kind: 'optional', value: undefined },
    );
    const lockedRes = await app.inject({
      method: 'POST',
      url: `/v1/bookings/${BOOKING_ID}/gallery-images`,
      headers: { authorization: 'Bearer provider' },
      payload: { storagePath: `${BOOKING_ID}/shot-02.jpg` },
    });
    expect(lockedRes.statusCode).toBe(422);
    expect(lockedRes.json().error.details).toEqual([{ reason: 'gallery_locked' }]);
  });

  it('submits client selections by round, rejects foreign image IDs, and lets provider reopen next round', async () => {
    const app = createTestApp();

    // Foreign/invalid imageId in selection -> 422 invalid_selection
    queue.push(
      { kind: 'one', value: { allowed: true } },
      { kind: 'one', value: sampleBooking('proofing') },
      { kind: 'one', value: { id: GALLERY_ID, status: 'open_for_selection', round: 1 } },
      { kind: 'rows', value: [{ id: IMAGE_1_ID }] }, // requested 2, found 1
    );
    const invalidSelRes = await app.inject({
      method: 'POST',
      url: `/v1/bookings/${BOOKING_ID}/selections`,
      headers: { authorization: 'Bearer client' },
      payload: { imageIds: [IMAGE_1_ID, IMAGE_2_ID] },
    });
    expect(invalidSelRes.statusCode).toBe(422);
    expect(invalidSelRes.json().error.details).toEqual([{ reason: 'invalid_selection' }]);

    // Valid client selection submission -> 201
    queue.push(
      { kind: 'one', value: { allowed: true } },
      { kind: 'one', value: sampleBooking('proofing') },
      { kind: 'one', value: { id: GALLERY_ID, status: 'open_for_selection', round: 1 } },
      { kind: 'rows', value: [{ id: IMAGE_1_ID }, { id: IMAGE_2_ID }] },
      { kind: 'rows', value: [{ id: IMAGE_1_ID }] },
      { kind: 'execute', value: 1 },
      { kind: 'execute', value: 1 },
      { kind: 'execute', value: 1 },
      { kind: 'one', value: { id: GALLERY_ID, status: 'selection_submitted', round: 1 } },
    );
    const submitRes = await app.inject({
      method: 'POST',
      url: `/v1/bookings/${BOOKING_ID}/selections`,
      headers: { authorization: 'Bearer client' },
      payload: {
        imageIds: [IMAGE_1_ID, IMAGE_2_ID],
        feedback: [{ imageId: IMAGE_1_ID, note: 'Brighten the face', x: 0.4, y: 0.3 }],
      },
    });
    expect(submitRes.statusCode).toBe(201);
    expect(submitRes.json().data.status).toBe('selection_submitted');
    expect(executedSql).toContainEqual(
      expect.objectContaining({
        sql: expect.stringContaining('insert into photo_feedback'),
        params: [IMAGE_1_ID, 1, expect.any(String), 'Brighten the face', 0.4, 0.3],
      }),
    );

    // Provider reopens selection for round 2 -> 200
    queue.push(
      { kind: 'one', value: { allowed: true } },
      { kind: 'one', value: sampleBooking('proofing') },
      { kind: 'one', value: { allowed: true } },
      {
        kind: 'one',
        value: {
          id: GALLERY_ID,
          status: 'selection_submitted',
          round: 1,
          revisionRequestedAt: '2026-11-20T00:00:00Z',
        },
      },
      { kind: 'one', value: { id: GALLERY_ID, status: 'open_for_selection', round: 2 } },
      { kind: 'execute' },
    );
    const reopenRes = await app.inject({
      method: 'POST',
      url: `/v1/bookings/${BOOKING_ID}/selections/reopen`,
      headers: { authorization: 'Bearer provider' },
    });
    expect(reopenRes.statusCode).toBe(200);
    expect(reopenRes.json().data).toEqual({
      id: GALLERY_ID,
      status: 'open_for_selection',
      round: 2,
    });
  });
});

describe('deliveries, reviews, and timeline (106c–106d)', () => {
  it('registers delivery files only when booking is in proofing', async () => {
    const app = createTestApp();

    // Non-proofing status -> 422 delivery_locked
    queue.push(
      { kind: 'one', value: { allowed: true } },
      { kind: 'one', value: sampleBooking('in_progress') },
      { kind: 'one', value: { allowed: true } },
    );
    const lockedRes = await app.inject({
      method: 'POST',
      url: `/v1/bookings/${BOOKING_ID}/deliveries`,
      headers: { authorization: 'Bearer provider' },
      payload: { storagePath: `${BOOKING_ID}/final.zip`, fileName: 'final.zip' },
    });
    expect(lockedRes.statusCode).toBe(422);
    expect(lockedRes.json().error.details).toEqual([{ reason: 'delivery_locked' }]);

    queue.push(
      { kind: 'one', value: { allowed: true } },
      { kind: 'one', value: sampleBooking('proofing') },
      { kind: 'one', value: { allowed: true } },
      { kind: 'optional', value: undefined },
    );
    const noSelection = await app.inject({
      method: 'POST',
      url: `/v1/bookings/${BOOKING_ID}/deliveries`,
      headers: { authorization: 'Bearer provider' },
      payload: { storagePath: `${BOOKING_ID}/final.webp`, fileName: 'final.webp' },
    });
    expect(noSelection.statusCode).toBe(422);
    expect(noSelection.json().error.details).toEqual([{ reason: 'selection_delivery_required' }]);
    expect(verifyMock).not.toHaveBeenCalled();

    // Proofing status -> 201
    verifyMock.mockResolvedValueOnce({
      width: 0,
      height: 0,
      mimeType: 'application/zip',
    });
    queue.push(
      { kind: 'one', value: { allowed: true } },
      { kind: 'one', value: sampleBooking('proofing') },
      { kind: 'one', value: { allowed: true } },
      { kind: 'optional', value: { round: 1 } },
      {
        kind: 'one',
        value: {
          id: 'ffffffff-ffff-4fff-8fff-ffffffffffff',
          bookingId: BOOKING_ID,
          storagePath: `${BOOKING_ID}/final.zip`,
          fileName: 'final.zip',
          mimeType: 'application/zip',
        },
      },
    );
    const okRes = await app.inject({
      method: 'POST',
      url: `/v1/bookings/${BOOKING_ID}/deliveries`,
      headers: { authorization: 'Bearer provider' },
      payload: { storagePath: `${BOOKING_ID}/final.zip`, fileName: 'final.zip' },
    });
    expect(okRes.statusCode).toBe(201);
    expect(verifyMock).toHaveBeenCalledWith(
      'deliveries',
      `${BOOKING_ID}/final.zip`,
      BOOKING_ID,
      false,
    );
    expect(okRes.json().data.fileName).toBe('final.zip');
  });

  it('allows one client review after booking completion and rejects premature or duplicate reviews', async () => {
    const app = createTestApp();

    // Provider cannot post review -> 403 forbidden
    queue.push(
      { kind: 'one', value: { allowed: true } },
      { kind: 'one', value: sampleBooking('completed') },
    );
    const providerRes = await app.inject({
      method: 'POST',
      url: `/v1/bookings/${BOOKING_ID}/reviews`,
      headers: { authorization: 'Bearer provider' },
      payload: { rating: 5, comment: 'Great client' },
    });
    expect(providerRes.statusCode).toBe(403);

    // Delivered but not yet completed -> 422 booking_not_completed
    queue.push(
      { kind: 'one', value: { allowed: true } },
      { kind: 'one', value: sampleBooking('delivered') },
    );
    const prematureRes = await app.inject({
      method: 'POST',
      url: `/v1/bookings/${BOOKING_ID}/reviews`,
      headers: { authorization: 'Bearer client' },
      payload: { rating: 5, comment: 'Awesome photos' },
    });
    expect(prematureRes.statusCode).toBe(422);
    expect(prematureRes.json().error.details).toEqual([{ reason: 'booking_not_completed' }]);

    // Completed booking -> 201
    queue.push(
      { kind: 'one', value: { allowed: true } },
      { kind: 'one', value: sampleBooking('completed') },
      {
        kind: 'one',
        value: {
          id: '12121212-1212-4121-8121-121212121212',
          bookingId: BOOKING_ID,
          authorId: CLIENT_ID,
          photographerId: PHOTOGRAPHER_ID,
          studioId: null,
          rating: 5,
          comment: 'Exceeded expectations',
        },
      },
    );
    const okRes = await app.inject({
      method: 'POST',
      url: `/v1/bookings/${BOOKING_ID}/reviews`,
      headers: { authorization: 'Bearer client' },
      payload: { rating: 5, comment: 'Exceeded expectations' },
    });
    expect(okRes.statusCode).toBe(201);
    expect(okRes.json().data.rating).toBe(5);

    // Duplicate lifetime review -> DB 23505 mapped to 409 already_exists
    queue.push(
      { kind: 'one', value: { allowed: true } },
      { kind: 'one', value: sampleBooking('completed') },
      { kind: 'throw', error: { code: '23505', constraint: 'reviews_booking_id_key' } },
    );
    const dupRes = await app.inject({
      method: 'POST',
      url: `/v1/bookings/${BOOKING_ID}/reviews`,
      headers: { authorization: 'Bearer client' },
      payload: { rating: 4, comment: 'Second review' },
    });
    expect(dupRes.statusCode).toBe(409);
    expect(dupRes.json().error.details).toEqual([{ reason: 'already_exists' }]);
  });

  it('returns caller timeline bookings within valid range and rejects ranges over 62 days', async () => {
    const app = createTestApp();

    const badRangeRes = await app.inject({
      method: 'GET',
      url: '/v1/me/timeline?from=2026-11-01T00:00:00.000Z&to=2027-02-01T00:00:00.000Z',
      headers: { authorization: 'Bearer client' },
    });
    expect(badRangeRes.statusCode).toBe(400);
    expect(badRangeRes.json().error.details).toEqual([{ reason: 'invalid_range' }]);

    queue.push({ kind: 'rows', value: [sampleBooking('confirmed')] });
    const okRes = await app.inject({
      method: 'GET',
      url: '/v1/me/timeline?from=2026-11-01T00:00:00.000Z&to=2026-12-01T00:00:00.000Z',
      headers: { authorization: 'Bearer client' },
    });
    expect(okRes.statusCode).toBe(200);
    expect(okRes.json().data).toHaveLength(1);
    expect(okRes.json().data[0].id).toBe(BOOKING_ID);
  });
  // ---- Enhanced edge cases for shoot rooms ----
  describe('enhanced edge cases for shoot rooms', () => {
    it('rejects client trying to approve own decision (403 counterparty_required)', async () => {
      const app = createTestApp();
      // propose decision as client
      queue.push(...roomAccess(), {
        kind: 'one',
        value: {
          id: DECISION_ID,
          roomId: ROOM_ID,
          title: 'Switch',
          description: 'desc',
          proposedBy: CLIENT_ID,
          status: 'proposed',
        },
      });
      const proposeRes = await app.inject({
        method: 'POST',
        url: `/v1/shoot-rooms/${ROOM_ID}/decisions`,
        headers: { authorization: 'Bearer client' },
        payload: { title: 'Switch', description: 'desc' },
      });
      expect(proposeRes.statusCode).toBe(201);
      // client attempts self‑approval
      queue.push(
        ...roomAccess(),
        { kind: 'one', value: { allowed: true } }, // booking
        { kind: 'one', value: sampleBooking('confirmed') },
        { kind: 'one', value: { proposedBy: CLIENT_ID, status: 'proposed' } },
      );
      const selfApprove = await app.inject({
        method: 'PATCH',
        url: `/v1/shoot-rooms/${ROOM_ID}/decisions/${DECISION_ID}`,
        headers: { authorization: 'Bearer client' },
        payload: { status: 'agreed' },
      });
      expect(selfApprove.statusCode).toBe(403);
      expect(selfApprove.json().error.details).toEqual([{ reason: 'counterparty_required' }]);
    });

    it('returns 422 when posting a milestone to a closed room', async () => {
      const app = createTestApp();
      queue.push(...roomAccess('closed'));
      const res = await app.inject({
        method: 'POST',
        url: `/v1/shoot-rooms/${ROOM_ID}/milestones`,
        headers: { authorization: 'Bearer provider' },
        payload: { title: 'Edit', dueAt: '2026-12-01T00:00:00.000Z' },
      });
      expect(res.statusCode).toBe(422);
      expect(res.json().error.details).toEqual([{ reason: 'room_closed' }]);
    });

    it('fails image upload when storage verification throws', async () => {
      const app = createTestApp();
      verifyMock.mockRejectedValueOnce(new Error('Verification failed'));
      queue.push({ kind: 'one', value: { allowed: true } });
      const res = await app.inject({
        method: 'POST',
        url: `/v1/shoot-rooms/${ROOM_ID}/messages`,
        headers: { authorization: 'Bearer provider' },
        payload: { text: 'bad image', storagePath: `${ROOM_ID}/bad.jpg` },
      });
      expect(res.statusCode).toBe(500);
    });

    it('maps duplicate decision DB error to 409 decision_resolved', async () => {
      const app = createTestApp();
      queue.push(
        ...roomAccess(),
        { kind: 'one', value: { allowed: true } }, // booking
        { kind: 'one', value: sampleBooking('confirmed') },
        { kind: 'throw', error: { code: '23505', constraint: 'room_decisions_pkey' } },
      );
      const res = await app.inject({
        method: 'PATCH',
        url: `/v1/shoot-rooms/${ROOM_ID}/decisions/${DECISION_ID}`,
        headers: { authorization: 'Bearer provider' },
        payload: { status: 'agreed' },
      });
      expect(res.statusCode).toBe(409);
      expect(res.json().error.details).toEqual([{ reason: 'already_exists' }]);
    });
  });
});
