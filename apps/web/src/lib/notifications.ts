import { useQueryClient } from '@tanstack/react-query';
import { request } from './api';
import { useAuth } from './auth';
import { useApi, useTask } from './hooks';

export type Notice = {
  id: string;
  bookingId: string | null;
  studioId: string | null;
  event: string;
  createdAt: string;
  dueAt?: string | null;
  readAt: string | null;
};
export type NoticePage = { items: Notice[]; hasMore: boolean };

const summaryPath = '/v1/me/notifications/summary';

export function useNotificationSummary(enabled = true, poll?: number) {
  return useApi<{ items: Notice[]; unreadCount: number }>(summaryPath, enabled, poll, 30_000);
}

export function useMarkAllNotificationsRead() {
  const client = useQueryClient();
  const { session } = useAuth();
  return useTask(async () => {
    // Use the request directly so only notification queries are refreshed after the write.
    await request<void>('/v1/me/notifications/read-all', { method: 'PATCH' });
    await client.invalidateQueries({
      queryKey: ['api', session?.user.id],
      predicate: ({ queryKey: [, , path] }) =>
        typeof path === 'string' &&
        (path === summaryPath || path.startsWith('/v1/me/notifications/pages?')),
    });
  });
}
