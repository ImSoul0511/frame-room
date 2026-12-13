import { createClient } from '@supabase/supabase-js';
import sharp from 'sharp';
import { createHash } from 'node:crypto';
import { photoSignature } from '../services/gallery-groups.js';
import { portfolioMaxSide } from '../services/media.js';

import type { ApiEnv } from '../config/env.js';
import { ApiError } from './errors.js';

/** A compact signature of the normalized, unmarked picture. */
export async function portfolioFingerprint(bytes: Buffer, width: number, height: number) {
  const signature = await photoSignature({ id: '', storagePath: '', width, height }, bytes);
  return {
    contentSha256: createHash('sha256').update(bytes).digest('hex'),
    visualEdges: signature.edges.map((edge) => (edge ? '1' : '0')).join(''),
    visualColors: signature.pixels.toString('hex'),
  };
}

export type PortfolioFingerprint = Awaited<ReturnType<typeof portfolioFingerprint>>;
export type VerifyPortfolioUpload = (
  path: string,
) => Promise<PortfolioFingerprint & { width: number; height: number }>;

/** Verifies stored bytes and their paired thumbnail; request metadata is never authoritative. */
export function createPortfolioUploadVerifier(env: ApiEnv): VerifyPortfolioUpload {
  const storage =
    env.SUPABASE_URL && env.SUPABASE_SERVICE_ROLE_KEY
      ? createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
          auth: { persistSession: false, autoRefreshToken: false },
        }).storage.from('portfolio-images')
      : undefined;

  async function inspect(path: string, maxSide: number, reason: string) {
    if (!storage) throw new ApiError(503, 'SERVICE_UNAVAILABLE', 'storage_not_configured');
    const { data, error } = await storage.download(path);
    if (error || !data) throw new ApiError(404, 'NOT_FOUND', 'file_not_found');
    if (data.size > 2 * 1024 * 1024) throw new ApiError(400, 'VALIDATION_ERROR', reason);
    try {
      const bytes = Buffer.from(await data.arrayBuffer());
      const image = sharp(bytes, { limitInputPixels: 40000000 });
      const metadata = await image.metadata();
      if (
        metadata.format !== 'webp' ||
        !metadata.width ||
        !metadata.height ||
        metadata.width > maxSide ||
        metadata.height > maxSide ||
        (metadata.pages ?? 1) > 1
      ) {
        throw new Error('Invalid normalized image');
      }
      // Decode pixels as well as headers so truncated/corrupt files cannot be registered.
      await image.raw().toBuffer();
      return { bytes, width: metadata.width, height: metadata.height };
    } catch {
      throw new ApiError(400, 'VALIDATION_ERROR', reason);
    }
  }

  return async (path) => {
    const [main, thumbnail] = await Promise.allSettled([
      inspect(path, portfolioMaxSide, 'invalid_image'),
      inspect(path.replace(/\.webp$/, '_thumb.webp'), 320, 'invalid_thumbnail'),
    ]);
    if (main.status === 'rejected') throw main.reason;
    if (thumbnail.status === 'rejected') throw thumbnail.reason;
    const { bytes, width, height } = main.value;
    return { width, height, ...(await portfolioFingerprint(bytes, width, height)) };
  };
}
