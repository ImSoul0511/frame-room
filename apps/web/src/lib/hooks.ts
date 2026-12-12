import { useQuery, useMutation } from '@tanstack/react-query';
import { useContext } from 'react';
import { ModalSubmissionContext } from './modal-submission';
import { api, isUnauthorized, RequestError } from './api';
import { useAuth } from './auth';
import type { CacheUpdate } from './optimistic-cache';
import { optimisticCache } from './query-client';

export type TaskPreview<TVariables> = (variables: TVariables) => {
  update: CacheUpdate;
  cleanup?: () => void;
};
type TaskOptions<TVariables> = {
  dismissModal?: boolean;
  preview?: TaskPreview<TVariables>;
  onMutate?: (variables: TVariables) => void;
  onError?: (error: Error, variables: TVariables) => void;
};
export function useApi<T>(
  path: string,
  enabled = true,
  poll?: number | ((data: T | undefined) => number | false),
  staleTime?: number,
) {
  const { session } = useAuth();
  return useQuery({
    queryKey: ['api', session?.user.id ?? 'public', path],
    queryFn: ({ signal }) => api<T>(path, { signal }),
    enabled,
    refetchInterval: (query) =>
      isUnauthorized(query.state.error) ||
      (query.state.error instanceof RequestError &&
        query.state.error.reason === 'network_unavailable')
        ? false
        : typeof poll === 'function'
          ? poll(query.state.data)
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
  const modal = useContext(ModalSubmissionContext);
  return useMutation({
    mutationFn: fn,
    onMutate: async (variables) => {
      if (options?.dismissModal) modal?.hide();
      options?.onMutate?.(variables);
      if (!session || !options?.preview) return;
      const optimistic = options.preview(variables);
      const transaction = await optimisticCache.begin(session.user.id, optimistic.update);
      return { transaction, cleanup: optimistic.cleanup };
    },
    onSuccess: (data, _variables, context) => {
      context?.transaction.commit(data);
      if (options?.dismissModal) modal?.close();
    },
    onError: (error, variables, context) => {
      if (options?.dismissModal) modal?.show();
      context?.transaction.rollback(error);
      options?.onError?.(error, variables);
    },
    onSettled: (_data, _error, _variables, context) => context?.cleanup?.(),
  });
}
