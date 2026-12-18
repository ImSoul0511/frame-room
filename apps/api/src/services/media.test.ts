import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import sharp from 'sharp';
import type { SupabaseClient } from '@supabase/supabase-js';
import {
  MediaService,
  portfolioDisplayImage,
  requireStoragePath,
  thumbnailPath,
  webpFileName,
} from './media.js';
import { envSchema } from '../config/env.js';
import type { Transaction } from '../repositories/database.js';

const media = new MediaService(envSchema.parse({}));
beforeEach(() => {
  vi.spyOn(media, 'client').mockReturnValue({} as SupabaseClient);
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});
describe('media boundary', () => {
  it.each([
    ['https://test-project.supabase.co', 'test-project.storage.supabase.co'],
    ['http://127.0.0.1:54321', '127.0.0.1:54321'],
  ])('uploads via the Storage endpoint for %s', async (supabaseUrl, storageHost) => {
    const client = new MediaService(
      envSchema.parse({ SUPABASE_URL: supabaseUrl, SUPABASE_SERVICE_ROLE_KEY: 'test-key' }),
    );
    const fetch = vi.fn<(input: RequestInfo | URL, init?: RequestInit) => Promise<Response>>(
      async () => Response.json({ Id: 'fixture', Key: 'gallery-previews/booking/photo.webp' }),
    );
    vi.stubGlobal('fetch', fetch);

    await client.put(
      'gallery-previews',
      'booking/photo.webp',
      Buffer.from('fixture'),
      'image/webp',
    );

    const [[input, init]] = fetch.mock.calls;
    expect(new URL(String(input)).host).toBe(storageHost);
    expect(init?.signal).toBeInstanceOf(AbortSignal);
    expect(new Headers(init?.headers).get('x-upsert')).toBe('true');
  });

  it.each([
    'https://example.com/image.webp',
    'user/../secret.webp',
    'user/a%2fb.webp',
    '/user/image.webp',
    'user\\image.webp',
  ])('rejects malformed storage path %s', (path) => {
    expect(() => requireStoragePath(path, 'user')).toThrow();
  });
  it('signs owner thumbnails in bounded batches and tolerates missing previews', async () => {
    const paths = Array.from({ length: 101 }, (_, i) => 'user/album/' + i + '.webp');
    const createSignedUrls = vi.fn(async (paths: string[]) => ({
      data: [...paths]
        .reverse()
        .map((path) => ({ path, signedUrl: 'signed/' + path }))
        .filter((file) => file.path !== 'user/album/0_thumb.webp'),
      error: null,
    }));
    const from = vi.fn(() => ({ createSignedUrls }));
    vi.mocked(media.client).mockReturnValue({ storage: { from } } as unknown as SupabaseClient);
    const result = await media.portfolioUrls(paths);
    expect(from).toHaveBeenCalledWith('portfolio-images');
    expect(createSignedUrls).toHaveBeenCalledTimes(2);
    expect(createSignedUrls).toHaveBeenCalledWith(expect.any(Array), 300);
    expect(createSignedUrls.mock.calls.map(([batch]) => batch.length)).toEqual([200, 2]);
    expect(result.get(paths[0])).toEqual({ url: 'signed/' + paths[0], thumbnailUrl: undefined });
    expect(result.get(paths[100])?.thumbnailUrl).toBe('signed/' + thumbnailPath(paths[100]));
  });
  it('keeps author credits in XMP without changing visible pixels at any size', async () => {
    const source = await sharp({
      create: { width: 1440, height: 960, channels: 3, background: '#ddd' },
    })
      .png()
      .toBuffer();
    for (const [size, width] of [
      ['thumb', 320],
      ['preview', 1200],
      [undefined, 1440],
    ] as const) {
      const a = await portfolioDisplayImage(source, 'Đỗ Mai & Co.', size);
      const b = await portfolioDisplayImage(source, 'Minh', size);
      expect(await sharp(a).metadata()).toMatchObject({ format: 'webp', width });
      const first = await sharp(a).raw().toBuffer();
      const second = await sharp(b).raw().toBuffer();
      expect(first.equals(second)).toBe(true);
      expect((await sharp(a).metadata()).xmp?.toString()).toContain('Đỗ Mai &amp; Co.');
      expect((await sharp(b).metadata()).xmp?.toString()).toContain('FrameRoom · Minh');
    }
  });

  it.each([
    ['portfolio-images', 2560],
    ['gallery-previews', 2048],
  ] as const)('retains detail and invisible credits for new %s', async (bucket, side) => {
    const input = await sharp({
      create: { width: 3000, height: 1500, channels: 3, background: 'white' },
    })
      .png()
      .toBuffer();
    const put = vi.spyOn(media, 'put').mockResolvedValue();
    const result = await media.upload(bucket, 'scope', input, 'image/png', undefined, 'minh');
    expect(result.width).toBe(side);
    for (const [, , bytes] of put.mock.calls) {
      const metadata = await sharp(bytes).metadata();
      expect((await sharp(bytes).stats()).channels[0].min).toBeGreaterThan(250);
      if (bucket === 'portfolio-images') {
        const original = Buffer.from(bytes);
        const display = await portfolioDisplayImage(
          bytes,
          '@minh',
          metadata.width === 320 ? 'thumb' : undefined,
        );
        expect(bytes.equals(original)).toBe(true);
        expect(metadata.xmp?.toString()).not.toContain('@minh');
        expect((await sharp(display).metadata()).xmp?.toString()).toContain('FrameRoom · @minh');
        const offset = bytes.lastIndexOf(metadata.xmp!);
        expect(display.length).toBe(bytes.length);
        expect(display.subarray(0, offset).equals(bytes.subarray(0, offset))).toBe(true);
      } else {
        expect(metadata.xmp?.toString()).toContain('FrameRoom · @minh');
      }
    }
  });

  it('rejects foreign owner paths before reading Storage', async () => {
    const download = vi.spyOn(media, 'download');
    await expect(
      media.verify('brief-references', 'other/image.webp', 'user'),
    ).rejects.toMatchObject({ status: 403 });
    expect(download).not.toHaveBeenCalled();
  });
  it('normalizes a reference input over 20 MiB and produces a paired WebP thumbnail', async () => {
    const input = await sharp({
      create: { width: 4000, height: 2000, channels: 3, background: 'white' },
    })
      .png({ compressionLevel: 0 })
      .toBuffer();
    expect(input.length).toBeGreaterThan(20 * 1024 * 1024);
    const put = vi.spyOn(media, 'put').mockResolvedValue();
    const result = await media.upload('brief-references', 'user', input, 'image/png');
    expect(result.width).toBe(1280);
    expect(result.height).toBe(640);
    expect(put).toHaveBeenCalledTimes(2);
    expect(put.mock.calls.every((call) => call[2].length <= 2 * 1024 * 1024)).toBe(true);
    expect(put.mock.calls[1][1]).toBe(thumbnailPath(result.storagePath));
    const main = await sharp(put.mock.calls[0][2]).metadata();
    const thumb = await sharp(put.mock.calls[1][2]).metadata();
    expect(main.format).toBe('webp');
    expect(thumb.width).toBe(320);
    expect(thumb.height).toBe(160);
  });
  it.each([
    [2046, 682],
    [700, 1000],
  ])('preserves the full %sx%s upload when encoding cover media', async (width, height) => {
    const put = vi.spyOn(media, 'put').mockResolvedValue();
    const input = await sharp({ create: { width, height, channels: 3, background: 'teal' } })
      .png()
      .toBuffer();
    const cover = await media.upload('profile-covers', 'scope', input, 'image/png');
    expect(cover).toMatchObject({ width, height, mimeType: 'image/webp' });
    expect(await sharp(put.mock.calls[0][2]).metadata()).toMatchObject({ width, height });
  });
  it.each(['room-files', 'conversation-files'] as const)(
    'uploads and verifies one WebP for %s',
    async (bucket) => {
      const input = await sharp({
        create: { width: 1600, height: 800, channels: 3, background: 'white' },
      })
        .jpeg()
        .toBuffer();
      const put = vi.spyOn(media, 'put').mockResolvedValue();
      const result = await media.upload(bucket, 'scope', input, 'image/jpeg');
      expect(put).toHaveBeenCalledTimes(1);
      const download = vi.spyOn(media, 'download').mockResolvedValue(put.mock.calls[0][2]);
      await expect(media.verify(bucket, result.storagePath, 'scope')).resolves.toMatchObject({
        width: 1280,
        height: 640,
        mimeType: 'image/webp',
      });
      expect(download).toHaveBeenCalledExactlyOnceWith(bucket, result.storagePath);
    },
  );
  it('reuses identical gallery bytes only within the same booking round', async () => {
    const input = await sharp({
      create: { width: 64, height: 64, channels: 3, background: 'white' },
    })
      .png()
      .toBuffer();
    vi.spyOn(media, 'put').mockResolvedValue();
    const preview = (round: number) =>
      media.upload('gallery-previews', `booking/round-${round}`, input, 'image/png');
    const first = await preview(1);
    expect((await preview(1)).storagePath).toBe(first.storagePath);
    expect((await preview(2)).storagePath).not.toBe(first.storagePath);
  });
  it('tracks a retouch upload before writing either preview object', async () => {
    const input = await sharp({ create: { width: 8, height: 8, channels: 3, background: 'white' } })
      .png()
      .toBuffer();
    const put = vi.spyOn(media, 'put').mockResolvedValue();
    const stage = vi.fn().mockRejectedValue(new Error('untracked'));
    await expect(
      media.upload('gallery-previews', 'booking/round-2', input, 'image/png', stage),
    ).rejects.toThrow('untracked');
    expect(stage).toHaveBeenCalledWith(
      expect.stringMatching(/^booking\/round-2\/[a-f0-9]{64}\.webp$/),
    );
    expect(put).not.toHaveBeenCalled();
  });
  it('rejects MIME/bytes disagreement before upload', async () => {
    const input = await sharp({ create: { width: 1, height: 1, channels: 3, background: 'white' } })
      .png()
      .toBuffer();
    const put = vi.spyOn(media, 'put');
    await expect(media.upload('avatars', 'user', input, 'image/jpeg')).rejects.toMatchObject({
      status: 400,
    });
    expect(put).not.toHaveBeenCalled();
  });
  it('keeps every byte of an uploaded final file without creating a watermarked preview', async () => {
    const input = await sharp({
      create: { width: 2400, height: 1500, channels: 3, background: 'white' },
    })
      .png({ compressionLevel: 0 })
      .toBuffer();
    const put = vi.spyOn(media, 'put').mockResolvedValue();
    const file = await media.upload('deliveries', 'booking', input, 'image/png');
    expect(file).toMatchObject({ mimeType: 'image/png', width: 2400, height: 1500 });
    expect(file.storagePath).toMatch(/^booking\/.+\.png$/);
    expect(put).toHaveBeenCalledTimes(1);
    const bytes = put.mock.calls[0][2];
    expect(bytes.equals(input)).toBe(true);
    expect(webpFileName('ceremony.edit.PNG')).toBe('ceremony.edit.webp');
  });
  it('removes the main object if its thumbnail upload fails', async () => {
    const input = await sharp({ create: { width: 1, height: 1, channels: 3, background: 'white' } })
      .png()
      .toBuffer();
    const remove = vi.fn().mockResolvedValue({ error: null });
    vi.spyOn(media, 'client').mockReturnValue({
      storage: { from: () => ({ remove }) },
    } as unknown as SupabaseClient);
    vi.spyOn(media, 'put')
      .mockResolvedValueOnce()
      .mockRejectedValueOnce(new Error('failed thumbnail'));
    await expect(media.upload('avatars', 'user', input, 'image/png')).rejects.toThrow(
      'failed thumbnail',
    );
    expect(remove).toHaveBeenCalledOnce();
  });
  it('denies closed/foreign booking uploads before receiving bytes', async () => {
    const tx = { optional: vi.fn().mockResolvedValue(undefined) } as unknown as Transaction;
    await expect(media.authorizeUpload(tx, 'user', 'deliveries', 'booking')).rejects.toMatchObject({
      status: 404,
    });
  });
});
