import { useInfiniteQuery } from '@tanstack/react-query';
import { api } from '../../lib/api';
import type { DiscoveryPhoto } from './PhotoDiscoveryGrid';

type PhotoPage = { items: DiscoveryPhoto[]; hasMore: boolean };
type Filters = {
  keyword: string;
  city?: string;
  genre?: string;
  tags: string[];
  sort: string;
  photographerId?: string;
  studioId?: string;
};
const pageSize = 12;

export function useDiscoveryPhotos(filters: Filters, enabled = true) {
  const q = filters.keyword.normalize('NFC').trim().replace(/\s+/g, ' ').slice(0, 120);
  const tags = [...new Set(filters.tags.map((tag) => tag.trim()).filter(Boolean))].slice(0, 10);
  const sort = ['relevance', 'newest', 'oldest', 'name'].includes(filters.sort)
    ? filters.sort
    : q
      ? 'relevance'
      : 'newest';
  const params = new URLSearchParams({ sort });
  if (q) params.set('q', q);
  if (tags.length) params.set('tags', tags.join(','));
  for (const key of ['city', 'genre', 'photographerId', 'studioId'] as const) {
    const value = filters[key];
    if (value) params.set(key, value);
  }
  const query = useInfiniteQuery({
    queryKey: ['api', 'discovery-photos', params.toString()],
    enabled,
    staleTime: 60_000,
    gcTime: 15 * 60_000,
    initialPageParam: 1,
    queryFn: async ({ pageParam, signal }): Promise<PhotoPage> => {
      const search = new URLSearchParams(params);
      search.set('page', String(pageParam));
      search.set('pageSize', String(pageSize));
      search.set('pagination', 'explicit');
      const response = await api<PhotoPage | DiscoveryPhoto[]>('/v1/photos?' + search, { signal });
      // Older servers ignore the opt-in flag and send just the array.
      return Array.isArray(response)
        ? { items: response, hasMore: response.length === pageSize }
        : response;
    },
    getNextPageParam: (last, pages) => (last.hasMore ? pages.length + 1 : undefined),
  });
  const photos = new Map<string, DiscoveryPhoto>();
  for (const page of query.data?.pages ?? []) {
    for (const photo of page.items) photos.set(photo.id, photo);
  }
  return { query, photos: [...photos.values()] };
}
