import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CreativeProject } from '@frameroom/shared';
import { buildApp } from '../app.js';
import { envSchema } from '../config/env.js';
import type { Database, Transaction } from '../repositories/database.js';
import { AUTH } from '../../test/helpers/build-test-app.js';
import { makeFakeAuth } from '../../test/helpers/fake-auth.js';

const ownerId = '11111111-1111-4111-8111-111111111111';
const projectId = '22222222-2222-4222-8222-222222222222';
const memberId = '33333333-3333-4333-8333-333333333333';
const project = { id: projectId, ownerId, bookingId: null } as CreativeProject;
const member = { userId: memberId, displayName: 'Linh', userName: 'linh' };
const path = `/v1/creative-projects/${projectId}`;
const tx = { optional: vi.fn(), rows: vi.fn(), one: vi.fn(), execute: vi.fn() };
const apps: ReturnType<typeof buildApp>[] = [];

async function createApp(actorId = ownerId) {
  const db: Database = {
    isConfigured: true,
    run: async (_id, action) => action(tx as unknown as Transaction),
    close: async () => {},
  };
  const app = buildApp(envSchema.parse({ LOG_LEVEL: 'silent' }), {
    db,
    authenticate: makeFakeAuth({ id: actorId, isVerified: true }),
  });
  apps.push(app);
  await app.ready();
  return app;
}

beforeEach(() => {
  vi.resetAllMocks();
  tx.optional.mockImplementation(async (sql: string) =>
    sql.includes('from profiles where') ? member : project,
  );
  tx.rows.mockResolvedValue([{ ...member, role: 'member' }]);
  tx.one.mockResolvedValue({ allowed: false });
  tx.execute.mockResolvedValue(undefined);
});
afterEach(async () => {
  await Promise.all(apps.splice(0).map((app) => app.close()));
});

describe('project member HTTP boundary', () => {
  it('returns the membership response contract for an accessible project', async () => {
    const app = await createApp(memberId);
    const result = await app.inject({ method: 'GET', url: `${path}/members`, headers: AUTH });
    expect(result.statusCode).toBe(200);
    expect(result.json()).toEqual({ data: [{ ...member, role: 'member' }] });
  });

  it('does not expose members of an inaccessible project', async () => {
    tx.optional.mockResolvedValue(undefined);
    const app = await createApp();
    const result = await app.inject({ method: 'GET', url: `${path}/members`, headers: AUTH });
    expect(result.statusCode).toBe(404);
    expect(tx.rows).not.toHaveBeenCalled();
  });

  it('requires authentication', async () => {
    const app = await createApp();
    const result = await app.inject({ method: 'GET', url: `${path}/members` });
    expect(result.statusCode).toBe(401);
    expect(tx.optional).not.toHaveBeenCalled();
  });

  it('normalizes usernames and returns the persisted member', async () => {
    const app = await createApp();
    const result = await app.inject({
      method: 'POST',
      url: `${path}/members`,
      headers: AUTH,
      payload: { userName: ' Linh ' },
    });
    expect(result.statusCode).toBe(201);
    expect(result.json()).toEqual({ data: { ...member, role: 'member' } });
    expect(tx.optional).toHaveBeenLastCalledWith(expect.stringContaining('from profiles'), [
      'linh',
    ]);
  });

  it('rejects forged owner identity and role fields from a member', async () => {
    const app = await createApp(memberId);
    const result = await app.inject({
      method: 'POST',
      url: `${path}/members`,
      headers: AUTH,
      payload: { userName: 'linh', ownerId, userId: ownerId, role: 'owner' },
    });
    expect(result.statusCode).toBe(403);
    expect(tx.execute).not.toHaveBeenCalled();
  });

  it('protects the project owner from removal', async () => {
    const app = await createApp();
    const result = await app.inject({
      method: 'DELETE',
      url: `${path}/members/${ownerId}`,
      headers: AUTH,
    });
    expect(result.statusCode).toBe(409);
    expect(tx.execute).not.toHaveBeenCalled();
  });

  it('removes only the selected membership', async () => {
    const app = await createApp();
    const result = await app.inject({
      method: 'DELETE',
      url: `${path}/members/${memberId}`,
      headers: AUTH,
    });
    expect(result.statusCode).toBe(200);
    expect(result.json()).toEqual({ data: { deleted: true } });
    expect(tx.execute).toHaveBeenCalledWith(
      expect.stringContaining('delete from project_members'),
      [projectId, memberId],
    );
  });

  it('keeps AI artifacts behind the original project participant boundary', async () => {
    const app = await createApp(memberId);
    const result = await app.inject({ method: 'GET', url: `${path}/artifacts`, headers: AUTH });
    expect(result.statusCode).toBe(404);
    expect(tx.optional).not.toHaveBeenCalled();
    expect(tx.rows).not.toHaveBeenCalled();
  });
});
