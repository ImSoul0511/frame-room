import { useQueryClient } from '@tanstack/react-query';
import { request } from './api';
import { useAuth } from './auth';
import { useApi, useTask } from './hooks';

export type Notice = {
  id: string;
  bookingId: string | null;
  studioId: string | null;
  event: string;
  projectTitle?: string | null;
  inviter?: string | null;
  createdAt: string;
  dueAt?: string | null;
  readAt: string | null;
};
export type NoticePage = { items: Notice[]; hasMore: boolean };

const summaryPath = '/v1/me/notifications/summary';

export function useNotificationSummary(enabled = true, poll?: number) {
  return useApi<{ items: Notice[]; unreadCount: number }>(summaryPath, enabled, poll, 30_000);
}

export function notificationDestination({ id, bookingId, studioId, event }: Notice) {
  if (event === 'projectInvitation')
    return '/projects?tab=invitations&invitation=' + encodeURIComponent(id);
  if (bookingId) {
    const path = '/bookings/' + encodeURIComponent(bookingId);
    if (
      [
        'previewsReady',
        'revisedProofReady',
        'proofApproved',
        'proofRevisionRequested',
        'selectionSubmitted',
        'previewDueSoon',
        'selectionDueSoon',
      ].includes(event)
    )
      return path + '?tab=gallery';
    if (
      event.startsWith('photoPermission_') ||
      ['retouchedPhotosDelivered', 'highlightsDueSoon', 'retouchDueSoon'].includes(event)
    )
      return path + '?tab=delivery';
    return path;
  }
  if (!studioId) return null;
  if (event === 'newInvitation') return '/studio#studio-invitations';
  return '/studio/' + encodeURIComponent(studioId) + '?tab=team';
}

export function useReadNotifications() {
  const client = useQueryClient();
  const { session } = useAuth();
  return useTask(async (id: string | undefined) => {
    const filters = {
      queryKey: ['api', session?.user.id],
      predicate: ({ queryKey: [, , path] }: { queryKey: readonly unknown[] }) =>
        typeof path === 'string' &&
        (path === summaryPath || path.startsWith('/v1/me/notifications/pages?')),
    };
    await client.cancelQueries(filters);
    type Data = { items: Notice[]; unreadCount?: number; hasMore?: boolean };
    const previous = client.getQueriesData<Data>(filters);
    const now = new Date().toISOString();
    client.setQueriesData<Data>(filters, (page) =>
      page?.items
        ? {
            ...page,
            ...('unreadCount' in page
              ? { unreadCount: id ? Math.max(0, (page.unreadCount ?? 0) - 1) : 0 }
              : {}),
            items: page.items.map((item) =>
              item.readAt || (id && item.id !== id) ? item : { ...item, readAt: now },
            ),
          }
        : page,
    );
    try {
      await request<void>('/v1/me/notifications/' + (id ? encodeURIComponent(id) : 'read-all'), {
        method: 'PATCH',
      });
    } catch (error) {
      for (const [key, data] of previous)
        if (client.getQueryState(key))
          client.setQueryData<Data>(key, (current) => {
            if (!current || !data) return current;
            const restored = current.items.map((item) =>
              item.readAt === now ? (data.items.find((old) => old.id === item.id) ?? item) : item,
            );
            return {
              ...current,
              items: restored,
              ...(current.unreadCount !== undefined
                ? { unreadCount: id ? current.unreadCount + 1 : data.unreadCount }
                : {}),
            };
          });
      throw error;
    } finally {
      void client.invalidateQueries(filters);
    }
  });
}
