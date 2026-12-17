import type { Workspace } from '../../lib/types';
import { useApi } from '../../lib/hooks';
import { useParams } from 'react-router-dom';

export function useWorkspacePath(id: string, briefOnly = false) {
  const { studioId } = useParams();
  const query = new URLSearchParams();
  if (briefOnly) query.set('view', 'brief');
  if (studioId) query.set('studioId', studioId);
  return `/v1/bookings/${id}/workspace${query.size ? '?' + query : ''}`;
}

export function matchesWorkspace(key: unknown, id: string) {
  return typeof key === 'string' && key.split('?')[0] === `/v1/bookings/${id}/workspace`;
}

export function useBookingWorkspace(id: string | undefined, briefOnly: boolean, poll?: number) {
  return useApi<Workspace>(useWorkspacePath(id ?? '', briefOnly), Boolean(id), poll);
}
