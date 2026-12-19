import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildApp } from '../app.js';
import { envSchema } from '../config/env.js';
import { ApiError } from '../lib/errors.js';
import type { Database, Transaction } from '../repositories/database.js';

const USER_ID = '11111111-1111-4111-8111-111111111111';
const MANAGER_ID = '22222222-2222-4222-8222-222222222222';
const ADMIN_ID = '33333333-3333-4333-8333-333333333333';
const STUDIO_ID = '44444444-4444-4444-8444-444444444444';
const REPORT_ID = '55555555-5555-4555-8555-555555555555';
const TARGET_ID = '66666666-6666-4666-8666-666666666666';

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
      if (header === 'Bearer user') return { id: USER_ID, isVerified: true };
      if (header === 'Bearer manager') return { id: MANAGER_ID, isVerified: true };
      if (header === 'Bearer admin') return { id: ADMIN_ID, isVerified: true };
      if (header === 'Bearer viewer') return { id: FOREIGN_VIEWER_ID, isVerified: true };
      throw new ApiError(401, 'UNAUTHORIZED', 'invalid_session');
    },
  });
  apps.push(app);
  return app;
}

beforeEach(() => {
  queue.length = 0;
  executedSql.length = 0;
});

const FOREIGN_VIEWER_ID = '77777777-7777-4777-8777-777777777777';

describe('read-only administration', () => {
  const headers = { authorization: 'Bearer viewer' };

  it('keeps booking complaints and decisions private from viewers', async () => {
    const app = createTestApp();
    queue.push(
      { kind: 'one', value: { allowed: false } },
      { kind: 'one', value: { allowed: false } },
    );
    const read = await app.inject({ url: '/v1/admin/booking-issues', headers });
    const decide = await app.inject({
      method: 'PATCH',
      url: `/v1/admin/bookings/${TARGET_ID}/issue`,
      headers,
      payload: { version: 2, issueId: TARGET_ID, cancel: true, reason: 'No show' },
    });
    expect([read.statusCode, decide.statusCode]).toEqual([403, 403]);
    expect(executedSql.map(({ sql }) => sql)).toEqual(
      Array(2).fill('select private.is_admin() as allowed'),
    );
  });

  it('checks the viewer role for every admin read including report details', async () => {
    const app = createTestApp();
    for (const path of [
      'reports',
      'review-reassessments',
      'booking-completions',
      `reports/${REPORT_ID}`,
    ]) {
      const start = executedSql.length;
      queue.push({ kind: 'one', value: { allowed: true } });
      if (path.includes('/'))
        queue.push(
          { kind: 'one', value: { id: REPORT_ID, targetType: 'review', targetId: TARGET_ID } },
          { kind: 'optional', value: { rating: 4 } },
        );
      queue.push({ kind: 'rows', value: [] });
      const res = await app.inject({ url: '/v1/admin/' + path, headers });
      expect(res.statusCode).toBe(200);
      expect(executedSql[start].sql).toContain(
        "user_id = auth.uid() and role in ('system_admin', 'admin_viewer')",
      );
    }
  });

  it('requires full admin before any mutation, including legacy endpoints', async () => {
    const app = createTestApp();
    for (const [method, path, payload] of [
      ['POST', `reports/${REPORT_ID}/decisions`, { decision: 'dismissed', reason: 'Duplicate' }],
      ['POST', `review-reassessments/${TARGET_ID}/decisions`, { approve: true, reason: 'Updated' }],
      ['PATCH', `reports/${REPORT_ID}`, { status: 'resolved' }],
      ['POST', 'moderation', { targetType: 'review', targetId: TARGET_ID, isHidden: true }],
      ['PATCH', `accounts/${TARGET_ID}`, { expectedRole: null, role: 'system_admin' }],
      ['POST', 'account-candidates', { term: 'minh' }],
      [
        'PATCH',
        `bookings/${TARGET_ID}/completion-hold`,
        { hold: true, reason: 'Dispute', version: 2 },
      ],
    ] as const) {
      const start = executedSql.length;
      queue.push({ kind: 'one', value: { allowed: false } });
      const res = await app.inject({ method, url: '/v1/admin/' + path, headers, payload });
      expect(res.statusCode).toBe(403);
      expect(executedSql.slice(start)).toEqual([{ sql: 'select private.is_admin() as allowed' }]);
    }
  });
});

describe('admin accounts', () => {
  const headers = { authorization: 'Bearer admin' };
  const url = '/v1/admin/accounts/';
  const granted = { kind: 'one', value: { allowed: true } } as const;
  const lock = { kind: 'execute' } as const;
  it('keeps the admin list private and disallows self changes', async () => {
    const app = createTestApp();
    queue.push({ kind: 'one', value: { allowed: false } }, granted);
    expect(
      (await app.inject({ url: '/v1/admin/accounts', headers: { authorization: 'Bearer viewer' } }))
        .statusCode,
    ).toBe(403);
    expect(
      (
        await app.inject({
          method: 'PATCH',
          url: url + ADMIN_ID,
          headers,
          payload: { expectedRole: 'system_admin', role: null },
        })
      ).statusCode,
    ).toBe(403);
    expect(executedSql).toHaveLength(2);
  });
  it('rejects invalid, stale and concurrent changes', async () => {
    const app = createTestApp();
    const update = (role: string) =>
      app.inject({
        method: 'PATCH',
        url: url + TARGET_ID,
        headers,
        payload: { expectedRole: null, role },
      });
    expect((await update('photographer')).statusCode).toBe(400);
    queue.push(granted, lock, granted, { kind: 'optional', value: { role: 'admin_viewer' } });
    expect((await update('system_admin')).statusCode).toBe(409);
    queue.push(granted, lock, { kind: 'one', value: { allowed: false } });
    expect((await update('system_admin')).statusCode).toBe(403);
    expect(executedSql.some(({ sql }) => /^(insert|update|delete)/.test(sql))).toBe(false);
  });
  it('filters out business responsibilities and rechecks before a new grant', async () => {
    const app = createTestApp();
    queue.push(granted, { kind: 'rows', value: [] });
    const candidates = await app.inject({
      method: 'POST',
      url: '/v1/admin/account-candidates',
      headers,
      payload: { term: 'minh' },
    });
    expect(candidates.statusCode).toBe(200);
    const search = executedSql.at(-1)!.sql;
    queue.push(
      granted,
      lock,
      granted,
      { kind: 'optional', value: { id: TARGET_ID, role: null } },
      { kind: 'one', value: { eligible: false } },
    );
    const response = await app.inject({
      method: 'PATCH',
      url: url + TARGET_ID,
      headers,
      payload: { expectedRole: null, role: 'admin_viewer' },
    });
    expect(response.statusCode).toBe(409);
    for (const sql of [search, executedSql.at(-1)!.sql]) {
      expect(sql).toContain('studio_members');
      expect(sql).toContain('ph.user_id=p.id and not ph.is_hidden');
      expect(sql).toContain('b.client_id=p.id');
      expect(sql).toContain('b.assigned_photographer_id');
      expect(sql).toContain('booking_team');
      expect(sql).toContain("not in ('completed','cancelled','rejected')");
    }
    expect(executedSql.some(({ sql }) => sql.startsWith('insert'))).toBe(false);
  });
  it('grants, changes and revokes only the selected account role', async () => {
    const app = createTestApp();
    for (const [expectedRole, role, operation] of [
      [null, 'admin_viewer', 'insert'],
      ['admin_viewer', 'system_admin', 'update'],
      ['system_admin', null, 'delete'],
    ] as const) {
      queue.push(granted, lock, granted, {
        kind: 'optional',
        value: { id: TARGET_ID, role: expectedRole },
      });
      if (expectedRole === null) queue.push({ kind: 'one', value: { eligible: true } });
      queue.push({ kind: 'execute' });
      const result = await app.inject({
        method: 'PATCH',
        url: url + TARGET_ID,
        headers,
        payload: { expectedRole, role },
      });
      expect(result.statusCode).toBe(200);
      expect(result.json().data).toEqual({ id: TARGET_ID, role });
      expect(executedSql.at(-1)?.sql.startsWith(operation)).toBe(true);
      expect(executedSql.at(-1)?.params).toEqual(role ? [TARGET_ID, role] : [TARGET_ID]);
    }
  });
});

describe('booking completion holds', () => {
  const path = `/v1/admin/bookings/${TARGET_ID}/completion-hold`;
  const payload = { hold: true, reason: 'Dispute under review', version: 2 };
  const heldBooking = {
    id: TARGET_ID,
    serviceName: 'Portrait',
    version: 3,
    completionDueAt: null,
    completionHoldAt: '2026-11-20T00:00:00.000Z',
    completionRemainingMs: 518400000,
  };

  it('requires a verified admin before reading or changing completion data', async () => {
    const app = createTestApp();
    expect((await app.inject({ url: '/v1/admin/booking-completions' })).statusCode).toBe(401);
    queue.push({ kind: 'one', value: { allowed: false } });
    const denied = await app.inject({
      method: 'PATCH',
      url: path,
      headers: { authorization: 'Bearer manager' },
      payload,
    });
    expect(denied.statusCode).toBe(403);
    expect(executedSql).toEqual([
      { sql: 'select private.is_admin() as allowed', params: undefined },
    ]);
  });

  it('returns completion summaries and applies a versioned hold with the admin reason', async () => {
    const app = createTestApp();
    queue.push(
      { kind: 'one', value: { allowed: true } },
      { kind: 'rows', value: [heldBooking] },
      { kind: 'one', value: { allowed: true } },
      { kind: 'one', value: heldBooking },
    );
    const headers = { authorization: 'Bearer admin' };
    const list = await app.inject({ url: '/v1/admin/booking-completions?page=2', headers });
    expect(list.statusCode).toBe(200);
    expect(list.json().data).toEqual({ items: [heldBooking], hasNext: false });
    expect(executedSql[1]?.params).toEqual([50]);
    expect(executedSql[1]?.sql).toContain('case when private.is_admin()');
    expect(executedSql[1]?.sql).toContain("e.event in ('held','resumed')");
    const updated = await app.inject({ method: 'PATCH', url: path, headers, payload });
    expect(updated.statusCode).toBe(200);
    expect(updated.json().data).toEqual(heldBooking);
    expect(executedSql[3]).toEqual({
      sql: expect.stringContaining('frameroom_set_completion_hold'),
      params: [TARGET_ID, true, 2, 'Dispute under review'],
    });
  });
});

afterEach(async () => {
  await Promise.all(apps.splice(0).map((app) => app.close()));
});

describe('studio dashboard (108a)', () => {
  it('returns studio stats, upcoming bookings, and active resources for a studio manager', async () => {
    const app = createTestApp();

    queue.push(
      { kind: 'one', value: { allowed: true } },
      { kind: 'one', value: { bookings: 12, completed: 9, completedValue: 18500000 } },
      {
        kind: 'rows',
        value: [
          {
            id: '77777777-7777-4777-8777-777777777777',
            studioId: STUDIO_ID,
            status: 'confirmed',
          },
        ],
      },
      {
        kind: 'rows',
        value: [
          {
            id: '88888888-8888-4888-8888-888888888888',
            studioId: STUDIO_ID,
            name: 'Cyclorama Stage A',
            type: 'room',
          },
        ],
      },
    );

    const res = await app.inject({
      method: 'GET',
      url: `/v1/studios/${STUDIO_ID}/dashboard`,
      headers: { authorization: 'Bearer manager' },
    });

    expect(res.statusCode).toBe(200);
    expect(res.json().data).toEqual({
      stats: { bookings: 12, completed: 9, completedValue: 18500000 },
      upcoming: [
        {
          id: '77777777-7777-4777-8777-777777777777',
          studioId: STUDIO_ID,
          status: 'confirmed',
        },
      ],
      resources: [
        {
          id: '88888888-8888-4888-8888-888888888888',
          studioId: STUDIO_ID,
          name: 'Cyclorama Stage A',
          type: 'room',
        },
      ],
    });
  });

  it('rejects non-managers from accessing studio dashboard (403 forbidden)', async () => {
    const app = createTestApp();

    queue.push({ kind: 'one', value: { allowed: false } });

    const res = await app.inject({
      method: 'GET',
      url: `/v1/studios/${STUDIO_ID}/dashboard`,
      headers: { authorization: 'Bearer user' },
    });

    expect(res.statusCode).toBe(403);
    expect(res.json().error.details).toEqual([{ reason: 'forbidden' }]);
  });
});

describe('studio calendar', () => {
  const from = '2030-11-30T17:00:00.000Z';
  const to = '2030-12-31T17:00:00.000Z';
  const url = `/v1/studios/${STUDIO_ID}/schedule?${new URLSearchParams({ from, to })}`;

  it('reads only the studio’s overlapping bookings and resource blocks for the selected range', async () => {
    const app = createTestApp();
    const bookings = [{ id: REPORT_ID, status: 'confirmed', clientName: 'Client' }];
    const blocks = [{ id: TARGET_ID, label: 'Room maintenance' }];
    queue.push(
      { kind: 'optional', value: { role: 'manager' } },
      { kind: 'rows', value: bookings },
      { kind: 'rows', value: blocks },
    );
    const res = await app.inject({ url, headers: { authorization: 'Bearer manager' } });
    expect(res.statusCode).toBe(200);
    expect(res.json().data).toEqual({ bookings, blocks });
    expect(executedSql[1]).toMatchObject({
      sql: expect.stringContaining(
        'b.studio_id=$1 and b.client_id<>auth.uid() and b.scheduled_end>$2 and b.scheduled_start<$3',
      ),
      params: [STUDIO_ID, from, to, true],
    });
    expect(executedSql[2]).toMatchObject({
      sql: expect.stringContaining("e.during && tstzrange($2,$3,'[)')"),
      params: [STUDIO_ID, from, to],
    });
  });

  it('limits a studio photographer to their own assignments', async () => {
    const app = createTestApp();
    const bookings = [{ id: REPORT_ID, status: 'confirmed' }];
    queue.push(
      { kind: 'optional', value: { role: 'photographer' } },
      { kind: 'rows', value: bookings },
    );
    const res = await app.inject({ url, headers: { authorization: 'Bearer user' } });
    expect(res.statusCode).toBe(200);
    expect(res.json().data).toEqual({ bookings, blocks: [] });
    expect(executedSql[1]).toMatchObject({
      sql: expect.stringContaining('private.provider_side(b.id)'),
      params: [STUDIO_ID, from, to, false],
    });
    expect(executedSql).toHaveLength(2);
  });

  it('rejects non-members before reading schedule details', async () => {
    const app = createTestApp();
    queue.push({ kind: 'optional', value: undefined });
    const res = await app.inject({ url, headers: { authorization: 'Bearer user' } });
    expect(res.statusCode).toBe(403);
    expect(executedSql).toHaveLength(1);
  });
});

describe('content reports and admin moderation (108b)', () => {
  it('allows any verified user to submit a content report and validates target/reason', async () => {
    const app = createTestApp();

    queue.push(
      { kind: 'optional', value: { id: TARGET_ID } },
      {
        kind: 'one',
        value: {
          id: REPORT_ID,
          reporterId: USER_ID,
          targetType: 'portfolio_image',
          targetId: TARGET_ID,
          reason: 'copyright',
          description: 'Uncredited commercial image',
          status: 'open',
        },
      },
    );

    const okRes = await app.inject({
      method: 'POST',
      url: '/v1/reports',
      headers: { authorization: 'Bearer user' },
      payload: {
        targetType: 'portfolio_image',
        targetId: TARGET_ID,
        reason: 'copyright',
        description: 'Uncredited commercial image',
      },
    });
    expect(okRes.statusCode).toBe(201);
    expect(okRes.json().data.id).toBe(REPORT_ID);
    expect(okRes.json().data.status).toBe('open');

    const badRes = await app.inject({
      method: 'POST',
      url: '/v1/reports',
      headers: { authorization: 'Bearer user' },
      payload: {
        targetType: 'unknown_entity',
        targetId: TARGET_ID,
        reason: 'spam',
        description: 'Invalid target',
      },
    });
    expect(badRes.statusCode).toBe(400);
  });

  it('rejects a report on unavailable content without writing a report', async () => {
    const app = createTestApp();
    queue.push({ kind: 'optional', value: undefined });
    const response = await app.inject({
      method: 'POST',
      url: '/v1/reports',
      headers: { authorization: 'Bearer user' },
      payload: { targetType: 'portfolio', targetId: TARGET_ID, reason: 'other' },
    });
    expect(response.statusCode).toBe(404);
    expect(response.json().error.details).toEqual([{ reason: 'report_target_unavailable' }]);
    expect(executedSql.some(({ sql }) => sql.includes('insert into content_reports'))).toBe(false);
  });

  it('records the visibility action, audit event and report outcome for the same target', async () => {
    const app = createTestApp();
    queue.push(
      { kind: 'one', value: { allowed: true } },
      {
        kind: 'one',
        value: { id: REPORT_ID, targetType: 'review', targetId: TARGET_ID, status: 'open' },
      },
      { kind: 'one', value: { id: TARGET_ID } },
      { kind: 'execute' },
      { kind: 'one', value: { id: REPORT_ID, status: 'resolved', outcome: 'actioned' } },
    );
    const response = await app.inject({
      method: 'POST',
      url: `/v1/admin/reports/${REPORT_ID}/decisions`,
      headers: { authorization: 'Bearer admin' },
      payload: { decision: 'actioned', reason: 'Contains personal information' },
    });
    expect(response.statusCode).toBe(201);
    expect(response.json().data.outcome).toBe('actioned');
    expect(executedSql[2].params).toEqual([TARGET_ID, 'Contains personal information']);
    expect(executedSql[3].params).toEqual([
      REPORT_ID,
      'review',
      TARGET_ID,
      ADMIN_ID,
      'actioned',
      'Contains personal information',
      null,
    ]);
  });

  it('blocks non-admin callers from admin report and moderation routes (403 forbidden)', async () => {
    const app = createTestApp();

    queue.push({ kind: 'one', value: { allowed: false } });
    const listRes = await app.inject({
      method: 'GET',
      url: '/v1/admin/reports',
      headers: { authorization: 'Bearer user' },
    });
    expect(listRes.statusCode).toBe(403);

    queue.push({ kind: 'one', value: { allowed: false } });
    const patchRes = await app.inject({
      method: 'PATCH',
      url: `/v1/admin/reports/${REPORT_ID}`,
      headers: { authorization: 'Bearer user' },
      payload: { status: 'resolved' },
    });
    expect(patchRes.statusCode).toBe(403);

    queue.push({ kind: 'one', value: { allowed: false } });
    const modRes = await app.inject({
      method: 'POST',
      url: '/v1/admin/moderation',
      headers: { authorization: 'Bearer user' },
      payload: { targetType: 'review', targetId: TARGET_ID, isHidden: true },
    });
    expect(modRes.statusCode).toBe(403);
  });

  it('lists and resolves reports for admins', async () => {
    const app = createTestApp();

    queue.push(
      { kind: 'one', value: { allowed: true } },
      {
        kind: 'rows',
        value: [
          {
            id: REPORT_ID,
            targetType: 'review',
            targetId: TARGET_ID,
            reason: 'spam',
            status: 'open',
          },
        ],
      },
    );

    const listRes = await app.inject({
      method: 'GET',
      url: '/v1/admin/reports',
      headers: { authorization: 'Bearer admin' },
    });
    expect(listRes.statusCode).toBe(200);
    expect(listRes.json().data).toHaveLength(1);

    queue.push(
      { kind: 'one', value: { allowed: true } },
      {
        kind: 'one',
        value: {
          id: REPORT_ID,
          status: 'resolved',
        },
      },
    );

    const resolveRes = await app.inject({
      method: 'PATCH',
      url: `/v1/admin/reports/${REPORT_ID}`,
      headers: { authorization: 'Bearer admin' },
      payload: { status: 'resolved' },
    });
    expect(resolveRes.statusCode).toBe(200);
    expect(resolveRes.json().data.status).toBe('resolved');
  });

  it('hides and unhides portfolios via status and other target entities via is_hidden', async () => {
    const app = createTestApp();

    // Hiding a portfolio sets status = 'hidden'
    queue.push(
      { kind: 'one', value: { allowed: true } },
      { kind: 'one', value: { id: TARGET_ID, status: 'hidden' } },
    );
    const hidePortfolioRes = await app.inject({
      method: 'POST',
      url: '/v1/admin/moderation',
      headers: { authorization: 'Bearer admin' },
      payload: { targetType: 'portfolio', targetId: TARGET_ID, isHidden: true },
    });
    expect(hidePortfolioRes.statusCode).toBe(201);
    expect(hidePortfolioRes.json().data.status).toBe('hidden');
    expect(executedSql.at(-1)?.params).toEqual([TARGET_ID, 'hidden']);

    // Unhiding a portfolio restores status = 'draft'
    queue.push(
      { kind: 'one', value: { allowed: true } },
      { kind: 'one', value: { id: TARGET_ID, status: 'draft' } },
    );
    const unhidePortfolioRes = await app.inject({
      method: 'POST',
      url: '/v1/admin/moderation',
      headers: { authorization: 'Bearer admin' },
      payload: { targetType: 'portfolio', targetId: TARGET_ID, isHidden: false },
    });
    expect(unhidePortfolioRes.statusCode).toBe(201);
    expect(unhidePortfolioRes.json().data.status).toBe('draft');
    expect(executedSql.at(-1)?.params).toEqual([TARGET_ID, 'draft']);

    // Hiding a review/photographer/message updates is_hidden = true
    queue.push(
      { kind: 'one', value: { allowed: true } },
      { kind: 'one', value: { id: TARGET_ID } },
    );
    const hideReviewRes = await app.inject({
      method: 'POST',
      url: '/v1/admin/moderation',
      headers: { authorization: 'Bearer admin' },
      payload: { targetType: 'review', targetId: TARGET_ID, isHidden: true },
    });
    expect(hideReviewRes.statusCode).toBe(201);
    expect(executedSql.at(-1)?.sql).toContain('update reviews set is_hidden=$2');
    expect(executedSql.at(-1)?.params).toEqual([TARGET_ID, true]);
  });
});

describe('enhanced validation and edge cases (108c)', () => {
  it('rejects report with missing required fields or empty description (400)', async () => {
    const app = createTestApp();
    const res = await app.inject({
      method: 'POST',
      url: '/v1/reports',
      headers: { authorization: 'Bearer user' },
      payload: { targetId: TARGET_ID, reason: 'spam', description: '' },
    });
    expect(res.statusCode).toBe(400);
    expect(res.json().error.code).toBe('VALIDATION_ERROR');
  });

  it('rejects duplicate report with 409 already_exists', async () => {
    const app = createTestApp();
    queue.push({ kind: 'throw', error: { code: '23505', constraint: 'reports_pkey' } });
    const res = await app.inject({
      method: 'POST',
      url: '/v1/reports',
      headers: { authorization: 'Bearer user' },
      payload: {
        targetType: 'portfolio_image',
        targetId: TARGET_ID,
        reason: 'spam',
        description: 'Duplicate spam report',
      },
    });
    expect(res.statusCode).toBe(409);
    expect(res.json().error.details).toEqual([{ reason: 'already_exists' }]);
  });

  it('returns 404 when admin updates a non-existent report id', async () => {
    const app = createTestApp();
    queue.push(
      { kind: 'one', value: { allowed: true } },
      { kind: 'throw', error: new ApiError(404, 'NOT_FOUND', 'not_found') },
    );
    const res = await app.inject({
      method: 'PATCH',
      url: `/v1/admin/reports/${REPORT_ID}`,
      headers: { authorization: 'Bearer admin' },
      payload: { status: 'resolved' },
    });
    expect(res.statusCode).toBe(404);
  });
});
