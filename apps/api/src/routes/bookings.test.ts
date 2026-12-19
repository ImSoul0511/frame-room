import { envSchema, type ApiEnv } from '../config/env.js';
import type { Booking, CreativeProject } from '@frameroom/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { buildApp } from '../app.js';
import type { Identity } from '../lib/auth.js';
import { ApiError } from '../lib/errors.js';
import type { Database, Transaction } from '../repositories/database.js';
import * as access from '../services/access.js';
import * as catalog from '../services/catalog.js';

vi.mock('../services/access.js');
vi.mock('../services/catalog.js', async () => {
  const actual =
    await vi.importActual<typeof import('../services/catalog.js')>('../services/catalog.js');
  return {
    ...actual,
    assertProviderOwnership: vi.fn().mockResolvedValue(undefined),
  };
});
vi.mock('../services/media.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../services/media.js')>();
  return {
    ...actual,
    MediaService: vi.fn(function () {
      return {
        url: vi.fn().mockResolvedValue('https://signed.example.com/file'),
        galleryUrls: vi.fn((paths: string[]) =>
          Promise.resolve(
            new Map(
              paths.map((path) => [
                path,
                {
                  url: 'https://signed.example.com/file',
                  thumbnailUrl: 'https://signed.example.com/thumbnail',
                },
              ]),
            ),
          ),
        ),
        verify: vi.fn(),
        prepareDelivery: vi.fn().mockResolvedValue({ token: 'fixture' }),
        verifyOriginalDelivery: vi.fn().mockResolvedValue({ contentType: 'image/jpeg' }),
      };
    }),
  };
});

const TEST_ENV: ApiEnv = envSchema.parse({
  HOST: '127.0.0.1',
  PORT: 3001,
  LOG_LEVEL: 'silent',
  WEB_ORIGIN: 'http://localhost:5173',
  DATABASE_URL: 'postgres://localhost:5432/frameroom_test',
  SUPABASE_URL: 'https://example.supabase.co',
  SUPABASE_ANON_KEY: 'anon-key',
  SUPABASE_SERVICE_ROLE_KEY: 'service-role-key',
});

const CLIENT_ID = '11111111-1111-4111-8111-111111111111';
const PROVIDER_USER_ID = '22222222-2222-4222-8222-222222222222';
const OUTSIDER_ID = '33333333-3333-4333-8333-333333333333';
const PROJECT_ID = '44444444-4444-4444-8444-444444444444';
const SERVICE_ID = '55555555-5555-4555-8555-555555555555';
const PHOTOGRAPHER_ID = '66666666-6666-4666-8666-666666666666';
const ADDON_ID = '77777777-7777-4777-8777-777777777777';
const BOOKING_ID = '88888888-8888-4888-8888-888888888888';

const SAMPLE_BOOKING = {
  id: BOOKING_ID,
  clientId: CLIENT_ID,
  projectId: PROJECT_ID,
  serviceId: SERVICE_ID,
  ownerType: 'photographer',
  photographerId: PHOTOGRAPHER_ID,
  studioId: null,
  assignedPhotographerId: PHOTOGRAPHER_ID,
  status: 'pending',
  scheduledStart: '2030-05-10T08:00:00.000Z',
  scheduledEnd: '2030-05-10T10:00:00.000Z',
  totalPrice: 1200,
  serviceName: 'Editorial Portrait',
  serviceSnapshot: {},
  note: '',
  version: 1,
  agreedBriefVersion: null,
  createdAt: '2030-05-01T00:00:00.000Z',
  updatedAt: '2030-05-01T00:00:00.000Z',
} as unknown as Booking;

const SAMPLE_PROJECT = {
  id: PROJECT_ID,
  ownerId: CLIENT_ID,
  title: 'Spring Editorial',
  idea: 'Natural light studio look',
  brief: null,
  referencePaths: [],
  version: 1,
  bookingId: null,
  createdAt: '2030-05-01T00:00:00.000Z',
  updatedAt: '2030-05-01T00:00:00.000Z',
} as unknown as CreativeProject;

const USERS: Record<string, Identity> = {
  'client-token': { id: CLIENT_ID, isVerified: true },
  'provider-token': { id: PROVIDER_USER_ID, isVerified: true },
  'outsider-token': { id: OUTSIDER_ID, isVerified: true },
  'unverified-token': { id: CLIENT_ID, isVerified: false },
};

function createFakeTx() {
  return {
    one: vi.fn(),
    optional: vi.fn(),
    rows: vi.fn(),
    execute: vi.fn().mockResolvedValue(1),
  };
}

function createTestApp(fakeTx = createFakeTx()) {
  const fakeDb: Database = {
    isConfigured: true,
    run: async <T>(_userId: string | null, fn: (tx: Transaction) => Promise<T>) =>
      fn(fakeTx as unknown as Transaction),
    close: async () => undefined,
  };
  const app = buildApp(TEST_ENV, {
    db: fakeDb,
    authenticate: async (header) => {
      const token = header?.replace(/^Bearer\s+/i, '') ?? '';
      const user = USERS[token];
      if (!user) throw new ApiError(401, 'UNAUTHORIZED', 'invalid_token');
      return user;
    },
  });
  return { app, tx: fakeTx };
}

describe('booking routes (105a)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(access.project).mockResolvedValue(SAMPLE_PROJECT);
    vi.mocked(access.booking).mockResolvedValue(SAMPLE_BOOKING);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('rechecks private message attachment access before exposing storage paths', async () => {
    const { app, tx } = createTestApp();
    tx.one.mockRejectedValueOnce(new ApiError(404, 'NOT_FOUND', 'not_found'));
    const response = await app.inject({
      method: 'GET',
      url: '/v1/conversation-messages/' + BOOKING_ID + '/file',
      headers: { authorization: 'Bearer outsider-token' },
    });
    expect(response.statusCode).toBe(404);
    expect(tx.one).toHaveBeenCalledWith(
      expect.stringContaining('private.can_read_conversation_message(id)'),
      [BOOKING_ID],
    );
    expect(response.body).not.toContain('storagePath');
    await app.close();
  });
  it('enforces authentication and verified email on booking endpoints', async () => {
    const { app } = createTestApp();

    const unauth = await app.inject({ method: 'GET', url: '/v1/bookings' });
    expect(unauth.statusCode).toBe(401);

    const unverified = await app.inject({
      method: 'GET',
      url: '/v1/bookings',
      headers: { authorization: 'Bearer unverified-token' },
    });
    expect(unverified.statusCode).toBe(403);
    await app.close();
  });

  it('filters upcoming provider work before the limit with nearest shoots first', async () => {
    const { app, tx } = createTestApp();
    const headers = { authorization: 'Bearer provider-token' };
    const url = '/v1/bookings?studioStatus=upcoming';
    expect((await app.inject({ url, headers })).statusCode).toBe(400);
    tx.rows.mockResolvedValueOnce([]);
    expect(
      (await app.inject({ url: url + '&studioId=cccccccc-cccc-4ccc-8ccc-cccccccccccc', headers }))
        .statusCode,
    ).toBe(200);
    const sql = tx.rows.mock.calls[0][0];
    expect(sql).toContain('private.can_read_booking');
    expect(sql).toContain("b.status='confirmed' and b.scheduled_end>now()");
    expect(sql).toContain('order by b.scheduled_start asc');
    await app.close();
  });

  it('checks the manager of the requested studio before listing pending bookings', async () => {
    const { app, tx } = createTestApp();
    const studioId = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
    const url = `/v1/bookings?studioId=${studioId}&studioStatus=pending`;
    const headers = { authorization: 'Bearer provider-token' };
    vi.mocked(access.manager).mockRejectedValueOnce(new ApiError(403, 'FORBIDDEN', 'forbidden'));
    expect((await app.inject({ url, headers })).statusCode).toBe(403);
    expect(tx.rows).not.toHaveBeenCalled();
    tx.rows.mockResolvedValueOnce([]);
    expect((await app.inject({ url, headers })).statusCode).toBe(200);
    expect(access.manager).toHaveBeenCalledWith(tx, studioId);
    expect(tx.rows).toHaveBeenCalledWith(expect.stringContaining('b.studio_id=$1'), [
      studioId,
      USERS['provider-token'].id,
      true,
    ]);
    await app.close();
  });

  it('includes client display names without narrowing the authorized booking list', async () => {
    const { app, tx } = createTestApp();
    const listed = { ...SAMPLE_BOOKING, clientName: 'Schedule Client' };
    tx.rows.mockResolvedValueOnce([listed]);
    const res = await app.inject({
      method: 'GET',
      url: '/v1/bookings',
      headers: { authorization: 'Bearer provider-token' },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().data).toEqual([listed]);
    expect(tx.rows.mock.calls[0][0]).toContain('p.display_name as client_name');
    expect(tx.rows.mock.calls[0][0]).toContain('private.can_read_booking(b.id)');
    await app.close();
  });

  it('summarizes submitted selections without returning gallery records', async () => {
    const { app, tx } = createTestApp();
    const booking = {
      ...SAMPLE_BOOKING,
      scheduledStart: '2020-05-10T08:00:00Z',
      scheduledEnd: '2020-05-10T10:00:00Z',
      status: 'proofing',
      serviceSnapshot: { proofingMode: 'select' },
    };
    const gallery = { status: 'selection_submitted', round: 1 };
    tx.rows.mockResolvedValueOnce([
      { ...booking, gallery },
      { ...booking, gallery: { ...gallery, approvedRound: 1 } },
      { ...booking, gallery: { ...gallery, revisionRequestedAt: '2026-01-01' } },
    ]);
    const res = await app.inject({
      method: 'GET',
      url: '/v1/bookings',
      headers: { authorization: 'Bearer provider-token' },
    });
    expect(res.json().data).toEqual([
      { ...booking, proofingStage: 'awaitingSelectionApproval' },
      { ...booking, proofingStage: 'preparingDelivery' },
      { ...booking, proofingStage: 'revisionRequested' },
    ]);
    await app.close();
  });

  it.each([
    ['select', 1, null, 201],
    ['select', 2, 1, 422],
    ['album', 1, null, 422],
    ['print', 1, null, 422],
    ['print', 2, 2, 201],
  ] as const)(
    'checks %s round %i for both upload and registration',
    async (mode, round, approvedRound, expected) => {
      const { app, tx } = createTestApp();
      vi.mocked(access.booking).mockResolvedValue({
        ...SAMPLE_BOOKING,
        scheduledStart: '2020-05-10T08:00:00Z',
        scheduledEnd: '2020-05-10T10:00:00Z',
        status: 'proofing',
        serviceSnapshot: { proofingMode: mode },
      });
      const file = { fileName: 'final.jpg', size: 123 };
      tx.one.mockResolvedValue({ id: 'file', ...file });
      for (const action of ['delivery-upload', 'deliveries']) {
        tx.optional.mockResolvedValueOnce({ round, approvedRound });
        const res = await app.inject({
          method: 'POST',
          url: `/v1/bookings/${BOOKING_ID}/${action}`,
          headers: { authorization: 'Bearer provider-token' },
          payload: { ...file, storagePath: 'fixture' },
        });
        expect(res.statusCode).toBe(expected);
      }
      expect(access.providerSide).toHaveBeenCalledTimes(2);
      expect(tx.optional.mock.calls[0][0]).toContain('revision_requested_at is null');
      if (expected === 201)
        expect(tx.one).toHaveBeenCalledWith(expect.stringContaining('insert into deliveries'), [
          BOOKING_ID,
          'fixture',
          'final.jpg',
          'image/jpeg',
          round,
          123,
        ]);
      else expect(tx.one).not.toHaveBeenCalled();
      await app.close();
    },
  );

  it.each(['completed', 'proofing'] as const)(
    'blocks %s delivery outside its valid window',
    async (status) => {
      const { app, tx } = createTestApp();
      vi.mocked(access.booking).mockResolvedValue({ ...SAMPLE_BOOKING, status } as Booking);
      const response = await app.inject({
        method: 'POST',
        url: `/v1/bookings/${BOOKING_ID}/delivery-upload`,
        headers: { authorization: 'Bearer provider-token' },
        payload: { fileName: 'final.jpg', size: 123 },
      });
      expect(response.statusCode).toBe(422);
      expect(response.json().error.details[0].reason).toBe(
        status === 'completed' ? 'delivery_locked' : 'submission_too_early',
      );
      expect(tx.execute).not.toHaveBeenCalled();
      await app.close();
    },
  );
  it('stages, changes and removes a Drive link only for an eligible booking and round', async () => {
    const { app, tx } = createTestApp();
    vi.mocked(access.booking).mockResolvedValue({
      ...SAMPLE_BOOKING,
      scheduledStart: '2020-05-10T08:00:00Z',
      scheduledEnd: '2020-05-10T10:00:00Z',
      status: 'proofing',
      serviceSnapshot: { proofingMode: 'select' },
    });
    const send = (url: string | null, id?: string) =>
      app.inject({
        method: 'PATCH',
        url: `/v1/bookings/${BOOKING_ID}/delivery-drive`,
        headers: { authorization: 'Bearer provider-token' },
        payload: { url, id, round: 1, label: 'Video' },
      });
    const link = 'https://drive.google.com/file/d/clip/view?usp=sharing';
    expect((await send('https://drive.google.com.invalid/file/d/x/view')).statusCode).toBe(400);
    expect((await send(null)).statusCode).toBe(400);
    tx.optional.mockResolvedValueOnce(null).mockResolvedValueOnce({ round: 2, approvedRound: 2 });
    expect((await send(link)).statusCode).toBe(422);
    expect((await send(link)).statusCode).toBe(409);
    expect(tx.one).not.toHaveBeenCalled();
    tx.optional.mockResolvedValue({ round: 1 });
    tx.one.mockResolvedValue({ id: ADDON_ID });
    tx.optional.mockResolvedValueOnce({ round: 1 }).mockResolvedValueOnce(null);
    expect((await send(link)).statusCode).toBe(200);
    expect(tx.one).toHaveBeenCalledWith(expect.stringContaining('insert into deliveries'), [
      BOOKING_ID,
      1,
      link,
      'Video',
    ]);
    const folder = 'https://drive.google.com/drive/u/0/folders/videos';
    expect((await send(folder, ADDON_ID)).statusCode).toBe(200);
    expect(tx.one).toHaveBeenCalledWith(expect.stringContaining('update deliveries'), [
      BOOKING_ID,
      1,
      ADDON_ID,
      folder,
      'Video',
    ]);
    expect((await send(null, ADDON_ID)).statusCode).toBe(200);
    expect(tx.one).toHaveBeenCalledWith(expect.stringContaining('delete from deliveries'), [
      BOOKING_ID,
      1,
      ADDON_ID,
    ]);
    expect(access.providerSide).toHaveBeenCalledTimes(5);
    await app.close();
  });

  it('only associates final files with a selected original and replaces the same delivery slot', async () => {
    const { app, tx } = createTestApp();
    vi.mocked(access.booking).mockResolvedValue({
      ...SAMPLE_BOOKING,
      scheduledStart: '2020-05-10T08:00:00Z',
      scheduledEnd: '2020-05-10T10:00:00Z',
      status: 'proofing',
      serviceSnapshot: { proofingMode: 'select' },
    });
    const send = () =>
      app.inject({
        method: 'POST',
        url: `/v1/bookings/${BOOKING_ID}/deliveries`,
        headers: { authorization: 'Bearer provider-token' },
        payload: {
          originalImageId: ADDON_ID,
          round: 1,
          storagePath: 'fixture',
          fileName: 'edited.jpg',
          size: 123,
        },
      });
    tx.optional.mockResolvedValueOnce({ round: 1 }).mockResolvedValueOnce(null);
    expect((await send()).statusCode).toBe(422);
    expect(tx.one).not.toHaveBeenCalled();
    tx.optional
      .mockResolvedValueOnce({ round: 1 })
      .mockResolvedValueOnce({ caption: 'original' })
      .mockResolvedValueOnce(null);
    tx.one.mockResolvedValue({ id: 'file' });
    expect((await send()).statusCode).toBe(201);
    expect(tx.one).toHaveBeenCalledWith(
      expect.stringContaining('on conflict(original_image_id,selection_round)'),
      [BOOKING_ID, 'fixture', 'edited.jpg', 'image/jpeg', 1, 123, ADDON_ID],
    );
    await app.close();
  });

  it('creates a booking with snapshotted service/add-ons and bumps project version', async () => {
    const { app, tx } = createTestApp();
    tx.one
      .mockResolvedValueOnce({
        id: SERVICE_ID,
        ownerType: 'photographer',
        photographerId: PHOTOGRAPHER_ID,
        studioId: null,
        name: 'Editorial Portrait',
        price: 1000,
        durationMinutes: 120,
        photoCount: 15,
        retouchedCount: 3,
      })
      .mockResolvedValueOnce({ own: false })
      .mockResolvedValueOnce(SAMPLE_BOOKING);
    tx.rows.mockResolvedValueOnce([{ id: ADDON_ID, name: 'Extra Retouch', price: 200 }]);

    const res = await app.inject({
      method: 'POST',
      url: '/v1/bookings',
      headers: { authorization: 'Bearer client-token' },
      payload: {
        serviceId: SERVICE_ID,
        projectId: PROJECT_ID,
        scheduledStart: '2030-05-10T08:00:00.000Z',
        scheduledEnd: '2030-05-10T10:00:00.000Z',
        addOnIds: [ADDON_ID],
        quantity: 3,
        note: 'Morning light preferred',
      },
    });

    expect(res.statusCode).toBe(201);
    expect(res.json().data).toEqual(SAMPLE_BOOKING);
    expect(tx.one.mock.calls[2]?.[1]?.[8]).toBe(3200);
    expect(JSON.parse(String(tx.one.mock.calls[2]?.[1]?.[10]))).toMatchObject({
      photoCount: 45,
      retouchedCount: 9,
      selectionQuota: 9,
    });
    expect(tx.execute).toHaveBeenCalledWith(
      'update creative_projects set version=version+1 where id=$1',
      [PROJECT_ID],
    );
    expect(tx.execute).toHaveBeenCalledWith(
      expect.stringContaining('insert into conversations(client_id,photographer_id,studio_id)'),
      [BOOKING_ID],
    );
    expect(tx.execute).toHaveBeenCalledWith(
      expect.stringContaining('insert into room_messages(conversation_id,sender_id,submission_id'),
      [BOOKING_ID],
    );
    await app.close();
  });

  it('returns 403 when caller does not own the project and 404 when project is inaccessible', async () => {
    const { app } = createTestApp();

    const nonOwner = await app.inject({
      method: 'POST',
      url: '/v1/bookings',
      headers: { authorization: 'Bearer outsider-token' },
      payload: {
        serviceId: SERVICE_ID,
        projectId: PROJECT_ID,
        scheduledStart: '2030-05-10T08:00:00.000Z',
        scheduledEnd: '2030-05-10T10:00:00.000Z',
      },
    });
    expect(nonOwner.statusCode).toBe(403);

    vi.mocked(access.project).mockRejectedValueOnce(new ApiError(404, 'NOT_FOUND', 'not_found'));
    const missingProject = await app.inject({
      method: 'POST',
      url: '/v1/bookings',
      headers: { authorization: 'Bearer outsider-token' },
      payload: {
        serviceId: SERVICE_ID,
        projectId: PROJECT_ID,
        scheduledStart: '2030-05-10T08:00:00.000Z',
        scheduledEnd: '2030-05-10T10:00:00.000Z',
      },
    });
    expect(missingProject.statusCode).toBe(404);
    await app.close();
  });

  it('takes the price and deadlines from a private quote without consulting the service catalog', async () => {
    const { app, tx } = createTestApp();
    const quoteId = '99999999-9999-4999-8999-999999999999';
    const terms = {
      name: 'Product catalog',
      genre: 'product',
      durationMinutes: 15,
      billingUnit: 'sku',
      price: 100,
      photoCount: 3,
      retouchedCount: 1,
      deliveryDays: 5,
      highlightsDays: 0,
      quantity: 12,
    };
    vi.mocked(access.booking).mockResolvedValueOnce({
      ...SAMPLE_BOOKING,
      quantity: 12,
      scheduledEnd: '2030-05-10T11:00:00.000Z',
      serviceSnapshot: terms,
    });
    tx.one
      .mockResolvedValueOnce({ id: quoteId })
      .mockResolvedValueOnce({ photographerId: PHOTOGRAPHER_ID, studioId: null, terms })
      .mockResolvedValueOnce({ own: false })
      .mockResolvedValueOnce({
        ...SAMPLE_BOOKING,
        serviceId: null,
        quoteId,
        quantity: 12,
        scheduledEnd: '2030-05-10T11:00:00.000Z',
        totalPrice: 1200,
        serviceSnapshot: { ...terms, photoCount: 36, retouchedCount: 12 },
      })
      .mockResolvedValueOnce({ id: 'brief-id', version: 1 });
    const response = await app.inject({
      method: 'POST',
      url: '/v1/booking-requests',
      headers: { authorization: 'Bearer client-token' },
      payload: {
        projectId: PROJECT_ID,
        quoteId,
        quantity: 1,
        scheduledStart: SAMPLE_BOOKING.scheduledStart,
        brief: {
          title: 'Catalog',
          concept: 'Pack shots',
          shotList: [],
          lighting: [],
          checklist: [],
          milestones: [],
          requirements: {
            genre: 'product',
            people: 1,
            photoCount: 36,
            retouchedCount: 12,
            revisionLimit: 2,
            budget: 1200,
            deliveryDueAt: '2030-05-20T10:00:00.000Z',
            highlightsDueAt: '2030-05-19T10:00:00.000Z',
          },
        },
      },
    });
    expect(response.statusCode).toBe(201);
    expect(response.json().data).toMatchObject({
      serviceId: null,
      quoteId,
      quantity: 12,
      totalPrice: 1200,
    });
    expect(tx.one.mock.calls[0]?.[1]).toEqual([quoteId, CLIENT_ID]);
    expect(tx.one.mock.calls.some(([sql]) => sql.includes('from services'))).toBe(false);
    expect(tx.one.mock.calls[3]?.[1]?.[2]).toBeNull();
    expect(tx.one.mock.calls[3]?.[1]?.[7]).toBe('2030-05-10T11:00:00.000Z');
    expect(JSON.parse(tx.one.mock.calls[3]?.[1]?.[10])).toMatchObject({
      deliveryDays: 5,
      highlightsDays: 0,
    });
    expect(JSON.parse(tx.one.mock.calls[4]?.[1]?.[1]).requirements).toMatchObject({
      deliveryDueAt: '2030-05-15T11:00:00.000Z',
      highlightsDueAt: '2030-05-10T11:00:00.000Z',
    });
    await app.close();
  });

  it.each([
    [{ code: '23505', constraint: 'bookings_effective_photographer' }, 'provider_already_booked'],
    [{ code: '23505', constraint: 'bookings_effective_studio' }, 'provider_already_booked'],
    [{ code: '23514', message: 'roster_ineligible' }, 'roster_ineligible'],
    [{ code: '23514', message: 'roster_pending' }, 'roster_pending'],
  ] as const)('maps roster refusal %o to 409', async (error, reason) => {
    vi.mocked(access.project).mockResolvedValueOnce({
      ...SAMPLE_PROJECT,
      bookingId: BOOKING_ID,
    } as unknown as CreativeProject);
    const { app, tx } = createTestApp();
    tx.one
      .mockResolvedValueOnce({
        id: SERVICE_ID,
        photographerId: PHOTOGRAPHER_ID,
        studioId: null,
        price: 1000,
        durationMinutes: 120,
        photoCount: 15,
        retouchedCount: 3,
      })
      .mockResolvedValueOnce({ own: false })
      .mockRejectedValueOnce(error);
    tx.rows.mockResolvedValueOnce([]);
    const res = await app.inject({
      method: 'POST',
      url: '/v1/bookings',
      headers: { authorization: 'Bearer client-token' },
      payload: {
        serviceId: SERVICE_ID,
        projectId: PROJECT_ID,
        scheduledStart: '2030-05-10T08:00:00.000Z',
        scheduledEnd: '2030-05-10T10:00:00.000Z',
      },
    });

    expect(res.statusCode).toBe(409);
    expect(res.json().error.details[0]?.reason).toBe(reason);
    expect(tx.execute).not.toHaveBeenCalled();
    await app.close();
  });

  it('returns 422 on self-booking, invalid add-ons, and intervals over 24 hours', async () => {
    const { app, tx } = createTestApp();

    vi.mocked(access.project).mockResolvedValueOnce({
      ...SAMPLE_PROJECT,
      ownerId: PROVIDER_USER_ID,
    } as unknown as CreativeProject);
    tx.one
      .mockResolvedValueOnce({
        id: SERVICE_ID,
        ownerType: 'photographer',
        photographerId: PHOTOGRAPHER_ID,
        studioId: null,
        name: 'Editorial Portrait',
        price: 1000,
      })
      .mockResolvedValueOnce({ own: true });
    const selfRes = await app.inject({
      method: 'POST',
      url: '/v1/bookings',
      headers: { authorization: 'Bearer provider-token' },
      payload: {
        serviceId: SERVICE_ID,
        projectId: PROJECT_ID,
        scheduledStart: '2030-05-10T08:00:00.000Z',
        scheduledEnd: '2030-05-10T10:00:00.000Z',
      },
    });
    expect(selfRes.statusCode).toBe(422);
    expect(selfRes.json().error.details[0]?.reason).toBe('self_booking');

    tx.one
      .mockResolvedValueOnce({
        id: SERVICE_ID,
        ownerType: 'photographer',
        photographerId: PHOTOGRAPHER_ID,
        studioId: null,
        name: 'Editorial Portrait',
        price: 1000,
      })
      .mockResolvedValueOnce({ own: false });
    tx.rows.mockResolvedValueOnce([]);
    const addOnRes = await app.inject({
      method: 'POST',
      url: '/v1/bookings',
      headers: { authorization: 'Bearer client-token' },
      payload: {
        serviceId: SERVICE_ID,
        projectId: PROJECT_ID,
        scheduledStart: '2030-05-10T08:00:00.000Z',
        scheduledEnd: '2030-05-10T10:00:00.000Z',
        addOnIds: [ADDON_ID],
      },
    });
    expect(addOnRes.statusCode).toBe(422);
    expect(addOnRes.json().error.details[0]?.reason).toBe('invalid_add_on');

    tx.one
      .mockResolvedValueOnce({
        id: SERVICE_ID,
        ownerType: 'photographer',
        photographerId: PHOTOGRAPHER_ID,
        studioId: null,
        name: 'Editorial Portrait',
        price: 1000,
      })
      .mockResolvedValueOnce({ own: false });
    tx.rows.mockResolvedValueOnce([]);
    const longRes = await app.inject({
      method: 'POST',
      url: '/v1/bookings',
      headers: { authorization: 'Bearer client-token' },
      payload: {
        serviceId: SERVICE_ID,
        projectId: PROJECT_ID,
        scheduledStart: '2030-05-10T08:00:00.000Z',
        scheduledEnd: '2030-05-11T09:00:00.000Z',
      },
    });
    expect(longRes.statusCode).toBe(422);
    expect(longRes.json().error.details[0]?.reason).toBe('invalid_interval');
    await app.close();
  });

  it('lists bookings and returns 404 when reading an unauthorized booking', async () => {
    const { app, tx } = createTestApp();
    tx.rows.mockResolvedValueOnce([SAMPLE_BOOKING]);

    const listRes = await app.inject({
      method: 'GET',
      url: '/v1/bookings',
      headers: { authorization: 'Bearer client-token' },
    });
    expect(listRes.statusCode).toBe(200);
    expect(listRes.json().data).toEqual([SAMPLE_BOOKING]);

    vi.mocked(access.booking).mockRejectedValueOnce(new ApiError(404, 'NOT_FOUND', 'not_found'));
    const detailRes = await app.inject({
      method: 'GET',
      url: `/v1/bookings/${BOOKING_ID}`,
      headers: { authorization: 'Bearer outsider-token' },
    });
    expect(detailRes.statusCode).toBe(404);
    await app.close();
  });
});

// --- Slice 105b: Unit tests for transitions, rescheduling, and SQLSTATE error mapping ---
describe('booking transitions and schedule (105b)', () => {
  const RESOURCE_ID = '99999999-9999-4999-8999-999999999999';

  it.each([undefined, [], [ADDON_ID]])(
    'reserves the requested resources on team updates (%j)',
    async (resourceIds) => {
      const { app, tx } = createTestApp();
      const booking = { ...SAMPLE_BOOKING, studioId: PROJECT_ID, status: 'confirmed' as const };
      vi.mocked(access.booking).mockResolvedValue(booking);
      tx.rows
        .mockResolvedValueOnce([{ id: PHOTOGRAPHER_ID, isAssigned: true, isAvailable: true }])
        .mockResolvedValueOnce([{ resourceId: RESOURCE_ID }]);
      tx.one.mockResolvedValueOnce({ id: PROJECT_ID }).mockResolvedValueOnce(booking);
      const response = await app.inject({
        method: 'POST',
        url: `/v1/bookings/${BOOKING_ID}/team`,
        headers: { authorization: 'Bearer provider-token' },
        payload: {
          photographerIds: [PHOTOGRAPHER_ID],
          resourceIds,
          version: 1,
          reason: 'Change room',
        },
      });
      expect(response.statusCode).toBe(201);
      expect(tx.execute).toHaveBeenCalledWith(expect.stringContaining('private.reserve_booking'), [
        BOOKING_ID,
        booking.scheduledStart,
        booking.scheduledEnd,
        PHOTOGRAPHER_ID,
        resourceIds ?? [RESOURCE_ID],
      ]);
      await app.close();
    },
  );

  it('rejects a busy photographer before changing reservations', async () => {
    const { app, tx } = createTestApp();
    vi.mocked(access.booking).mockResolvedValue({
      ...SAMPLE_BOOKING,
      studioId: PROJECT_ID,
      status: 'confirmed',
    });
    tx.rows.mockResolvedValueOnce([{ id: PHOTOGRAPHER_ID, isAvailable: false }]);
    const result = await app.inject({
      method: 'POST',
      url: `/v1/bookings/${BOOKING_ID}/team`,
      headers: { authorization: 'Bearer provider-token' },
      payload: {
        photographerIds: [PHOTOGRAPHER_ID],
        resourceIds: [],
        version: 1,
        reason: 'Change team',
      },
    });
    expect(result.statusCode).toBe(409);
    expect(tx.execute).not.toHaveBeenCalled();
    await app.close();
  });

  it.each([1, 2])('only stages approved edits after the selection round (%i)', async (round) => {
    const { app, tx } = createTestApp();
    vi.mocked(access.booking).mockResolvedValue({
      ...SAMPLE_BOOKING,
      scheduledStart: '2020-05-10T08:00:00Z',
      scheduledEnd: '2020-05-10T10:00:00Z',
      status: 'proofing',
      serviceSnapshot: { proofingMode: 'select', selectionQuota: 3 },
    });
    tx.one.mockResolvedValueOnce({ round });
    const result = await app.inject({
      method: 'POST',
      url: `/v1/bookings/${BOOKING_ID}/selections/approve`,
      headers: { authorization: 'Bearer client-token' },
      payload: {},
    });
    expect(result.statusCode).toBe(201);
    expect(tx.execute.mock.calls.some(([sql]) => sql.includes('private.retouch_originals'))).toBe(
      round > 1,
    );
    await app.close();
  });

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('transitions booking status with 200 and forwards positional RPC parameters', async () => {
    const { app, tx } = createTestApp();
    tx.one.mockResolvedValueOnce({
      ...SAMPLE_BOOKING,
      status: 'confirmed',
      version: 2,
    });

    const res = await app.inject({
      method: 'POST',
      url: `/v1/bookings/${BOOKING_ID}/transitions`,
      headers: { authorization: 'Bearer provider-token' },
      payload: {
        to: 'confirmed',
        version: 1,
        reason: 'Confirmed studio slot',
        assignedPhotographerId: PHOTOGRAPHER_ID,
        resourceIds: [RESOURCE_ID],
      },
    });

    expect(res.statusCode).toBe(200);
    expect(res.json().data.status).toBe('confirmed');
    expect(res.json().data.version).toBe(2);
    expect(tx.one).toHaveBeenCalledWith(
      'select * from public.frameroom_transition($1,$2,$3,$4,$5,$6,$7,$8)',
      [
        BOOKING_ID,
        'confirmed',
        1,
        'Confirmed studio slot',
        null,
        null,
        PHOTOGRAPHER_ID,
        [RESOURCE_ID],
      ],
    );
    await app.close();
  });

  it.each(['photographer', 'studio'] as const)(
    'accepts a client invitation for a %s without a separate brief approval or resource selection',
    async (provider) => {
      const { app, tx } = createTestApp();
      const briefId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
      const studioId = provider === 'studio' ? RESOURCE_ID : null;
      const booking = {
        ...SAMPLE_BOOKING,
        studioId,
        photographerId: studioId ? null : PHOTOGRAPHER_ID,
        assignedPhotographerId: studioId ? null : PHOTOGRAPHER_ID,
      };
      const brief = {
        id: briefId,
        version: 1,
        latestVersion: 1,
        status: 'open',
        clientApproved: true,
        providerApproved: false,
      };
      vi.mocked(access.booking).mockResolvedValue(booking);
      tx.optional.mockResolvedValueOnce(brief);
      tx.one
        .mockResolvedValueOnce(brief)
        .mockResolvedValueOnce({ ...brief, providerApproved: true });
      if (studioId) {
        tx.one.mockResolvedValueOnce({ id: studioId }).mockResolvedValueOnce({
          ...booking,
          assignedPhotographerId: PHOTOGRAPHER_ID,
          version: 2,
        });
        tx.optional.mockResolvedValueOnce({ ready: true });
        tx.rows.mockResolvedValueOnce([
          { id: PHOTOGRAPHER_ID, isAvailable: true, isAssigned: false },
        ]);
      }
      const confirmationVersion = studioId ? 2 : 1;
      tx.one.mockResolvedValueOnce({
        ...booking,
        status: 'confirmed',
        version: confirmationVersion + 1,
      });

      const res = await app.inject({
        method: 'POST',
        url: `/v1/bookings/${BOOKING_ID}/accept`,
        headers: { authorization: 'Bearer provider-token' },
        payload: { version: 1, briefId, ...(studioId && { photographerIds: [PHOTOGRAPHER_ID] }) },
      });

      expect(res.statusCode).toBe(200);
      expect(res.json().data.status).toBe('confirmed');
      expect(tx.one).toHaveBeenCalledWith(expect.stringContaining('update brief_versions set'), [
        briefId,
        false,
      ]);
      expect(tx.one).toHaveBeenCalledWith(
        'select * from public.frameroom_transition($1,$2,$3,$4,$5,$6,$7,$8)',
        [BOOKING_ID, 'confirmed', confirmationVersion, '', null, null, null, []],
      );
      await app.close();
    },
  );

  it('requires the provider to accept the same brief that was reviewed', async () => {
    const { app, tx } = createTestApp();
    vi.mocked(access.booking).mockResolvedValue(SAMPLE_BOOKING);
    tx.optional.mockResolvedValueOnce({ id: 'old-brief', clientApproved: true, status: 'open' });
    const res = await app.inject({
      method: 'POST',
      url: `/v1/bookings/${BOOKING_ID}/accept`,
      headers: { authorization: 'Bearer provider-token' },
      payload: { version: 1, briefId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' },
    });
    expect(res.statusCode).toBe(409);
    expect(res.json().error.details[0]?.reason).toBe('stale_brief');
    expect(tx.one).not.toHaveBeenCalled();
    await app.close();
  });

  it('reschedules booking with 200 and rejects invalid time intervals with 400', async () => {
    const { app, tx } = createTestApp();

    const invalid = await app.inject({
      method: 'PATCH',
      url: `/v1/bookings/${BOOKING_ID}/schedule`,
      headers: { authorization: 'Bearer provider-token' },
      payload: {
        scheduledStart: '2030-05-11T10:00:00.000Z',
        scheduledEnd: '2030-05-11T08:00:00.000Z',
        version: 2,
      },
    });
    expect(invalid.statusCode).toBe(400);

    tx.one.mockResolvedValueOnce({
      ...SAMPLE_BOOKING,
      status: 'confirmed',
      scheduledStart: '2030-05-11T08:00:00.000Z',
      scheduledEnd: '2030-05-11T10:00:00.000Z',
      version: 3,
    });
    const valid = await app.inject({
      method: 'PATCH',
      url: `/v1/bookings/${BOOKING_ID}/schedule`,
      headers: { authorization: 'Bearer provider-token' },
      payload: {
        scheduledStart: '2030-05-11T08:00:00.000Z',
        scheduledEnd: '2030-05-11T10:00:00.000Z',
        assignedPhotographerId: PHOTOGRAPHER_ID,
        resourceIds: [RESOURCE_ID],
        version: 2,
      },
    });
    expect(valid.statusCode).toBe(200);
    expect(valid.json().data.version).toBe(3);
    expect(tx.one).toHaveBeenCalledWith(
      'select * from public.frameroom_reschedule($1,$2,$3,$4,$5,$6)',
      [
        BOOKING_ID,
        2,
        '2030-05-11T08:00:00.000Z',
        '2030-05-11T10:00:00.000Z',
        PHOTOGRAPHER_ID,
        [RESOURCE_ID],
      ],
    );
    await app.close();
  });

  it('maps Postgres RPC SQLSTATE errors to stable HTTP statuses and reasons', async () => {
    const { app, tx } = createTestApp();

    tx.one.mockRejectedValueOnce({ code: '40001' });
    const stale = await app.inject({
      method: 'POST',
      url: `/v1/bookings/${BOOKING_ID}/transitions`,
      headers: { authorization: 'Bearer provider-token' },
      payload: { to: 'confirmed', version: 1 },
    });
    expect(stale.statusCode).toBe(409);
    expect(stale.json().error.details[0]?.reason).toBe('stale_version');

    tx.one.mockRejectedValueOnce({ code: '23P01' });
    const overlap = await app.inject({
      method: 'POST',
      url: `/v1/bookings/${BOOKING_ID}/transitions`,
      headers: { authorization: 'Bearer provider-token' },
      payload: { to: 'confirmed', version: 1 },
    });
    expect(overlap.statusCode).toBe(409);
    expect(overlap.json().error.details[0]?.reason).toBe('slot_overlap');

    vi.mocked(access.booking).mockResolvedValueOnce({
      ...SAMPLE_BOOKING,
      scheduledStart: '2020-01-01T00:00:00Z',
    });
    tx.one.mockRejectedValueOnce({ code: '23514', message: 'brief_required' });
    const briefReq = await app.inject({
      method: 'POST',
      url: `/v1/bookings/${BOOKING_ID}/transitions`,
      headers: { authorization: 'Bearer provider-token' },
      payload: { to: 'in_progress', version: 2 },
    });
    expect(briefReq.statusCode).toBe(422);
    expect(briefReq.json().error.details[0]?.reason).toBe('brief_required');

    tx.rows.mockResolvedValueOnce([]);
    tx.one.mockRejectedValueOnce({ code: '42501' });
    const forbidden = await app.inject({
      method: 'PATCH',
      url: `/v1/bookings/${BOOKING_ID}/schedule`,
      headers: { authorization: 'Bearer outsider-token' },
      payload: {
        scheduledStart: '2030-05-11T08:00:00.000Z',
        scheduledEnd: '2030-05-11T10:00:00.000Z',
        version: 2,
      },
    });
    expect(forbidden.statusCode).toBe(403);
    await app.close();
  });
});

// --- Slice 105c: Unit tests for brief versioning, approval, and locking rules ---
describe('brief versions and approval (105c)', () => {
  const BRIEF_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';

  const SAMPLE_BRIEF = {
    id: BRIEF_ID,
    bookingId: BOOKING_ID,
    version: 1,
    content: {
      title: 'Spring Editorial Brief',
      concept: 'Natural light portrait',
      shotList: ['Half body'],
      lighting: ['Window light'],
      checklist: ['50mm lens'],
      milestones: ['Moodboard'],
    },
    createdBy: CLIENT_ID,
    clientApproved: true,
    providerApproved: false,
    createdAt: '2030-05-02T00:00:00.000Z',
  };

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(access.booking).mockResolvedValue({
      ...SAMPLE_BOOKING,
      status: 'confirmed',
    } as unknown as Booking);
  });

  it.each(['pending', 'confirmed'] as const)(
    'forbids direct provider edits for %s',
    async (status) => {
      const { app, tx } = createTestApp();
      vi.mocked(access.booking).mockResolvedValue({ ...SAMPLE_BOOKING, status } as Booking);
      const res = await app.inject({
        method: 'POST',
        url: `/v1/bookings/${BOOKING_ID}/brief-versions`,
        headers: { authorization: 'Bearer provider-token' },
        payload: SAMPLE_BRIEF.content,
      });
      expect(res.statusCode).toBe(403);
      expect(tx.execute).not.toHaveBeenCalled();
      await app.close();
    },
  );
  it('recalculates deadlines from the booked package when the proposed schedule changes', async () => {
    const { app, tx } = createTestApp();
    vi.mocked(access.booking).mockResolvedValue({
      ...SAMPLE_BOOKING,
      status: 'confirmed',
      serviceSnapshot: { durationMinutes: 120, deliveryDays: 7, highlightsDays: null },
    });
    tx.one.mockResolvedValueOnce(SAMPLE_BRIEF);

    const submit = (scheduledStart: string, scheduledEnd?: string) =>
      app.inject({
        method: 'POST' as const,
        url: `/v1/bookings/${BOOKING_ID}/brief-versions`,
        headers: { authorization: 'Bearer client-token' },
        payload: {
          ...SAMPLE_BRIEF.content,
          requirements: {
            genre: 'portrait',
            people: 1,
            photoCount: 10,
            retouchedCount: 5,
            revisionLimit: 2,
            budget: 1200,
            scheduledStart,
            scheduledEnd,
            deliveryDueAt: '2030-05-10T10:00:00.000Z',
            highlightsDueAt: '2030-05-11T11:00:00.000Z',
          },
        },
      });
    const rejected = await submit(SAMPLE_BOOKING.scheduledStart, '2030-05-10T12:00:00.000Z');
    expect(rejected.statusCode).toBe(422);
    expect(rejected.json().error.details[0]?.reason).toBe('service_duration_mismatch');

    const response = await submit('2030-05-11T08:00:00.000Z');
    expect(response.statusCode).toBe(201);
    const { requirements } = JSON.parse(tx.one.mock.calls[0]?.[1]?.[1]);
    expect(tx.execute).toHaveBeenCalledWith(expect.stringContaining('notify_booking_parties'), [
      BOOKING_ID,
      'briefReviewRequired',
      CLIENT_ID,
    ]);
    expect(tx.execute).not.toHaveBeenCalledWith(
      expect.stringContaining('update bookings'),
      expect.anything(),
    );
    expect(requirements.scheduledEnd).toBe('2030-05-11T10:00:00.000Z');
    expect(requirements.deliveryDueAt).toBe('2030-05-18T10:00:00.000Z');
    expect(requirements).not.toHaveProperty('highlightsDueAt');
    await app.close();
  });

  it('creates a brief version with 201 and bumps agreed_brief_version once both sides approve', async () => {
    const { app, tx } = createTestApp();
    tx.one.mockResolvedValueOnce(SAMPLE_BRIEF);

    const createRes = await app.inject({
      method: 'POST',
      url: `/v1/bookings/${BOOKING_ID}/brief-versions`,
      headers: { authorization: 'Bearer client-token' },
      payload: SAMPLE_BRIEF.content,
    });
    expect(createRes.statusCode).toBe(201);
    expect(createRes.json().data).toEqual(SAMPLE_BRIEF);

    tx.one
      .mockResolvedValueOnce({ ...SAMPLE_BRIEF, latestVersion: 1, status: 'open' })
      .mockResolvedValueOnce({
        ...SAMPLE_BRIEF,
        providerApproved: true,
      });
    const approveRes = await app.inject({
      method: 'POST',
      url: `/v1/bookings/${BOOKING_ID}/brief-versions/${BRIEF_ID}/approve`,
      headers: { authorization: 'Bearer provider-token' },
    });
    expect(approveRes.statusCode).toBe(200);
    expect(approveRes.json().data.providerApproved).toBe(true);
    expect(tx.execute).toHaveBeenCalledWith(
      'update bookings set agreed_brief_version=$2,version=version+1 where id=$1',
      [BOOKING_ID, 1],
    );
    await app.close();
  });

  it('rejects brief mutation when booking is locked (422) or brief version is stale (409)', async () => {
    const { app, tx } = createTestApp();

    vi.mocked(access.booking).mockResolvedValueOnce({
      ...SAMPLE_BOOKING,
      status: 'proofing',
    } as unknown as Booking);
    const lockedRes = await app.inject({
      method: 'POST',
      url: `/v1/bookings/${BOOKING_ID}/brief-versions`,
      headers: { authorization: 'Bearer client-token' },
      payload: SAMPLE_BRIEF.content,
    });
    expect(lockedRes.statusCode).toBe(422);
    expect(lockedRes.json().error.details[0]?.reason).toBe('brief_locked');

    vi.mocked(access.booking).mockResolvedValueOnce({
      ...SAMPLE_BOOKING,
      status: 'confirmed',
      agreedBriefVersion: 2,
    } as unknown as Booking);
    tx.one.mockResolvedValueOnce(SAMPLE_BRIEF);
    const staleRes = await app.inject({
      method: 'POST',
      url: `/v1/bookings/${BOOKING_ID}/brief-versions/${BRIEF_ID}/approve`,
      headers: { authorization: 'Bearer provider-token' },
    });
    expect(staleRes.statusCode).toBe(409);
    expect(staleRes.json().error.details[0]?.reason).toBe('stale_brief');
    await app.close();
  });

  it('closes brief changes and cancellation requests at the scheduled start', async () => {
    const { app, tx } = createTestApp();
    vi.mocked(access.booking).mockResolvedValue({
      ...SAMPLE_BOOKING,
      status: 'confirmed',
      scheduledStart: new Date(Date.now() - 1).toISOString(),
    });
    for (const [suffix, method, payload] of [
      ['brief-versions', 'POST', SAMPLE_BRIEF.content],
      [`brief-versions/${BRIEF_ID}/approve`, 'POST', undefined],
      ['cancellation', 'POST', { reason: 'Change of plans' }],
      ['cancellation', 'PATCH', { accept: true }],
    ] as const) {
      const result = await app.inject({
        method,
        url: `/v1/bookings/${BOOKING_ID}/${suffix}`,
        headers: { authorization: 'Bearer client-token' },
        payload,
      });
      expect(result.statusCode).toBe(422);
      expect(result.json().error.details[0]?.reason).toBe('booking_started');
    }
    expect(tx.execute).not.toHaveBeenCalled();
    await app.close();
  });
});

// --- Slice 105d: Unit tests for workspace projection and role-based visibility ---
describe('booking workspace (105d)', () => {
  const SAMPLE_DELIVERY = {
    id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
    bookingId: BOOKING_ID,
    storagePath: 'deliveries/final.zip',
    fileName: 'final.zip',
  };

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(access.booking).mockResolvedValue({
      ...SAMPLE_BOOKING,
      status: 'proofing',
      agreedBriefVersion: 1,
    } as unknown as Booking);
  });

  it.each([
    ['client-token', PROJECT_ID, 404],
    ['provider-token', SERVICE_ID, 404],
    ['provider-token', PROJECT_ID, 200],
  ] as const)(
    'checks scoped studio access for %s requesting %s',
    async (token, requested, expected) => {
      const { app, tx } = createTestApp();
      vi.mocked(access.booking).mockResolvedValue({
        ...SAMPLE_BOOKING,
        status: 'proofing',
        studioId: PROJECT_ID,
        photographerId: null,
      });
      tx.one
        .mockResolvedValueOnce(SAMPLE_PROJECT)
        .mockResolvedValueOnce({ value: token === 'provider-token' })
        .mockResolvedValueOnce({ value: false })
        .mockResolvedValueOnce({ name: 'Studio' });
      tx.optional.mockResolvedValue(null);
      tx.rows.mockResolvedValue([]);
      const response = await app.inject({
        url: `/v1/bookings/${BOOKING_ID}/workspace?studioId=${requested}`,
        headers: { authorization: 'Bearer ' + token },
      });
      expect(response.statusCode).toBe(expected);
      if (expected !== 200) expect(response.json().data).toBeUndefined();
      else
        expect(tx.rows).toHaveBeenCalledWith(expect.stringContaining('as revision_reason'), [
          BOOKING_ID,
          false,
        ]);
      await app.close();
    },
  );

  it('returns the full workspace with signed delivery URLs for providers', async () => {
    const { app, tx } = createTestApp();
    tx.one
      .mockResolvedValueOnce(SAMPLE_PROJECT)
      .mockResolvedValueOnce({ value: true })
      .mockResolvedValueOnce({ value: true });
    tx.optional.mockResolvedValueOnce(null).mockResolvedValueOnce(null).mockResolvedValueOnce(null);
    tx.rows
      .mockResolvedValueOnce([]) // assigned photographers
      .mockResolvedValueOnce([{ version: 2, revisionReason: 'Change the location' }])
      .mockResolvedValueOnce([
        SAMPLE_DELIVERY,
        { driveUrl: 'https://drive.google.com/file/d/clip/view', fileName: 'Video' },
      ])
      .mockResolvedValueOnce([]);

    const res = await app.inject({
      method: 'GET',
      url: `/v1/bookings/${BOOKING_ID}/workspace`,
      headers: { authorization: 'Bearer provider-token' },
    });

    expect(res.statusCode).toBe(200);
    const data = res.json().data;
    expect(data.isProvider).toBe(true);
    expect(data.briefs[0].revisionReason).toBe('Change the location');
    expect(tx.rows).toHaveBeenCalledWith(
      expect.stringContaining("e.details->>'briefId'=v.id::text"),
      [BOOKING_ID, true],
    );
    expect(data.deliveries).toEqual([
      { ...SAMPLE_DELIVERY, url: 'https://signed.example.com/file' },
      {
        driveUrl: 'https://drive.google.com/file/d/clip/view',
        url: 'https://drive.google.com/file/d/clip/view',
        fileName: 'Video',
      },
    ]);
    await app.close();
  });

  it('hides pre-delivery files from clients until delivered', async () => {
    const { app, tx } = createTestApp();
    tx.one
      .mockResolvedValueOnce(SAMPLE_PROJECT)
      .mockResolvedValueOnce({ value: false })
      .mockResolvedValueOnce({ value: false });
    tx.optional.mockResolvedValueOnce(null).mockResolvedValueOnce(null).mockResolvedValueOnce(null);
    tx.rows.mockResolvedValueOnce([]).mockResolvedValueOnce([]);

    const proofingRes = await app.inject({
      method: 'GET',
      url: `/v1/bookings/${BOOKING_ID}/workspace`,
      headers: { authorization: 'Bearer client-token' },
    });
    expect(proofingRes.statusCode).toBe(200);
    expect(proofingRes.json().data.isClient).toBe(true);
    expect(tx.rows).toHaveBeenCalledWith(expect.stringContaining('as revision_reason'), [
      BOOKING_ID,
      true,
    ]);
    expect(proofingRes.json().data.deliveries).toEqual([]);
    await app.close();
  });

  it.each([true, false])(
    'filters draft images and Drive links before signing for provider=%s',
    async (provider) => {
      const { app, tx } = createTestApp();
      tx.one
        .mockResolvedValueOnce(SAMPLE_PROJECT)
        .mockResolvedValueOnce({ value: provider })
        .mockResolvedValueOnce({ value: provider });
      tx.optional
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce({ id: 'gallery', status: 'draft', round: 2 })
        .mockResolvedValue(null);
      tx.rows.mockResolvedValue([]);
      const res = await app.inject({
        method: 'GET',
        url: `/v1/bookings/${BOOKING_ID}/workspace`,
        headers: { authorization: provider ? 'Bearer provider-token' : 'Bearer client-token' },
      });
      expect(res.statusCode).toBe(200);
      const hiddenRound = provider ? null : 2;
      expect(tx.rows).toHaveBeenCalledWith(
        expect.stringContaining('i.proof_round is distinct from $2'),
        ['gallery', hiddenRound],
      );
      expect(tx.rows).toHaveBeenCalledWith(
        expect.stringContaining(
          'gallery_drive_sources where gallery_id=$1 and round is distinct from $2',
        ),
        ['gallery', hiddenRound],
      );
      await app.close();
    },
  );

  it('returns 404 when caller is not a booking participant', async () => {
    vi.mocked(access.booking).mockRejectedValueOnce(new ApiError(404, 'NOT_FOUND', 'not_found'));
    const { app } = createTestApp();

    const res = await app.inject({
      method: 'GET',
      url: `/v1/bookings/${BOOKING_ID}/workspace`,
      headers: { authorization: 'Bearer outsider-token' },
    });

    expect(res.statusCode).toBe(404);
    await app.close();
  });
});

// --- Slice 105e: Unit tests for personal and resource schedule management ---
describe('personal and resource schedule (105e)', () => {
  const STUDIO_ID = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
  const RESOURCE_ID = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
  const ENTRY_ID = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';

  const SAMPLE_BLOCK = {
    id: ENTRY_ID,
    bookingId: null,
    photographerId: PHOTOGRAPHER_ID,
    resourceId: null,
    label: 'Personal time off',
    startsAt: '2030-05-15T08:00:00.000Z',
    endsAt: '2030-05-15T12:00:00.000Z',
  };

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(access.manager).mockResolvedValue(undefined);
  });

  it('lists personal and resource schedule entries with 200', async () => {
    const { app, tx } = createTestApp();
    tx.rows.mockResolvedValueOnce([SAMPLE_BLOCK]);

    const res = await app.inject({
      method: 'GET',
      url: '/v1/me/schedule',
      headers: { authorization: 'Bearer provider-token' },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().data).toEqual([SAMPLE_BLOCK]);
    await app.close();
  });

  it('creates schedule blocks for owned photographers and managed studio resources (201) and maps overlap (409)', async () => {
    const { app, tx } = createTestApp();

    tx.one.mockResolvedValueOnce({ id: PHOTOGRAPHER_ID }).mockResolvedValueOnce(SAMPLE_BLOCK);
    const photoBlock = await app.inject({
      method: 'POST',
      url: '/v1/me/schedule/blocks',
      headers: { authorization: 'Bearer provider-token' },
      payload: {
        label: 'Personal time off',
        startsAt: '2030-05-15T08:00:00.000Z',
        endsAt: '2030-05-15T12:00:00.000Z',
      },
    });
    expect(photoBlock.statusCode).toBe(201);

    tx.one
      .mockResolvedValueOnce({ studioId: STUDIO_ID })
      .mockResolvedValueOnce({ ...SAMPLE_BLOCK, photographerId: null, resourceId: RESOURCE_ID });
    const resourceBlock = await app.inject({
      method: 'POST',
      url: '/v1/me/schedule/blocks',
      headers: { authorization: 'Bearer provider-token' },
      payload: {
        resourceId: RESOURCE_ID,
        label: 'Cyclorama repaint',
        startsAt: '2030-05-15T08:00:00.000Z',
        endsAt: '2030-05-15T12:00:00.000Z',
      },
    });
    expect(resourceBlock.statusCode).toBe(201);
    expect(access.manager).toHaveBeenCalledWith(expect.anything(), STUDIO_ID);

    tx.one.mockResolvedValueOnce({ id: PHOTOGRAPHER_ID }).mockRejectedValueOnce({ code: '23P01' });
    const overlap = await app.inject({
      method: 'POST',
      url: '/v1/me/schedule/blocks',
      headers: { authorization: 'Bearer provider-token' },
      payload: {
        label: 'Overlapping block',
        startsAt: '2030-05-15T09:00:00.000Z',
        endsAt: '2030-05-15T11:00:00.000Z',
      },
    });
    expect(overlap.statusCode).toBe(409);
    expect(overlap.json().error.details[0]?.reason).toBe('slot_overlap');
    await app.close();
  });

  it('deletes manual schedule blocks with 204 empty body and rejects booking reservations with 422', async () => {
    const { app, tx } = createTestApp();
    tx.one.mockResolvedValueOnce({
      photographerId: PHOTOGRAPHER_ID,
      resourceId: null,
      bookingId: null,
    });

    const delOk = await app.inject({
      method: 'DELETE',
      url: `/v1/me/schedule/blocks/${ENTRY_ID}`,
      headers: { authorization: 'Bearer provider-token' },
    });
    expect(delOk.statusCode).toBe(204);
    expect(delOk.body).toBe('');
    expect(catalog.assertProviderOwnership).toHaveBeenCalledWith(
      expect.anything(),
      PROVIDER_USER_ID,
      { photographerId: PHOTOGRAPHER_ID, studioId: null },
    );
    expect(tx.execute).toHaveBeenCalledWith('delete from schedule_entries where id=$1', [ENTRY_ID]);

    tx.one.mockResolvedValueOnce({
      photographerId: PHOTOGRAPHER_ID,
      resourceId: null,
      bookingId: BOOKING_ID,
    });
    const delBooking = await app.inject({
      method: 'DELETE',
      url: `/v1/me/schedule/blocks/${ENTRY_ID}`,
      headers: { authorization: 'Bearer provider-token' },
    });
    expect(delBooking.statusCode).toBe(422);
    expect(delBooking.json().error.details[0]?.reason).toBe('booking_reservation');
    await app.close();
  });
});
