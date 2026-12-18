import { afterEach, describe, expect, it, vi } from 'vitest';
import { buildApp } from '../app.js';
import { envSchema } from '../config/env.js';
import { ApiError } from '../lib/errors.js';
import type { Database, Transaction } from '../repositories/database.js';
import { MediaService } from '../services/media.js';
import * as projects from '../repositories/projects.js';

const actor = '11111111-1111-4111-8111-111111111111';
const projectId = '22222222-2222-4222-8222-222222222222';
const db: Database = {
  isConfigured: true,
  run: async (_id, fn) => fn({} as Transaction),
  close: async () => {},
};
const apps: ReturnType<typeof buildApp>[] = [];
function app(config: Record<string, string> = {}, database = db) {
  const instance = buildApp(envSchema.parse({ LOG_LEVEL: 'silent', ...config }), {
    db: database,
    authenticate: async (header) => {
      if (!header) throw new ApiError(401, 'UNAUTHORIZED', 'authentication_required');
      return { id: actor, isVerified: true };
    },
  });
  apps.push(instance);
  return instance;
}
afterEach(async () => {
  await Promise.all(apps.splice(0).map((a) => a.close()));
  vi.restoreAllMocks();
});
const headers = { authorization: 'Bearer test' };
describe('catalog discovery routes', () => {
  it('matches a complete provider contact email in public catalog queries', async () => {
    const rows = vi.fn().mockResolvedValue([]);
    const instance = app(
      {},
      { ...db, run: async (_id, action) => action({ rows } as unknown as Transaction) },
    );
    const email = 'Minh_Lens@Example.Test';
    for (const route of ['explore', 'photographers', 'studios']) {
      const response = await instance.inject({
        url: `/v1/${route}?${new URLSearchParams({ q: email })}`,
      });
      expect(response.statusCode).toBe(200);
      expect(response.json()).toEqual({ data: [] });
    }
    expect(rows).toHaveBeenCalledTimes(3);
    for (const [sql, values] of rows.mock.calls) {
      expect(sql).toContain('lower(ph.contact_email) = lower(');
      expect(sql).toContain('lower(st.contact_email) = lower(');
      expect(sql).not.toContain('auth.users');
      expect(values).toContain(email);
    }
  });

  it('rejects retired AI search operations and keeps catalog and project routes available', async () => {
    const instance = app({ AI_GATEWAY_API_KEY: 'test-key' });
    for (const url of ['/v1/search', '/v1/portfolio-images/' + projectId + '/index']) {
      const response = await instance.inject({ method: 'POST', url, headers });
      expect(response.statusCode).toBe(404);
    }
    const authorize = vi.spyOn(MediaService.prototype, 'authorizeUpload');
    const response = await instance.inject({
      method: 'POST',
      url: '/v1/uploads?bucket=search-uploads',
      headers,
    });
    expect(response.statusCode).toBe(400);
    expect(authorize).not.toHaveBeenCalled();
    expect(instance.hasRoute({ method: 'GET', url: '/v1/explore' })).toBe(true);
    expect(instance.hasRoute({ method: 'POST', url: '/v1/creative-projects/:id/chat' })).toBe(true);
  });
});

describe('media and project route integration', () => {
  it('publishes multipart upload and project operations', async () => {
    const document = (await app().inject({ url: '/v1/openapi.json' })).json();
    expect(
      document.paths['/v1/uploads'].post.requestBody.content['multipart/form-data'].schema
        .properties.file.format,
    ).toBe('binary');
    for (const method of ['get', 'post'])
      expect(document.paths['/v1/creative-projects'][method]).toBeDefined();
    for (const method of ['get', 'patch'])
      expect(document.paths['/v1/creative-projects/{id}'][method]).toBeDefined();
  });
  it('normalizes an authorized multipart upload through the media service', async () => {
    const authorize = vi.spyOn(MediaService.prototype, 'authorizeUpload').mockResolvedValue(actor);
    const upload = vi.spyOn(MediaService.prototype, 'upload').mockResolvedValue({
      storagePath: actor + '/image.webp',
      mimeType: 'image/webp',
      width: 100,
      height: 100,
    });
    const payload = Buffer.from(
      '--test\r\nContent-Disposition: form-data; name="file"; filename="image.png"\r\nContent-Type: image/png\r\n\r\nexample-bytes\r\n--test--\r\n',
    );
    const response = await app().inject({
      method: 'POST',
      url: '/v1/uploads?bucket=avatars',
      headers: { ...headers, 'content-type': 'multipart/form-data; boundary=test' },
      payload,
    });
    expect(response.statusCode).toBe(201);
    expect(authorize).toHaveBeenCalledWith(expect.anything(), actor, 'avatars', undefined);
    expect(upload).toHaveBeenCalledWith(
      'avatars',
      actor,
      Buffer.from('example-bytes'),
      'image/png',
    );
  });
  it.each([
    { bucket: 'gallery-previews', size: 25 * 1024 * 1024, status: 201 },
    { bucket: 'gallery-previews', size: 25 * 1024 * 1024 + 1, status: 413 },
    { bucket: 'portfolio-images', size: 50 * 1024 * 1024, status: 201 },
    { bucket: 'room-files', size: 50 * 1024 * 1024 + 1, status: 413 },
    { bucket: 'deliveries', size: 25 * 1024 * 1024 + 1, status: 413 },
  ])('returns $status for a $size-byte upload to $bucket', async ({ bucket, size, status }) => {
    vi.spyOn(MediaService.prototype, 'authorizeUpload').mockResolvedValue(actor);
    const upload = vi.spyOn(MediaService.prototype, 'upload').mockResolvedValue({
      storagePath: actor + '/image.webp',
      mimeType: 'image/webp',
      width: 100,
      height: 100,
    });
    const start = Buffer.from(
      '--test\r\nContent-Disposition: form-data; name="file"; filename="image.png"\r\nContent-Type: image/png\r\n\r\n',
    );
    const end = Buffer.from('\r\n--test--\r\n');
    const payload = Buffer.alloc(start.length + size + end.length);
    start.copy(payload);
    end.copy(payload, start.length + size);
    const response = await app(
      {},
      {
        ...db,
        run: async (_id, fn) => fn({ optional: async () => undefined } as Transaction),
      },
    ).inject({
      method: 'POST',
      url: '/v1/uploads?bucket=' + bucket + '&scopeId=' + projectId,
      headers: { ...headers, 'content-type': 'multipart/form-data; boundary=test' },
      payload,
    });
    expect(response.statusCode).toBe(status);
    if (status === 201) {
      expect(upload.mock.calls[0]?.[2].length).toBe(size);
    } else {
      expect(upload).not.toHaveBeenCalled();
    }
  });
  it('rejects an invalid upload bucket before receiving bytes', async () => {
    const authorize = vi.spyOn(MediaService.prototype, 'authorizeUpload');
    const response = await app().inject({
      method: 'POST',
      url: '/v1/uploads?bucket=other',
      headers,
    });
    expect(response.statusCode).toBe(400);
    expect(authorize).not.toHaveBeenCalled();
  });
  it('authenticates before opening an upload transaction', async () => {
    const authorize = vi.spyOn(MediaService.prototype, 'authorizeUpload');
    const response = await app().inject({ method: 'POST', url: '/v1/uploads?bucket=avatars' });
    expect(response.statusCode).toBe(401);
    expect(authorize).not.toHaveBeenCalled();
  });
  it('returns the shared project response envelope', async () => {
    const project = {
      id: projectId,
      ownerId: actor,
      title: 'Project',
      idea: 'Portrait',
      bookingId: null,
      brief: null,
      referencePaths: [],
      selectedArtifactIds: [],
      version: 1,
      createdAt: '2026-11-18T00:00:00Z',
      updatedAt: '2026-11-18T00:00:00Z',
    };
    vi.spyOn(projects, 'findProject').mockResolvedValue(project);
    const response = await app().inject({ url: '/v1/creative-projects/' + projectId, headers });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ data: project });
    const invited = {
      ...project,
      bookingId: '33333333-3333-4333-8333-333333333333',
      sentInvitation: {
        serviceName: 'Portraits',
        recipientName: 'Daylight Studio',
        scheduledStart: '2030-12-01T03:00:00Z',
      },
    };
    vi.spyOn(projects, 'listProjects').mockResolvedValue([invited]);
    const list = await app().inject({ url: '/v1/creative-projects', headers });
    expect(list.statusCode).toBe(200);
    expect(list.json()).toEqual({ data: [invited] });
  });
  it('separates the current and archived lists and rejects ambiguous filters', async () => {
    const list = vi.spyOn(projects, 'listProjects').mockResolvedValue([]);
    const instance = app();
    for (const archived of [false, true]) {
      const url = '/v1/creative-projects' + (archived ? '?archived=true' : '');
      expect((await instance.inject({ url, headers })).statusCode).toBe(200);
      expect(list).toHaveBeenLastCalledWith(expect.anything(), archived, undefined);
    }
    const invalid = await instance.inject({ url: '/v1/creative-projects?archived=yes', headers });
    expect(invalid.statusCode).toBe(400);
  });

  it('filters studio projects and conversations before limiting results, preserving access checks', async () => {
    const studioId = '33333333-3333-4333-8333-333333333333';
    const rows = vi.fn().mockResolvedValue([]);
    const optional = vi.fn().mockResolvedValue(undefined);
    const instance = app(
      {},
      {
        ...db,
        run: async (_id, action) => action({ rows, optional } as unknown as Transaction),
      },
    );
    const list = await instance.inject({
      url: `/v1/creative-projects?archived=true&studioId=${studioId}`,
      headers,
    });
    expect(list.statusCode).toBe(200);
    expect(rows).toHaveBeenCalledWith(
      expect.stringMatching(
        /can_read_project_details[\s\S]*studio_members[\s\S]*b\.client_id<>auth.uid\(\)[\s\S]*limit 100/,
      ),
      [true, studioId],
    );
    const missing = await instance.inject({
      url: `/v1/creative-projects/${projectId}?studioId=${studioId}`,
      headers,
    });
    expect(missing.statusCode).toBe(404);
    expect(optional).toHaveBeenCalledWith(expect.stringContaining('private.provider_side(b.id)'), [
      projectId,
      studioId,
    ]);
    for (const path of ['team-conversations', 'project-conversations']) {
      const response = await instance.inject({ url: `/v1/${path}?studioId=${studioId}`, headers });
      expect(response.statusCode).toBe(200);
      expect(rows).toHaveBeenLastCalledWith(
        expect.stringContaining('private.can_read_'),
        expect.arrayContaining([studioId]),
      );
    }
    expect(rows).toHaveBeenLastCalledWith(
      expect.stringMatching(
        /b\.studio_id=\$3[\s\S]*private\.provider_side\(b\.id\)[\s\S]*limit 100/,
      ),
      [null, null, studioId],
    );
    for (const path of ['creative-projects', 'team-conversations', 'project-conversations']) {
      expect(
        (await instance.inject({ url: `/v1/${path}?studioId=invalid`, headers })).statusCode,
      ).toBe(400);
    }
  });

  it('archives any readable project only in the verified participant’s own list', async () => {
    const execute = vi.fn();
    const instance = app(
      {},
      { ...db, run: async (_id, action) => action({ execute } as unknown as Transaction) },
    );
    const project = { ownerId: actor, bookingStatus: 'completed' } as Awaited<
      ReturnType<typeof projects.findProject>
    >;
    const find = vi.spyOn(projects, 'findProject').mockResolvedValue(project);
    const request = {
      method: 'PATCH' as const,
      url: '/v1/creative-projects/' + projectId + '/archive',
    };
    const payload = { archived: true };
    expect((await instance.inject({ ...request, payload })).statusCode).toBe(401);
    expect(
      (await instance.inject({ ...request, headers, payload: { ...payload, userId: actor } }))
        .statusCode,
    ).toBe(400);
    find.mockRejectedValueOnce(new ApiError(404, 'NOT_FOUND', 'project_not_found'));
    expect((await instance.inject({ ...request, headers, payload })).statusCode).toBe(404);
    expect(execute).not.toHaveBeenCalled();
    find.mockResolvedValueOnce({ ...project, ownerId: 'someone-else' });
    expect((await instance.inject({ ...request, headers, payload })).statusCode).toBe(200);
    expect(execute).toHaveBeenLastCalledWith(
      expect.stringContaining('insert into private.project_archives'),
      [actor, projectId],
    );
    for (const bookingStatus of [null, 'cancelled', 'rejected', 'delivered', 'proofing'] as const) {
      find.mockResolvedValueOnce({ ...project, bookingStatus });
      const result = await instance.inject({ ...request, headers, payload });
      expect(result.statusCode).toBe(200);
      expect(result.json()).toEqual({ data: { archived: true } });
    }
    for (const archived of [true, false]) {
      const result = await instance.inject({ ...request, headers, payload: { archived } });
      expect(result.statusCode).toBe(200);
      expect(result.json()).toEqual({ data: { archived } });
      expect(execute).toHaveBeenLastCalledWith(
        expect.stringContaining(
          archived
            ? 'insert into private.project_archives'
            : 'delete from private.project_archives',
        ),
        [actor, projectId],
      );
    }
  });

  it('does not sign private reference URLs after project access is denied', async () => {
    vi.spyOn(projects, 'findProject').mockRejectedValue(
      new ApiError(404, 'NOT_FOUND', 'project_not_found'),
    );
    const url = vi.spyOn(MediaService.prototype, 'url');
    const response = await app().inject({
      url: '/v1/creative-projects/' + projectId + '/references',
      headers,
    });
    expect(response.statusCode).toBe(404);
    expect(url).not.toHaveBeenCalled();
  });
});
it('keeps retouch bytes in private delivery storage and returns only the WebP preview', async () => {
  const prefix = projectId + '/round-2';
  vi.spyOn(MediaService.prototype, 'authorizeUpload').mockResolvedValue(prefix);
  vi.spyOn(MediaService.prototype, 'upload').mockImplementation(
    async (_bucket, _prefix, _bytes, _mime, stage) => {
      await stage?.(prefix + '/hash.webp');
      return {
        storagePath: prefix + '/hash.webp',
        mimeType: 'image/webp',
        width: 320,
        height: 240,
      };
    },
  );
  const put = vi.spyOn(MediaService.prototype, 'put').mockResolvedValue();
  const execute = vi.fn();
  const one = vi
    .fn()
    .mockResolvedValueOnce({ allowed: true })
    .mockResolvedValueOnce({ serviceSnapshot: { proofingMode: 'select', selectionQuota: 1 } });
  const instance = app(
    {},
    {
      ...db,
      run: async (_id, fn) => fn({ one, execute, optional: vi.fn() } as unknown as Transaction),
    },
  );
  const response = await instance.inject({
    method: 'POST',
    url: '/v1/uploads?bucket=gallery-previews&scopeId=' + projectId + '&retouchRound=2',
    headers: { ...headers, 'content-type': 'multipart/form-data; boundary=test' },
    payload:
      '--test\r\nContent-Disposition: form-data; name="file"; filename="final.jpg"\r\nContent-Type: image/jpeg\r\n\r\noriginal-bytes\r\n--test--\r\n',
  });
  expect(response.statusCode).toBe(201);
  expect(put).toHaveBeenCalledWith(
    'deliveries',
    prefix + '/hash.jpg',
    Buffer.from('original-bytes'),
    'image/jpeg',
    true,
  );
  expect(response.json().data.storagePath).toBe(prefix + '/hash.webp');
  expect(response.body).not.toContain('hash.jpg');
  expect(execute).toHaveBeenCalledWith(expect.stringContaining('private.retouch_originals'), [
    prefix + '/hash.webp',
    projectId,
    prefix + '/hash.jpg',
    'final.jpg',
    'image/jpeg',
    14,
    2,
  ]);
  expect(execute.mock.invocationCallOrder[0]).toBeLessThan(put.mock.invocationCallOrder[0]);
});
