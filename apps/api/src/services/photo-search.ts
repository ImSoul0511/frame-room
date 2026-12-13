import { z } from 'zod';
import { provinceNames } from '../lib/provinces.js';
import { photoPageWindow, type PhotoListQuery } from '../schemas/catalog.js';

export const portfolioEmbeddingModel =
  'google/siglip2-base-patch16-224@75de2d55ec2d0b4efc50b3e9ad70dba96a7b2fa2:siglip2-rgb-exif-l2-v1';

const embeddingResponse = z.object({
  model: z.literal(portfolioEmbeddingModel),
  embedding: z.array(z.number().finite()).length(768),
});

export function createPhotoSearch(encoderUrl?: string) {
  const cache = new Map<string, Promise<string | null>>();
  async function encode(text: string) {
    if (!text || !encoderUrl) return null;
    try {
      const response = await fetch(new URL('/internal/photo-search/embed', encoderUrl), {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ text }),
        signal: AbortSignal.timeout(3500),
      });
      if (!response.ok) return null;
      const result = embeddingResponse.safeParse(await response.json());
      return result.success && result.data.embedding.some((value) => value !== 0)
        ? JSON.stringify(result.data.embedding)
        : null;
    } catch {
      return null;
    }
  }
  return async (query: PhotoListQuery) => {
    const { offset, limit } = photoPageWindow(query);
    const keyword = (query.q ?? '').normalize('NFC');
    const existing = cache.get(keyword);
    const pending = existing ?? encode(keyword);
    if (!existing) {
      if (cache.size >= 256) cache.delete(cache.keys().next().value!);
      cache.set(keyword, pending);
    }
    const vector = await pending;
    if (!vector && cache.get(keyword) === pending) cache.delete(keyword);
    return {
      keyword,
      query_embedding: vector,
      embedding_model: portfolioEmbeddingModel,
      genre_filter: query.genre ?? null,
      city_names: query.city
        ? provinceNames(query.city).map((name) => name.toLocaleLowerCase('vi'))
        : null,
      tag_slugs: [...new Set([...(query.tags ?? []), ...(query.tag ? [query.tag] : [])])],
      photographer_filter: query.photographerId ?? null,
      studio_filter: query.studioId ?? null,
      order_by: query.sort ?? (keyword ? 'relevance' : 'newest'),
      page_limit: limit,
      page_offset: offset,
    };
  };
}

export type PhotoSearchArgs = Awaited<ReturnType<ReturnType<typeof createPhotoSearch>>>;

export const rankedPhotoRow = z.object({
  id: z.string(),
  portfolioId: z.string(),
  width: z.number(),
  height: z.number(),
  caption: z.string(),
  storagePath: z.string(),
  ownerName: z.string().nullable(),
  tags: z.array(z.unknown()),
});
