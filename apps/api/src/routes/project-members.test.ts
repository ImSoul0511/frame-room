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
  it('denies adding or accepting by direct URL once the roster is locked', async () => {
    tx.optional.mockResolvedValue({ ...project, rosterLockedAt: '2030-01-01T00:00:00Z' });
    const app = await createApp();
    for (const request of [
      { method: 'POST', url: path + '/members', payload: { userId: memberId } },
      {
        method: 'PATCH',
        url: '/v1/me/project-invitations/' + projectId,
        payload: { accept: true },
      },
    ] as const) {
      const response = await app.inject({ ...request, headers: AUTH });
      expect(response.statusCode).toBe(409);
      expect(response.json().error.details[0].reason).toBe('roster_locked');
    }
    expect(tx.execute).not.toHaveBeenCalled();
  });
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
    expect(result.json()).toEqual({ data: { ...member, role: 'pending' } });
    expect(tx.optional).toHaveBeenCalledWith(expect.stringContaining('from profiles'), ['linh']);
  });

  it('adds a uniquely matched verified email and returns only the member identity', async () => {
    tx.rows.mockResolvedValueOnce([member]);
    const app = await createApp();
    const result = await app.inject({
      method: 'POST',
      url: `${path}/members`,
      headers: AUTH,
      payload: { email: ' Linh@Example.Test ' },
    });
    expect(result.statusCode).toBe(201);
    expect(result.json()).toEqual({ data: { ...member, role: 'pending' } });
    expect(tx.rows).toHaveBeenCalledWith(
      expect.stringContaining('lower(u.email) = $1 and u.email_confirmed_at is not null'),
      ['linh@example.test'],
    );
  });

  it('rejects ambiguous email matches and checks ownership before lookup', async () => {
    const payload = { email: 'linh@example.test' };
    const outsider = await createApp(memberId);
    const forbidden = await outsider.inject({
      method: 'POST',
      url: `${path}/members`,
      headers: AUTH,
      payload,
    });
    expect(forbidden.statusCode).toBe(403);
    expect(tx.rows).not.toHaveBeenCalled();

    tx.rows.mockResolvedValueOnce([member, { ...member, userId: ownerId }]);
    const app = await createApp();
    const result = await app.inject({
      method: 'POST',
      url: `${path}/members`,
      headers: AUTH,
      payload,
    });
    expect(result.statusCode).toBe(404);
    expect(result.body).toContain('project_member_not_found');
    expect(tx.execute).not.toHaveBeenCalled();
  });

  it('rejects forged owner identity and role fields from a member', async () => {
    const app = await createApp(memberId);
    const result = await app.inject({
      method: 'POST',
      url: `${path}/members`,
      headers: AUTH,
      payload: { ownerId, userId: ownerId, role: 'owner' },
    });
    expect(result.statusCode).toBe(403);
    expect(tx.execute).not.toHaveBeenCalled();
  });

  it('suggests candidates to the owner and adds the selected account by ID', async () => {
    tx.rows.mockResolvedValueOnce([member]).mockResolvedValueOnce([]);
    const app = await createApp();
    const suggestions = await app.inject({
      method: 'POST',
      url: `${path}/member-candidates`,
      headers: AUTH,
      payload: { term: 'Li' },
    });
    expect(suggestions.statusCode).toBe(200);
    expect(suggestions.json()).toEqual({ data: [member] });
    expect(tx.rows).toHaveBeenCalledWith(expect.stringContaining('from project_members'), [
      projectId,
      ownerId,
      'Li',
    ]);
    expect(tx.execute).not.toHaveBeenCalled();

    const result = await app.inject({
      method: 'POST',
      url: `${path}/members`,
      headers: AUTH,
      payload: { userId: memberId },
    });
    expect(result.statusCode).toBe(201);
    expect(tx.optional).toHaveBeenCalledWith(expect.stringContaining('where id = $1'), [memberId]);
  });

  it('matches verified email in suggestions and blocks private lookups by non-owners', async () => {
    const payload = { term: 'Linh@Example.Test' };
    const outsider = await createApp(memberId);
    const denied = await outsider.inject({
      method: 'POST',
      url: `${path}/member-candidates`,
      headers: AUTH,
      payload,
    });
    expect(denied.statusCode).toBe(403);
    expect(tx.rows).not.toHaveBeenCalled();

    tx.rows.mockResolvedValueOnce([member]).mockResolvedValueOnce([member]);
    const app = await createApp();
    const result = await app.inject({
      method: 'POST',
      url: `${path}/member-candidates`,
      headers: AUTH,
      payload,
    });
    expect(result.statusCode).toBe(200);
    expect(result.json()).toEqual({ data: [member] });
    expect(tx.rows).toHaveBeenNthCalledWith(1, expect.stringContaining('from auth.users'), [
      'linh@example.test',
    ]);
    expect(tx.rows).toHaveBeenNthCalledWith(2, expect.stringContaining('p.id = $3'), [
      projectId,
      ownerId,
      memberId,
    ]);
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
it.each([true, false])('limits invitation response to recipient, accept %s', async (accept) => {
  const app = await createApp(memberId);
  const request = {
    method: 'PATCH' as const,
    url: '/v1/me/project-invitations/' + projectId,
    headers: AUTH,
    payload: { accept },
  };
  tx.optional.mockResolvedValueOnce(undefined);
  expect((await app.inject(request)).statusCode).toBe(404);
  expect(tx.optional).toHaveBeenCalledWith(expect.stringContaining('i.user_id=$2'), [
    projectId,
    memberId,
  ]);
  expect(tx.execute).not.toHaveBeenCalled();
  expect((await app.inject(request)).statusCode).toBe(200);
  if (accept)
    expect(tx.execute).toHaveBeenCalledWith(
      expect.stringContaining('insert into project_members'),
      [projectId, memberId],
    );
  else expect(tx.execute).not.toHaveBeenCalled();
});
