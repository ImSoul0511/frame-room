import type { CacheUpdate } from './optimistic-cache';
import { adminUpdate } from './optimistic-admin';
import { bookingUpdate, roomUpdate } from './optimistic-bookings';
import { catalogUpdate } from './optimistic-catalog';
import { projectUpdate } from './optimistic-projects';
import { entity, type Mutation } from './optimistic-helpers';

export function createOptimisticUpdate(
  path: string,
  options: RequestInit,
  userId: string,
  lookup: Mutation['lookup'] = () => undefined,
): CacheUpdate | null {
  const method = options.method?.toUpperCase() ?? 'GET';
  if (!['POST', 'PATCH', 'PUT', 'DELETE'].includes(method)) return null;
  // These editors refresh only the affected workspace or album, once per batch.
  if (method === 'PATCH' && /^\/v1\/bookings\/[^/]+\/gallery-groups$/.test(path)) return null;
  if (
    method === 'POST' &&
    (/^\/v1\/(conversations|shoot-rooms)\/[^/]+\/messages$/.test(path) ||
      (path.startsWith('/v1/uploads?') &&
        ['portfolio-images', 'gallery-previews', 'room-files', 'conversation-files'].includes(
          new URLSearchParams(path.split('?')[1]).get('bucket') ?? '',
        )) ||
      /^\/v1\/portfolios\/[^/]+\/images$/.test(path) ||
      /^\/v1\/bookings\/[^/]+\/gallery-images$/.test(path))
  )
    return null;
  const mutation: Mutation = {
    path: path.split('?')[0],
    method,
    userId,
    body: typeof options.body === 'string' ? entity(JSON.parse(options.body)) : {},
    id: `pending-${crypto.randomUUID()}`,
    now: new Date().toISOString(),
    lookup,
  };
  // Some operations (uploads, signed transfers, AI output) have no predictable
  // result. They still participate in synchronization and global error feedback.
  return (
    catalogUpdate(mutation) ??
    projectUpdate(mutation) ??
    bookingUpdate(mutation) ??
    roomUpdate(mutation) ??
    adminUpdate(mutation) ??
    ((_path, data) => data)
  );
}
