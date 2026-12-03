import { patch } from './api';
import { useTask } from './hooks';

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
export function useMarkNotificationRead() {
  return useTask((id: string) => patch<Notice>(`/v1/me/notifications/${id}`, {}));
}
