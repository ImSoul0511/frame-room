import type { Query, QueryClient } from '@tanstack/react-query';
import type { Studio } from './types';

// Revoke cached reads before the workspace remounts under a different role.
// Keep local drafts, public discovery and the refreshed membership list intact.
export function watchStudioAccess(client: QueryClient) {
  const previous = new WeakMap<Query, Studio[]>();
  return client.getQueryCache().subscribe((event) => {
    if (event.type !== 'updated' || event.action.type !== 'success') return;
    const { query } = event;
    const [kind, actor, path] = query.queryKey;
    if (kind !== 'api' || path !== '/v1/me/studios' || !Array.isArray(query.state.data)) return;
    const studios = query.state.data as Studio[];
    const before = previous.get(query);
    previous.set(query, studios);
    if (
      !before?.some(
        (studio) =>
          !studio.id.startsWith('pending-') &&
          !studios.some((next) => next.id === studio.id && next.role === studio.role),
      )
    )
      return;

    client.removeQueries({
      predicate: ({ queryKey: [type, user, key] }) =>
        actor === user &&
        (type === 'conversation' ||
          type === 'account-suggestions' ||
          (type === 'api' &&
            typeof key === 'string' &&
            /^\/v1\/(?:studios\/|me\/(?:portfolios|services|invitations)|creative-projects|bookings|project-conversations|team-conversations|conversations)/.test(
              key,
            ))),
    });
    void client.invalidateQueries({ queryKey: ['profile', actor] });
  });
}
