import { createHash } from 'node:crypto';
import { uploadInputLimit } from '@frameroom/shared';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import sharp from 'sharp';
import { v7 as uuidv7 } from 'uuid';

import type { ApiEnv } from '../config/env.js';
import { ApiError, requireCondition } from '../lib/errors.js';
import type { Transaction } from '../repositories/database.js';
import { previewMaxSide, requirePortfolioOwnership } from './catalog.js';
import { readConversation } from './conversations.js';
import { proofingTerms, requireDeliveryRound, requireSubmissionStart } from './collaboration.js';

export const uploadBuckets = [
  'avatars',
  'profile-covers',
  'portfolio-images',
  'brief-references',
  'gallery-previews',
  'room-files',
  'conversation-files',
  'deliveries',
] as const;
export type UploadBucket = (typeof uploadBuckets)[number];
export const portfolioMaxSide = 2560;
const imageMaxSide = (bucket: string) =>
  bucket === 'portfolio-images'
    ? portfolioMaxSide
    : bucket === 'gallery-previews' || bucket === 'profile-covers'
      ? 2048
      : 1280;
const publicBuckets = new Set(['avatars', 'profile-covers']);
const chatImageBuckets = new Set(['room-files', 'conversation-files']);
export const thumbnailPath = (path: string) => path.replace(/\.webp$/, '_thumb.webp');
export const webpFileName = (name: string) =>
  `${name.replace(/\.[^.]+$/, '').slice(0, 195) || 'photo'}.webp`;

export async function inspectImage(input: Buffer, declaredMime?: string) {
  const metadata = await sharp(input, { limitInputPixels: 40_000_000 })
    .metadata()
    .catch(() => {
      throw new ApiError(400, 'VALIDATION_ERROR', 'invalid_image');
    });
  const mime = `image/${metadata.format}`;
  requireCondition(
    ['image/jpeg', 'image/png', 'image/webp'].includes(mime) &&
      (declaredMime === undefined || declaredMime === mime) &&
      (metadata.pages ?? 1) === 1,
    400,
    'unsupported_image',
  );
  requireCondition(metadata.width && metadata.height, 400, 'invalid_image');
  return metadata;
}

// Final photographs retain the delivered resolution up to the WebP format's dimension limit.
export async function encodeWebp(
  input: Buffer,
  maxSide: number,
  quality: number,
  byteLimit: number,
  xmp?: string,
) {
  try {
    const image = sharp(input, { limitInputPixels: 40_000_000 })
      .rotate()
      .resize(maxSide, maxSide, { fit: 'inside', withoutEnlargement: true });
    if (xmp) image.withXmp(xmp);
    for (let q = quality; q >= 45; q -= 5) {
      const result = await image
        .clone()
        .webp({ quality: q, smartSubsample: true })
        .toBuffer({ resolveWithObject: true });
      if (result.data.length <= byteLimit) return result;
    }
    throw new ApiError(400, 'VALIDATION_ERROR', 'image_too_large');
  } catch (error) {
    if (error instanceof ApiError) throw error;
    throw new ApiError(400, 'VALIDATION_ERROR', 'invalid_image');
  }
}

export function requireStoragePath(path: string, prefix?: string, delivery = false) {
  requireCondition(
    (delivery
      ? /^[a-z0-9_-]+(?:\/[a-z0-9_-]+)*\.(webp|jpg|jpeg|png|zip|dng|cr2|cr3|nef|arw|raf|orf|rw2|raw)$/i
      : /^[a-zA-Z0-9_-]+(?:\/[a-zA-Z0-9_-]+)*\.(webp|jpg|jpeg|png)$/
    ).test(path),
    400,
    'invalid_storage_path',
  );
  if (prefix) requireCondition(path.startsWith(`${prefix}/`), 403, 'invalid_storage_owner');
}

export const deliveryLimit = 50 * 1024 * 1024;
const deliveryTypes: Record<string, string> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  zip: 'application/zip',
  dng: 'application/octet-stream',
  cr2: 'application/octet-stream',
  cr3: 'application/octet-stream',
  nef: 'application/octet-stream',
  arw: 'application/octet-stream',
  raf: 'application/octet-stream',
  orf: 'application/octet-stream',
  rw2: 'application/octet-stream',
  raw: 'application/octet-stream',
};

// Cache only encoded previews and thumbnails. The route rechecks visibility on every request.
export function thumbnailCache(limit = 24 * 1024 * 1024, ttl = 300_000) {
  const ready = new Map<string, { data: Buffer; expires: number }>();
  const pending = new Map<string, Promise<Buffer>>();
  let bytes = 0;
  function remove(key: string) {
    bytes -= ready.get(key)?.data.length ?? 0;
    ready.delete(key);
  }
  return async (key: string, render: () => Promise<Buffer>) => {
    const hit = ready.get(key);
    if (hit && hit.expires > Date.now()) {
      ready.delete(key);
      ready.set(key, hit);
      return hit.data;
    }
    if (hit) remove(key);
    const running = pending.get(key);
    if (running) return running;
    const job = render()
      .then((data) => {
        if (data.length <= limit) {
          while (bytes + data.length > limit && ready.size) remove(ready.keys().next().value!);
          ready.set(key, { data, expires: Date.now() + ttl });
          bytes += data.length;
        }
        return data;
      })
      .finally(() => pending.delete(key));
    pending.set(key, job);
    return job;
  };
}

function imageCredit(owner: string) {
  const label = (owner && owner !== 'FrameRoom' ? `FrameRoom · ${owner}` : 'FrameRoom').replace(
    /[<>&"']/g,
    (char) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;' })[char]!,
  );
  return `<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"><rdf:Description rdf:about="" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:creator><rdf:Seq><rdf:li>${label}</rdf:li></rdf:Seq></dc:creator></rdf:Description></rdf:RDF></x:xmpmeta>`;
}

// Reserve space in the XMP packet so identical portfolio files hash identically across
// accounts. Only the public response gets the current author, without re-encoding pixels.
const portfolioCredit = imageCredit('FrameRoom') + ' '.repeat(512);

export async function portfolioDisplayImage(
  bytes: Buffer,
  owner: string,
  size?: 'thumb' | 'preview',
) {
  const side = size === 'thumb' ? 320 : size === 'preview' ? previewMaxSide : portfolioMaxSide;
  const image = sharp(bytes, { limitInputPixels: 40_000_000 });
  const meta = await image.metadata();
  const credit = imageCredit(owner);
  if (
    meta.format === 'webp' &&
    meta.width <= side &&
    meta.height <= side &&
    meta.xmp?.toString() === portfolioCredit &&
    Buffer.byteLength(credit) <= meta.xmp.length &&
    !meta.exif &&
    !meta.iptc &&
    !meta.orientation &&
    (meta.pages ?? 1) === 1
  ) {
    const offset = bytes.lastIndexOf(meta.xmp);
    if (offset >= 8 && bytes.toString('ascii', offset - 8, offset - 4) === 'XMP ') {
      const display = Buffer.from(bytes);
      display.fill(0x20, offset, offset + meta.xmp.length);
      display.write(credit, offset, 'utf8');
      return display;
    }
  }
  return image
    .rotate()
    .resize(side, side, { fit: 'inside', withoutEnlargement: true })
    .withXmp(credit)
    .webp({ quality: size === 'preview' ? 90 : 96, smartSubsample: true })
    .toBuffer();
}
export class MediaService {
  readonly storage?: SupabaseClient;
  private readonly uploads?: SupabaseClient['storage'];

  constructor(env: ApiEnv) {
    if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) return;
    const auth = { persistSession: false, autoRefreshToken: false };
    this.storage = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth });
    this.uploads = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
      auth,
      storage: { useNewHostname: true },
      global: {
        fetch: (input, init) => fetch(input, { ...init, signal: AbortSignal.timeout(20_000) }),
      },
    }).storage;
  }
  client() {
    if (!this.storage) throw new ApiError(503, 'SERVICE_UNAVAILABLE', 'storage_not_configured');
    return this.storage;
  }
  async download(bucket: string, path: string, fallbackPath?: string, signal?: AbortSignal) {
    requireStoragePath(path);
    const storage = this.client().storage.from(bucket);
    let { data, error } = await storage.download(path, {}, { signal });
    if (
      fallbackPath &&
      error &&
      'status' in error &&
      ['400', '404'].includes(String(error.status))
    ) {
      requireStoragePath(fallbackPath);
      ({ data, error } = await storage.download(fallbackPath, {}, { signal }));
    }
    if (error || !data) throw new ApiError(404, 'NOT_FOUND', 'file_not_found');
    requireCondition(
      data.size <= (bucket === 'deliveries' ? deliveryLimit : 20 * 1024 * 1024),
      400,
      'image_too_large',
    );
    return Buffer.from(await data.arrayBuffer());
  }
  async url(bucket: string, path: string, downloadName?: string) {
    requireStoragePath(path, undefined, bucket === 'deliveries');
    const storage = this.client().storage.from(bucket);
    if (publicBuckets.has(bucket)) return storage.getPublicUrl(path).data.publicUrl;
    const { data, error } = await storage.createSignedUrl(path, 300, { download: downloadName });
    if (error || !data) throw new ApiError(503, 'SERVICE_UNAVAILABLE', 'signed_url_unavailable');
    return data.signedUrl;
  }
  private async signedBatch(bucket: string, paths: string[]) {
    if (!paths.length) return new Map<string, string>();
    paths.forEach((path) => requireStoragePath(path));
    const storage = this.client().storage.from(bucket);
    const results = await Promise.all(
      Array.from({ length: Math.ceil(paths.length / 200) }, (_, index) =>
        storage.createSignedUrls(paths.slice(index * 200, (index + 1) * 200), 300),
      ),
    );
    const urls = new Map<string, string>();
    for (const { data, error } of results) {
      if (error || !data) throw new ApiError(503, 'SERVICE_UNAVAILABLE', 'signed_url_unavailable');
      for (const file of data) if (file.path && file.signedUrl) urls.set(file.path, file.signedUrl);
    }
    return urls;
  }
  async portfolioUrls(paths: string[]) {
    return this.photoUrls('portfolio-images', paths);
  }
  async galleryUrls(paths: string[]) {
    return this.photoUrls('gallery-previews', paths);
  }
  private async photoUrls(bucket: 'gallery-previews' | 'portfolio-images', paths: string[]) {
    const thumbs = paths.filter((path) => path.endsWith('.webp')).map(thumbnailPath);
    const urls = await this.signedBatch(bucket, [...paths, ...thumbs]);
    const result = new Map<string, { url: string; thumbnailUrl?: string }>();
    for (const path of paths) {
      const url = urls.get(path);
      requireCondition(url, 503, 'signed_url_unavailable');
      result.set(path, {
        url,
        thumbnailUrl: path.endsWith('.webp') ? urls.get(thumbnailPath(path)) : undefined,
      });
    }
    return result;
  }
  async prepareDelivery(bookingId: string, fileName: string, size: number) {
    const ext = fileName.match(/\.([a-z0-9]+)$/i)?.[1]?.toLowerCase();
    const mimeType = ext && deliveryTypes[ext];
    requireCondition(mimeType, 400, 'invalid_storage_path');
    requireCondition(size > 0 && size <= deliveryLimit, 413, 'request_too_large');
    const storagePath = `${bookingId}/${uuidv7()}.${ext}`;
    const { data, error } = await this.client()
      .storage.from('deliveries')
      .createSignedUploadUrl(storagePath);
    if (error || !data) throw new ApiError(503, 'SERVICE_UNAVAILABLE', 'signed_url_unavailable');
    return { storagePath, mimeType, token: data.token };
  }
  async verifyOriginalDelivery(path: string, bookingId: string, fileName: string, size: number) {
    requireStoragePath(path, bookingId, true);
    const suffix = path.slice(path.lastIndexOf('.') + 1);
    requireCondition(fileName.toLowerCase().endsWith(`.${suffix}`), 400, 'invalid_storage_path');
    const { data, error } = await this.client().storage.from('deliveries').info(path);
    requireCondition(
      !error && data && data.size === size && size <= deliveryLimit,
      400,
      'invalid_storage_path',
    );
    requireCondition(data.contentType === deliveryTypes[suffix], 400, 'invalid_storage_path');
    return data;
  }
  async put(bucket: string, path: string, input: Buffer, mime: string, overwrite = false) {
    const storage = this.uploads ?? this.client().storage;
    const { error } = await storage.from(bucket).upload(path, input, {
      contentType: mime,
      upsert: overwrite || bucket === 'gallery-previews',
    });
    if (error) throw new ApiError(503, 'SERVICE_UNAVAILABLE', 'upload_failed');
  }
  async authorizeUpload(tx: Transaction, userId: string, bucket: UploadBucket, scopeId?: string) {
    if ((bucket === 'avatars' || bucket === 'profile-covers') && scopeId) {
      const { allowed } = await tx.one<{ allowed: boolean }>(
        'select private.is_manager($1) as allowed',
        [scopeId],
      );
      requireCondition(allowed, 403, 'studio_manager_required');
      return `studios/${scopeId}`;
    }
    if (bucket === 'conversation-files') {
      requireCondition(scopeId, 400, 'invalid_input');
      await readConversation(tx, scopeId);
      return `${userId}/${scopeId}`;
    }
    if (bucket === 'portfolio-images') {
      requireCondition(scopeId, 400, 'portfolio_required');
      await requirePortfolioOwnership(tx, userId, scopeId);
      return `${userId}/${scopeId}`;
    }
    if (bucket === 'gallery-previews' || bucket === 'deliveries') {
      requireCondition(scopeId, 400, 'booking_required');
      const booking = await tx.optional<{
        id: string;
        status: string;
        scheduledStart: string;
        serviceSnapshot: unknown;
      }>(
        'select id,status,service_snapshot,scheduled_start from bookings where id=$1 and private.provider_side(id)',
        [scopeId],
      );
      requireCondition(booking, 404, 'booking_not_found');
      requireCondition(
        bucket === 'deliveries'
          ? booking.status === 'proofing'
          : ['in_progress', 'proofing'].includes(booking.status),
        422,
        'upload_locked',
      );
      requireSubmissionStart(booking.scheduledStart);
      if (bucket === 'gallery-previews') {
        const gallery = await tx.one<{ round: number }>(
          "select round from galleries where booking_id=$1 and (status='draft' or ($2 and round>1 and status='open_for_selection'))",
          [scopeId, !proofingTerms(booking).mode],
        );
        return `${scopeId}/round-${gallery.round}`;
      }
      await requireDeliveryRound(tx, booking);
      return scopeId;
    }
    if (bucket === 'room-files') {
      requireCondition(scopeId, 400, 'room_required');
      const room = await tx.optional(
        "select id from shoot_rooms where id=$1 and status='open' and private.can_read_room(id)",
        [scopeId],
      );
      requireCondition(room, 404, 'room_not_found');
      return scopeId;
    }
    return userId;
  }
  async upload(
    bucket: UploadBucket,
    prefix: string,
    input: Buffer,
    declaredMime: string,
    stage?: (path: string) => Promise<void>,
    uploader?: string,
  ) {
    this.client();
    requireCondition(input.length <= uploadInputLimit(bucket), 413, 'image_too_large');
    const metadata = await inspectImage(input, declaredMime);
    if (bucket === 'deliveries') {
      const ext = metadata.format === 'jpeg' ? 'jpg' : metadata.format;
      const storagePath = `${prefix}/${uuidv7()}.${ext}`;
      await this.put(bucket, storagePath, input, declaredMime);
      return {
        storagePath,
        mimeType: declaredMime,
        width: metadata.width,
        height: metadata.height,
      };
    }
    const key =
      bucket === 'gallery-previews' ? createHash('sha256').update(input).digest('hex') : uuidv7();
    const path = `${prefix}/${key}.webp`;
    const credit =
      bucket === 'portfolio-images'
        ? portfolioCredit
        : bucket === 'gallery-previews'
          ? imageCredit(uploader ? '@' + uploader : 'FrameRoom')
          : undefined;
    const main = await encodeWebp(
      input,
      imageMaxSide(bucket),
      credit || bucket === 'profile-covers' ? 93 : 85,
      2097152,
      credit,
    );
    requireCondition(main.data.length <= 2097152, 400, 'image_too_large');
    const result = {
      storagePath: path,
      mimeType: 'image/webp',
      width: main.info.width,
      height: main.info.height,
    };
    if (chatImageBuckets.has(bucket)) {
      await this.put(bucket, path, main.data, result.mimeType);
      return result;
    }
    const { data: thumbnail } = await encodeWebp(input, 320, 88, 2097152, credit);
    requireCondition(thumbnail.length <= 2097152, 400, 'image_too_large');
    if (bucket === 'portfolio-images' || bucket === 'gallery-previews') await stage?.(path);
    await this.put(bucket, path, main.data, 'image/webp');
    try {
      await this.put(bucket, thumbnailPath(path), thumbnail, 'image/webp');
    } catch (error) {
      if (bucket === 'gallery-previews') throw error; // A concurrent retry may already be using the same preview.
      const { error: cleanupError } = await this.client().storage.from(bucket).remove([path]);
      if (cleanupError) throw new ApiError(503, 'SERVICE_UNAVAILABLE', 'upload_cleanup_required');
      throw error;
    }
    return result;
  }
  private async inspectUpload(bucket: string, path: string, maxSide?: number) {
    const bytes = await this.download(bucket, path);
    try {
      const image = sharp(bytes, { limitInputPixels: 40000000 });
      const { format, width, height, pages } = await image.metadata();
      requireCondition(
        format && ['jpeg', 'png', 'webp'].includes(format) && width && height && (pages ?? 1) === 1,
        400,
        'invalid_image',
      );
      if (maxSide !== undefined) {
        requireCondition(
          format === 'webp' && width <= maxSide && height <= maxSide && bytes.length <= 2097152,
          400,
          'invalid_image',
        );
      }
      await image.raw().toBuffer();
      return { width, height, mimeType: `image/${format}` };
    } catch {
      throw new ApiError(400, 'VALIDATION_ERROR', 'invalid_image');
    }
  }
  async verify(bucket: string, path: string, prefix: string, pair = true) {
    requireStoragePath(path, prefix);
    if (!pair) return this.inspectUpload(bucket, path);
    requireCondition(
      path.endsWith('.webp') && !path.endsWith('_thumb.webp'),
      400,
      'invalid_storage_path',
    );
    const result = await this.inspectUpload(bucket, path, imageMaxSide(bucket));
    if (!chatImageBuckets.has(bucket)) await this.inspectUpload(bucket, thumbnailPath(path), 320);
    return result;
  }
}
