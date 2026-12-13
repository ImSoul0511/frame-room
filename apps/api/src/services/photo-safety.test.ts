import { describe, it, expect, vi } from 'vitest';
import { thumbnailCache } from './media.js';
import { similarColors } from '../repositories/catalog.js';
import { createPhotoSearch } from './photo-search.js';

describe('portfolio images', () => {
  it('uses the same detail threshold in both directions', () => {
    const colors = (range: number) =>
      Buffer.from(Array.from({ length: 216 }, (_, index) => (index % 2 ? range : 0))).toString(
        'hex',
      );
    expect(similarColors(colors(48), colors(47))).toBe(false);
    expect(similarColors(colors(47), colors(48))).toBe(false);
    expect(similarColors(colors(90), colors(92))).toBe(true);
    expect(similarColors(colors(90), colors(120))).toBe(false);
  });
  it('merges parallel renders, isolates owners and evicts by bytes', async () => {
    const render = vi.fn(async () => Buffer.from('abcd'));
    const cached = thumbnailCache(4);
    await Promise.all([cached('a', render), cached('a', render)]);
    await cached('a', render);
    expect(render).toHaveBeenCalledTimes(1);
    await cached('b', render);
    await cached('a', render);
    expect(render).toHaveBeenCalledTimes(3);
  });
  it('does not cache failures', async () => {
    const cached = thumbnailCache();
    await expect(
      cached('a', async () => {
        throw new Error('offline');
      }),
    ).rejects.toThrow('offline');
    expect((await cached('a', async () => Buffer.from('ok'))).toString()).toBe('ok');
  });
  it('skips vector encoding for tag-only searches', async () => {
    const search = createPhotoSearch('https://example.invalid');
    const fetch = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error());
    try {
      const args = await search({ tags: ['warm', 'warm', 'natural-light'], page: 2, pageSize: 12 });
      expect(args).toMatchObject({
        keyword: '',
        query_embedding: null,
        tag_slugs: ['warm', 'natural-light'],
        order_by: 'newest',
        page_offset: 12,
      });
      expect(fetch).not.toHaveBeenCalled();
    } finally {
      fetch.mockRestore();
    }
  });
});
