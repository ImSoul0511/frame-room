import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import { groupPhotos, photoSignature } from './gallery-groups.js';

async function signature(id: string, colors: [number, number, number], adjustment = 0) {
  const width = 90;
  const height = 80;
  const pixels = Buffer.alloc(width * height * 3);
  for (let i = 0; i < width * height; i++) {
    const shade = i % width < width / 2 ? 20 : 0;
    for (let channel = 0; channel < 3; channel++)
      pixels[i * 3 + channel] = colors[channel] + shade + adjustment;
  }
  const bytes = await sharp(pixels, { raw: { width, height, channels: 3 } })
    .png()
    .toBuffer();
  return photoSignature({ id, storagePath: id, width, height }, bytes);
}

describe('gallery photo similarity', () => {
  it('groups near copies and leaves a visually distinct frame out', async () => {
    const photos = await Promise.all([
      signature('a', [100, 140, 60]),
      signature('b', [100, 140, 60], 4),
      signature('c', [35, 10, 185]),
    ]);
    expect(groupPhotos(photos)).toEqual([
      { id: 'a', key: 'a' },
      { id: 'b', key: 'a' },
    ]);
  });

  it('does not merge a chain of photos whose endpoints are dissimilar', async () => {
    const photos = await Promise.all([
      signature('a', [100, 100, 100]),
      signature('b', [100, 100, 100], 20),
      signature('c', [100, 100, 100], 40),
    ]);
    expect(groupPhotos(photos)).toEqual([
      { id: 'a', key: 'a' },
      { id: 'b', key: 'a' },
    ]);
  });
});
