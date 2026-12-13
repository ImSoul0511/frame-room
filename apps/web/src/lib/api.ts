import { supabase, loadSessionClient, hasSessionHint } from './session-client';
export { supabase, profileImageUrl } from './session-client';
import { z } from 'zod';
import { errorSchema } from '@frameroom/shared';
import { env } from './env';
import { strings } from '../strings';
import { getLanguage } from './locale-store';
import { optimisticCache, queryClient } from './query-client';
import { createOptimisticUpdate } from './optimistic-updates';
import { prepareUploadImage } from './prepare-upload-image';
export { currency, dateTime } from './format';

export class RequestError extends Error {
  constructor(
    readonly status: number,
    readonly reason: string,
  ) {
    super();
  }
  get message() {
    return strings.errors[this.reason as keyof typeof strings.errors] ?? strings.errors.generic;
  }
}
export function isUnauthorized(error: unknown) {
  return error instanceof RequestError && error.status === 401;
}

async function readRequestError(response: Response) {
  const error = errorSchema.safeParse(await response.json().catch(() => null));
  return new RequestError(
    response.status,
    (error.success ? error.data.error.details[0]?.reason : undefined) ??
      (response.status === 503 ? 'service_unavailable' : 'generic'),
  );
}

const refreshes = new Map<
  string,
  ReturnType<NonNullable<typeof supabase>['auth']['refreshSession']>
>();
async function renewSession(session: import('@supabase/supabase-js').Session) {
  const token = session.access_token;
  let pending = refreshes.get(token);
  if (!pending) {
    pending = supabase!.auth.refreshSession(session).finally(() => refreshes.delete(token));
    refreshes.set(token, pending);
  }
  const result = await pending;
  if (
    result.error &&
    (!result.error.status || result.error.status >= 500 || result.error.status === 429)
  )
    throw new RequestError(503, 'network_unavailable');
  return result.data.session;
}
export async function request<T>(
  path: string,
  options: RequestInit = {},
  beforeRequest?: (userId: string | undefined) => Promise<void>,
): Promise<T> {
  if (!supabase && hasSessionHint()) await loadSessionClient();
  const { data } = supabase ? await supabase.auth.getSession() : { data: { session: null } };
  await beforeRequest?.(data.session?.user.id);
  const headers = new Headers(options.headers);
  headers.set('accept-language', getLanguage());
  if (data.session) headers.set('authorization', `Bearer ${data.session.access_token}`);
  if (options.body && !(options.body instanceof FormData))
    headers.set('content-type', 'application/json');
  const signal = options.signal ?? AbortSignal.timeout(120000);
  const send = async () => {
    try {
      return await fetch(`${env.VITE_API_URL}${path}`, { ...options, headers, signal });
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') throw error;
      throw new RequestError(503, 'network_unavailable');
    }
  };
  let response = await send();
  if (response.status === 401 && supabase && data.session) {
    const rejection = await readRequestError(response);
    if (rejection.reason !== 'invalid_session' || options.body instanceof ReadableStream)
      throw rejection;
    signal.throwIfAborted();
    const { data: current } = await supabase.auth.getSession();
    if (current.session?.user.id !== data.session.user.id) throw rejection;
    const session =
      current.session.access_token === data.session.access_token
        ? await renewSession(current.session)
        : current.session;
    if (
      session?.user.id !== data.session.user.id ||
      session.access_token === data.session.access_token
    )
      throw rejection;
    headers.set('authorization', `Bearer ${session.access_token}`);
    response = await send();
  }
  if (!response.ok) throw await readRequestError(response);
  if (response.status === 204) return undefined as T;
  return response.json() as Promise<T>;
}
export async function api<T>(path: string, options: RequestInit = {}): Promise<T> {
  let transaction: Awaited<ReturnType<typeof optimisticCache.begin>> | undefined;
  try {
    const response = await request<unknown>(path, options, async (userId) => {
      if (!userId) return;
      const update = createOptimisticUpdate(
        path,
        options,
        userId,
        (queryPath) =>
          queryClient.getQueryData(['api', userId, queryPath]) ??
          queryClient
            .getQueryCache()
            .findAll({ queryKey: ['api', userId] })
            .find((query) => String(query.queryKey[2]).split('?')[0] === queryPath)?.state.data,
      );
      if (update) transaction = await optimisticCache.begin(userId, update, path);
    });
    if (response === undefined) {
      transaction?.commit(undefined);
      return undefined as T;
    }
    const envelope = z
      .object({ data: z.unknown() })
      .refine((value) => 'data' in value)
      .safeParse(response);
    if (!envelope.success) throw new RequestError(502, 'invalid_response');
    transaction?.commit(envelope.data.data);
    return envelope.data.data as T;
  } catch (error) {
    transaction?.rollback(error instanceof Error ? error : new RequestError(502, 'generic'));
    throw error;
  }
}
export function post<T>(
  path: string,
  body: unknown = {},
  submissionId: string = crypto.randomUUID(),
) {
  return api<T>(path, {
    method: 'POST',
    body: JSON.stringify(body),
    headers: { 'idempotency-key': submissionId },
  });
}
export function patch<T>(path: string, body: unknown) {
  return api<T>(path, { method: 'PATCH', body: JSON.stringify(body) });
}
export async function upload(file: File, bucket: string, scopeId?: string) {
  const largeImageBuckets = [
    'portfolio-images',
    'brief-references',
    'room-files',
    'conversation-files',
  ];
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type))
    throw new RequestError(400, 'unsupported_image');
  if (file.size > (largeImageBuckets.includes(bucket) ? 50 : 20) * 1024 * 1024)
    throw new RequestError(413, 'file_too_large');
  const form = new FormData();
  const isChatOrReference = ['brief-references', 'room-files', 'conversation-files'].includes(
    bucket,
  );
  form.append('file', isChatOrReference ? await prepareUploadImage(file) : file);
  return api<{ storagePath: string; mimeType: string }>(
    `/v1/uploads?${new URLSearchParams({ bucket, ...(scopeId ? { scopeId } : {}) })}`,
    { method: 'POST', body: form },
  );
}
