import { watchStudioAccess } from './studio-access';
import { QueryClient } from '@tanstack/react-query';
import { OptimisticCache } from './optimistic-cache';
import { hotSingleton } from './hot-singleton';

export const queryClient = hotSingleton(import.meta.hot?.data, 'query-client', () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  watchStudioAccess(client);
  return client;
});
export const optimisticCache = hotSingleton(
  import.meta.hot?.data,
  'optimistic-cache',
  () => new OptimisticCache(queryClient),
);
