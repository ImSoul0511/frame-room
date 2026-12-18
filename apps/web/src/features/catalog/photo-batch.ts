import type { QueryClient } from '@tanstack/react-query';

// Keep the original index for cover selection and retries, regardless of transfer order.
export async function runPhotoBatch<T>(
  photos: readonly T[],
  attach: (photo: T, index: number) => Promise<void>,
) {
  let next = 0;
  const results: PromiseSettledResult<void>[] = [];
  async function worker() {
    while (next < photos.length) {
      const index = next++;
      try {
        await attach(photos[index], index);
        results[index] = { status: 'fulfilled', value: undefined };
      } catch (reason) {
        results[index] = { status: 'rejected', reason };
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(3, photos.length) }, worker));
  return results;
}

export function refreshPortfolio(client: QueryClient, id: string) {
  const paths = [
    `/v1/me/portfolios/${id}/approved-photos`,
    '/v1/me/portfolios',
    `/v1/me/portfolios/${id}`,
    `/v1/portfolios/${id}`,
  ];
  return client.invalidateQueries({
    predicate: ({ queryKey }) => queryKey[0] === 'api' && paths.includes(String(queryKey[2])),
  });
}
