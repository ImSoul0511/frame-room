import type { Workspace } from '../../lib/types';
import { useApi } from '../../lib/hooks';

export function useBookingWorkspace(id: string | undefined, briefOnly: boolean, poll?: number) {
  return useApi<Workspace>(
    `/v1/bookings/${id ?? ''}/workspace${briefOnly ? '?view=brief' : ''}`,
    Boolean(id),
    poll,
  );
}
