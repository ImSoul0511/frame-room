import { useQuery, useMutation } from '@tanstack/react-query';
import { api, RequestError } from './api';
import { useAuth } from './auth';
import type { CacheUpdate } from './optimistic-cache';
import { optimisticCache } from './query-client';

export type TaskPreview<TVariables> = (variables: TVariables) => {
  update: CacheUpdate;
  cleanup?: () => void;
};
type TaskOptions<TVariables> = {
  preview?: TaskPreview<TVariables>;
  onMutate?: (variables: TVariables) => void;
  onError?: (error: Error, variables: TVariables) => void;
};
export function useApi<T>(path: string, enabled = true, poll?: number, staleTime?: number) {
  const { session } = useAuth();
  return useQuery({
    queryKey: ['api', session?.user.id ?? 'public', path],
    queryFn: ({ signal }) => api<T>(path, { signal }),
    enabled,
    refetchInterval: (query) =>
      query.state.error instanceof RequestError &&
      query.state.error.reason === 'network_unavailable'
        ? false
        : poll,
    staleTime,
    retry: false,
  });
}
export function useTask<TVariables = void, TData = unknown>(
  fn: (variables: TVariables) => Promise<TData>,
  options?: TaskOptions<TVariables>,
) {
  const { session } = useAuth();
  return useMutation({
    mutationFn: fn,
    onMutate: async (variables) => {
      options?.onMutate?.(variables);
      if (!session || !options?.preview) return;
      const optimistic = options.preview(variables);
      const transaction = await optimisticCache.begin(session.user.id, optimistic.update);
      return { transaction, cleanup: optimistic.cleanup };
    },
    onSuccess: (data, _variables, context) => context?.transaction.commit(data),
    onError: (error, variables, context) => {
      context?.transaction.rollback(error);
      options?.onError?.(error, variables);
    },
    onSettled: (_data, _error, _variables, context) => context?.cleanup?.(),
  });
}
