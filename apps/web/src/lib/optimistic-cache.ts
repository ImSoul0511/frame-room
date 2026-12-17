import type { Query, QueryClient } from '@tanstack/react-query';

export type CacheUpdate = (path: string, data: unknown, result?: unknown) => unknown;
type Operation = {
  resource?: string;
  userId: string;
  update: CacheUpdate;
  pending: boolean;
  result?: unknown;
};
type Entry = { query: Query; base: unknown };
export type SyncState = { pending: number; error: Error | null };

export const isOptimisticId = (id: string) => id.startsWith('pending-');

function queryPath(query: Query, userId: string) {
  const key = query.queryKey;
  if (key[1] !== userId) return null;
  if (key[0] === 'profile') return '/v1/me';
  if (key[0] === 'conversation')
    return `/v1/${key[2] === 'room' ? 'shoot-rooms' : 'conversations'}/${key[3]}/messages`;
  // List insertions must never enter another studio's results or an archive.
  if (
    key[0] === 'api' &&
    typeof key[2] === 'string' &&
    /^\/v1\/(?:creative-projects|bookings)\?/.test(key[2])
  )
    return key[2];
  if (key[0] === 'api' && typeof key[2] === 'string' && key[2].startsWith('/'))
    return key[2].split('?')[0];
  return null;
}

// Keep a base snapshot and replay operations in submission order. Rolling back one
// request must never restore a snapshot containing another request's failed edit.
export class OptimisticCache {
  private operations: Operation[] = [];
  private entries = new Map<string, Entry>();
  private writing = false;
  private listeners = new Set<() => void>();
  private state: SyncState = { pending: 0, error: null };

  constructor(private client: QueryClient) {
    client.getQueryCache().subscribe((event) => {
      if (event.type === 'removed') this.entries.delete(event.query.queryHash);
      if (this.writing || event.type !== 'updated' || event.action.type !== 'success') return;
      if (!this.operations.some((op) => queryPath(event.query, op.userId))) return;
      this.entries.set(event.query.queryHash, { query: event.query, base: event.query.state.data });
      this.render();
    });
  }

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };
  getSnapshot = () => this.state;
  dismissError = () => this.publish(null);

  clear() {
    this.operations = [];
    this.entries.clear();
    this.publish(null);
  }

  async begin(userId: string, update: CacheUpdate, resource?: string) {
    const operation: Operation = { userId, update, pending: true, resource };
    this.operations.push(operation);
    this.publish(null);
    const affected = this.client.getQueryCache().findAll({
      predicate: (query) => {
        const path = queryPath(query, userId);
        return Boolean(path && update(path, query.state.data) !== query.state.data);
      },
    });
    await Promise.all(
      affected.map((query) => this.client.cancelQueries({ queryKey: query.queryKey, exact: true })),
    );
    // An account change can clear the cache while cancellation is in progress.
    if (!this.operations.includes(operation)) return { commit: () => {}, rollback: () => {} };
    for (const query of affected) {
      if (!this.entries.has(query.queryHash))
        this.entries.set(query.queryHash, { query, base: query.state.data });
    }
    this.render();
    return {
      commit: (result: unknown) => this.settle(operation, true, result),
      rollback: (error: Error) => this.settle(operation, false, undefined, error),
    };
  }

  private settle(operation: Operation, success: boolean, result?: unknown, error?: Error) {
    if (!this.operations.includes(operation)) return;
    if (success) {
      operation.pending = false;
      operation.result = result;
    } else {
      this.operations = this.operations.filter((item) => item !== operation);
    }
    this.render();
    this.publish(error ?? this.state.error);
    if (this.operations.some((item) => item.pending)) return;
    const changed = new Set(this.entries.keys());
    const resources = new Set(
      [...this.operations, operation].map((op) => op.resource?.split('?')[0].split('/')[2]),
    );
    const broad = resources.has(undefined);
    const related = (path: string) => {
      const root = path.split('?')[0].split('/')[2];
      if (resources.has(root)) return true;
      const families = [
        [
          'bookings',
          'booking-requests',
          'creative-projects',
          'shoot-rooms',
          'galleries',
          'selections',
          'conversations',
          'project-conversations',
          'team-conversations',
        ],
        [
          'me',
          'studios',
          'portfolio-images',
          'portfolios',
          'photographers',
          'services',
          'explore',
          'photos',
          'tags',
        ],
      ];
      return families.some(
        (family) => family.includes(root) && family.some((item) => resources.has(item)),
      );
    };
    this.operations = [];
    this.entries.clear();
    // Revalidation runs in the background; it must not keep forms submitting.
    void this.client.invalidateQueries({
      predicate: (query) =>
        changed.has(query.queryHash) ||
        (query.queryKey[0] === 'api' &&
          String(query.queryKey[1]).startsWith('discovery-') &&
          related('/v1/photos')) ||
        (broad && Boolean(queryPath(query, operation.userId))) ||
        (query.queryKey[1] === operation.userId &&
          ((query.queryKey[0] === 'api' && related(String(query.queryKey[2]))) ||
            (query.queryKey[0] === 'conversation' && related('/v1/conversations')) ||
            query.queryKey[0] === 'people-search' ||
            (query.queryKey[0] === 'api' &&
              /^\/v1\/(?:me\/notifications|me\/studios|bookings(?:\?|$)|creative-projects(?:\?|$)|studios\/[^/]+\/(?:dashboard|schedule))/.test(
                String(query.queryKey[2]),
              )))),
    });
  }

  private render() {
    this.writing = true;
    try {
      for (const { query, base } of this.entries.values()) {
        if (this.client.getQueryCache().get(query.queryHash) !== query) continue;
        const data = this.operations.reduce((current, operation) => {
          const path = queryPath(query, operation.userId);
          return path ? operation.update(path, current, operation.result) : current;
        }, base);
        if (data !== undefined) this.client.setQueryData(query.queryKey, data);
      }
    } finally {
      this.writing = false;
    }
  }

  private publish(error: Error | null) {
    this.state = { pending: this.operations.filter((op) => op.pending).length, error };
    this.listeners.forEach((listener) => listener());
  }
}
