import { afterEach, describe, expect, it, vi } from 'vitest';
const refreshSession = vi.hoisted(() => vi.fn());
const auth = vi.hoisted(() => ({ userId: undefined as string | undefined }));
vi.mock('./env', () => ({
  env: {
    VITE_API_URL: 'http://api.test',
    VITE_SUPABASE_URL: 'http://auth.test',
    VITE_SUPABASE_ANON_KEY: 'fixture',
  },
}));
vi.mock('@supabase/supabase-js', () => ({
  createClient: () => ({
    auth: {
      refreshSession,
      getSession: async () => ({
        data: {
          session: auth.userId ? { user: { id: auth.userId }, access_token: 'fixture' } : null,
        },
      }),
    },
  }),
}));
import { api, patch, RequestError, upload } from './api';
import { optimisticCache, queryClient } from './query-client';
import { languageStore } from './locale-store';
afterEach(() => {
  optimisticCache.clear();
  queryClient.clear();
  auth.userId = undefined;
  vi.unstubAllGlobals();
  languageStore.setLanguage('en');
});

describe('optimistic API boundary', () => {
  const key = ['api', 'alice', '/v1/me/services'];
  function prepare() {
    auth.userId = 'alice';
    queryClient.setQueryData(key, [{ id: 'service', name: 'Original' }]);
    let release!: (response: Response) => void;
    const response = new Promise<Response>((resolve) => {
      release = resolve;
    });
    vi.stubGlobal(
      'fetch',
      vi.fn(() => response),
    );
    return release;
  }

  it('changes cache before fetch finishes and adopts the server result', async () => {
    const release = prepare();
    const pending = patch('/v1/services/service', { name: 'Edited' });
    await vi.waitFor(() =>
      expect(queryClient.getQueryData(key)).toEqual([{ id: 'service', name: 'Edited' }]),
    );
    expect(optimisticCache.getSnapshot().pending).toBe(1);
    release(Response.json({ data: { id: 'service', name: 'Normalized' } }));
    await pending;
    expect(queryClient.getQueryData(key)).toEqual([{ id: 'service', name: 'Normalized' }]);
    expect(optimisticCache.getSnapshot().pending).toBe(0);
  });

  it('rolls back a server rejection and preserves its machine error', async () => {
    const release = prepare();
    const pending = patch('/v1/services/service', { name: 'Edited' });
    const rejected = expect(pending).rejects.toMatchObject({ reason: 'stale_version' });
    await vi.waitFor(() => expect(optimisticCache.getSnapshot().pending).toBe(1));
    release(
      Response.json(
        {
          error: { code: 'CONFLICT', message: 'Rejected', details: [{ reason: 'stale_version' }] },
        },
        { status: 409 },
      ),
    );
    await rejected;
    expect(queryClient.getQueryData(key)).toEqual([{ id: 'service', name: 'Original' }]);
    expect(optimisticCache.getSnapshot().error).toMatchObject({ reason: 'stale_version' });
  });

  it('rolls back malformed success responses instead of accepting unsaved state', async () => {
    const release = prepare();
    const pending = patch('/v1/services/service', { name: 'Edited' });
    const rejected = expect(pending).rejects.toMatchObject({ reason: 'invalid_response' });
    await vi.waitFor(() => expect(optimisticCache.getSnapshot().pending).toBe(1));
    release(Response.json({ unexpected: true }));
    await rejected;
    expect(queryClient.getQueryData(key)).toEqual([{ id: 'service', name: 'Original' }]);
  });

  it('rolls back a network failure', async () => {
    auth.userId = 'alice';
    queryClient.setQueryData(key, [{ id: 'service', name: 'Original' }]);
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new TypeError('Offline');
      }),
    );
    await expect(patch('/v1/services/service', { name: 'Edited' })).rejects.toMatchObject({
      reason: 'network_unavailable',
    });
    expect(queryClient.getQueryData(key)).toEqual([{ id: 'service', name: 'Original' }]);
    expect(optimisticCache.getSnapshot().pending).toBe(0);
  });
});
describe('localized API boundary', () => {
  it('coalesces simultaneous session refreshes', async () => {
    auth.userId = 'account';
    let release!: () => void;
    const ready = new Promise<void>((resolve) => {
      release = resolve;
    });
    refreshSession.mockImplementation(async () => {
      await ready;
      return { data: { session: { user: { id: 'account' }, access_token: 'new' } } };
    });
    const fetch = vi.fn(async (_url: string, init: RequestInit) =>
      new Headers(init.headers).get('authorization') === 'Bearer new'
        ? Response.json({ data: 'ok' })
        : Response.json(
            {
              error: {
                code: 'UNAUTHORIZED',
                message: 'invalid',
                details: [{ reason: 'invalid_session' }],
              },
            },
            { status: 401 },
          ),
    );
    vi.stubGlobal('fetch', fetch);
    const calls = Promise.all([api('/v1/me'), api('/v1/bookings')]);
    await vi.waitFor(() => expect(refreshSession).toHaveBeenCalledTimes(1));
    release();
    expect(await calls).toEqual(['ok', 'ok']);
    expect(fetch).toHaveBeenCalledTimes(4);
  });
  it('handles successful 204 responses for delete actions', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(null, { status: 204 })),
    );
    expect(await api('/v1/resources/example', { method: 'DELETE' })).toBeUndefined();
  });
  it('rejects missing response data rather than silently returning undefined', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => Response.json({ unexpected: true })),
    );
    await expect(api('/v1/me')).rejects.toMatchObject({ reason: 'invalid_response' });
  });
  it('sends selected language and translates existing machine errors after switching', async () => {
    const fetch = vi.fn(async () => Response.json({ data: [] }));
    vi.stubGlobal('fetch', fetch);
    const error = new RequestError(409, 'slot_overlap');
    expect(error.message).toContain('photographer');
    languageStore.setLanguage('vi');
    await api('/v1/explore');
    expect((fetch.mock.calls[0] as unknown as [string, RequestInit])[1].headers).toBeInstanceOf(
      Headers,
    );
    expect(
      new Headers((fetch.mock.calls[0] as unknown as [string, RequestInit])[1].headers).get(
        'accept-language',
      ),
    ).toBe('vi');
    expect(error.message).toMatch(/nhiếp ảnh gia/i);
  });
});

describe('gallery preview uploads', () => {
  const photo = new File(['fixture'], 'preview.jpg', { type: 'image/jpeg' });

  it('does not start a cancelled upload', async () => {
    const fetch = vi.fn();
    vi.stubGlobal('fetch', fetch);
    const controller = new AbortController();
    controller.abort();
    await expect(
      upload(photo, 'portfolio-images', 'portfolio', undefined, { signal: controller.signal }),
    ).rejects.toMatchObject({ name: 'AbortError' });
    expect(fetch).not.toHaveBeenCalled();
  });

  it('does not return an attachment when cancellation races a successful response', async () => {
    const controller = new AbortController();
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        controller.abort();
        return Response.json({ data: { storagePath: 'image.webp' } });
      }),
    );
    await expect(
      upload(photo, 'portfolio-images', 'portfolio', undefined, { signal: controller.signal }),
    ).rejects.toMatchObject({ name: 'AbortError' });
  });

  it('sends original bytes for a retouch replacement', async () => {
    const fetch = vi
      .fn()
      .mockResolvedValue(Response.json({ data: { storagePath: 'preview.webp' } }));
    vi.stubGlobal('fetch', fetch);
    await upload(photo, 'gallery-previews', 'booking', 2);
    const [url, req] = fetch.mock.calls[0];
    expect(String(url)).toContain('retouchRound=2');
    expect(await req.body.get('file').text()).toBe('fixture');
  });

  it('retries a temporary 503 with the same file and deadline', async () => {
    const fetch = vi
      .fn<(_url: string, _init: RequestInit) => Promise<Response>>()
      .mockResolvedValueOnce(new Response(null, { status: 503 }))
      .mockResolvedValueOnce(Response.json({ data: { storagePath: 'preview.webp' } }));
    vi.stubGlobal('fetch', fetch);

    await expect(upload(photo, 'gallery-previews', 'booking')).resolves.toEqual({
      storagePath: 'preview.webp',
    });
    expect(fetch).toHaveBeenCalledTimes(2);
    const [[firstPath, firstRequest], [secondPath, secondRequest]] = fetch.mock.calls;
    expect(secondPath).toBe(firstPath);
    expect(secondRequest.body).toBe(firstRequest.body);
    expect(secondRequest.signal).toBe(firstRequest.signal);
  });

  it('keeps an upload size rejection without retrying', async () => {
    const fetch = vi.fn().mockResolvedValue(Response.json({}, { status: 413 }));
    vi.stubGlobal('fetch', fetch);

    await expect(upload(photo, 'gallery-previews', 'booking')).rejects.toMatchObject({
      status: 413,
    });
    expect(fetch).toHaveBeenCalledTimes(1);
  });
});
