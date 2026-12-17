import { beforeEach, describe, expect, it, vi } from 'vitest';

import { buildApp } from '../app.js';
import { envSchema } from '../config/env.js';
import { PgDatabase } from './database.js';

const pool = vi.hoisted(() => ({
  query: vi.fn(),
  release: vi.fn(),
  connect: vi.fn(),
  end: vi.fn(),
}));

vi.mock('pg', () => ({
  default: {
    Pool: class {
      connect = pool.connect;
      end = pool.end;
    },
  },
}));

beforeEach(() => {
  vi.resetAllMocks();
  pool.query.mockResolvedValue({ rows: [] });
  pool.connect.mockResolvedValue({ query: pool.query, release: pool.release });
});

describe('PgDatabase request transactions', () => {
  it.each(['admin_viewer', 'system_admin'])(
    'blocks %s from ordinary handlers even with valid credentials',
    async (role) => {
      const id = '11111111-1111-4111-8111-111111111111';
      const server = buildApp(
        envSchema.parse({ DATABASE_URL: 'postgres://test', LOG_LEVEL: 'silent' }),
        { authenticate: async () => ({ id, isVerified: true }) },
      );
      pool.query.mockImplementation(async (sql: string) => {
        if (sql.startsWith('select role from public.user_roles')) return { rows: [{ role }] };
        if (sql.includes('from profiles p'))
          return {
            rows: [
              {
                id,
                user_name: 'tester',
                display_name: 'Tester',
                created_at: new Date(),
                roles: [role],
              },
            ],
          };
        if (sql.includes('as allowed')) return { rows: [{ allowed: true }] };
        return { rows: [] };
      });
      try {
        const profile = await server.inject({ url: '/v1/me' });
        expect(profile.statusCode).toBe(200);
        expect(profile.json().data.roles).toEqual([role]);
        expect((await server.inject({ url: '/v1/admin/reports' })).statusCode).toBe(200);
        for (const input of [
          { method: 'GET' as const, url: '/v1/bookings' },
          { method: 'GET' as const, url: '/v1/me/studios' },
          { method: 'GET' as const, url: '/v1/creative-projects' },
          { method: 'POST' as const, url: '/v1/uploads?bucket=avatars' },
          {
            method: 'POST' as const,
            url: '/v1/me',
            payload: { userName: 'demo_actor', displayName: 'Demo Actor' },
          },
        ]) {
          expect((await server.inject(input)).statusCode, input.url).toBe(403);
          expect(pool.query).toHaveBeenLastCalledWith('rollback');
        }
      } finally {
        await server.close();
      }
    },
  );
  it('uses transaction-local claims for each actor on a reused connection', async () => {
    const db = new PgDatabase('postgres://test');
    await db.run('user-1', async () => 'first');
    await db.run(null, async () => 'public');
    expect(pool.query.mock.calls).toEqual([
      ['begin'],
      [
        "select set_config('request.jwt.claims', $1, true)",
        ['{"sub":"user-1","role":"authenticated"}'],
      ],
      ['select role from public.user_roles where user_id = auth.uid()', []],
      ['commit'],
      ['begin'],
      ["select set_config('request.jwt.claims', $1, true)", ['{"sub":null,"role":"anon"}']],
      ['commit'],
    ]);
    expect(pool.release).toHaveBeenCalledTimes(2);
    await db.close();
    expect(pool.end).toHaveBeenCalledOnce();
  });

  it('rolls back and releases a failed request without committing partial writes', async () => {
    const db = new PgDatabase('postgres://test');
    const failure = new Error('write failed');
    await expect(
      db.run('user-1', async (tx) => {
        await tx.execute('insert into example values ($1)', ['value']);
        throw failure;
      }),
    ).rejects.toBe(failure);
    expect(pool.query).toHaveBeenLastCalledWith('rollback');
    expect(pool.query.mock.calls.some(([sql]) => sql === 'commit')).toBe(false);
    expect(pool.release).toHaveBeenCalledOnce();
  });

  it('releases the connection and preserves the original error if rollback fails', async () => {
    const failure = new Error('claim setup failed');
    pool.query.mockResolvedValueOnce({ rows: [] }).mockRejectedValueOnce(failure);
    pool.query.mockRejectedValueOnce(new Error('connection lost'));
    const action = vi.fn();
    await expect(new PgDatabase('postgres://test').run('user-1', action)).rejects.toBe(failure);
    expect(action).not.toHaveBeenCalled();
    expect(pool.release).toHaveBeenCalledOnce();
  });

  it('returns a dependency error without executing an action when unconfigured', async () => {
    const action = vi.fn();
    await expect(new PgDatabase().run(null, action)).rejects.toMatchObject({
      status: 503,
      reason: 'database_not_configured',
    });
    expect(action).not.toHaveBeenCalled();
  });
});
