import { setTimeout } from 'node:timers/promises';
import sharp from 'sharp';
import type { Database } from '../repositories/database.js';
import { thumbnailPath, type MediaService } from './media.js';

type Photo = { id: string; storagePath: string; width: number; height: number };
type Signature = { id: string; aspect: number; pixels: Buffer; edges: boolean[] };
type GallerySignature = Signature & { detail: Buffer };
// Upload paths contain a digest. Keep a bounded signature cache for retries and new batches.
const signaturesByPath = new Map<string, GallerySignature>();
type Job = { galleryId: string; proofRound: number; revision: string; attempts: number };

export async function photoSignature(photo: Photo, bytes: Buffer): Promise<Signature> {
  const pixels = await sharp(bytes)
    .rotate()
    .flatten({ background: '#ffffff' })
    .toColourspace('srgb')
    .resize(9, 8, { fit: 'fill' })
    .raw()
    .toBuffer();
  const lightness = (offset: number) =>
    pixels[offset] * 0.2126 + pixels[offset + 1] * 0.7152 + pixels[offset + 2] * 0.0722;
  const edges = Array.from({ length: 64 }, (_, index) => {
    const offset = (index + Math.floor(index / 8)) * 3;
    return lightness(offset) > lightness(offset + 3);
  });
  return { id: photo.id, aspect: photo.width / photo.height, pixels, edges };
}

// Only proofing needs the local contrast check. Keep stored portfolio fingerprints unchanged.
export async function gallerySignature(photo: Photo, bytes: Buffer): Promise<GallerySignature> {
  const [base, detail] = await Promise.all([
    photoSignature(photo, bytes),
    sharp(bytes)
      .rotate()
      .flatten({ background: '#fff' })
      .resize(36, 32, { fit: 'fill' })
      .greyscale()
      .raw()
      .toBuffer(),
  ]);
  return { ...base, detail };
}

// A local change can be invisible in the average colour of the whole frame.
function localDifference(left: Buffer, right: Buffer) {
  let max = 0;
  for (let y = 0; y < 32; y += 4) {
    for (let x = 0; x < 36; x += 4) {
      let total = 0;
      for (let row = y; row < y + 4; row++) {
        const start = row * 36 + x;
        for (let k = start; k < start + 4; k++) total += Math.abs(left[k] - right[k]);
      }
      max = Math.max(max, total / 16);
      if (max > 65) return max;
    }
  }
  return max;
}

function distance(left: GallerySignature, right: GallerySignature) {
  if (Math.abs(Math.log(left.aspect / right.aspect)) > 0.12) return Infinity;
  let edgeChanges = 0;
  for (let i = 0; i < left.edges.length; i++) {
    if (left.edges[i] !== right.edges[i] && ++edgeChanges > 11) return Infinity;
  }
  let colorDistance = 0;
  const maxDistance = 26 * left.pixels.length;
  for (let i = 0; i < left.pixels.length; i++) {
    colorDistance += Math.abs(left.pixels[i] - right.pixels[i]);
    if (colorDistance > maxDistance) return Infinity;
  }
  const local = localDifference(left.detail, right.detail);
  if (local > 65) return Infinity;
  return colorDistance / maxDistance + edgeChanges / 11 + local / 65;
}

export function groupPhotos(photos: GallerySignature[]) {
  const groups: GallerySignature[][] = [];
  // Stable tie-breaks and a maximum distance keep A–B–C chains from merging A with C.
  for (const photo of [...photos].sort((a, b) => a.id.localeCompare(b.id))) {
    let best = Infinity;
    let match: GallerySignature[] | undefined;
    for (const group of groups) {
      let worst = 0;
      for (const member of group) {
        worst = Math.max(worst, distance(member, photo));
        if (worst >= best) break;
      }
      if (worst < best) {
        match = group;
        best = worst;
      }
    }
    if (match) match.push(photo);
    else groups.push([photo]);
  }
  return groups.flatMap((group) =>
    group.length < 2 ? [] : group.map((photo) => ({ id: photo.id, key: group[0].id })),
  );
}

async function groupNextGallery(db: Database, media: MediaService, signal: AbortSignal) {
  const job = await db.run(null, async (tx) => {
    await tx.execute(
      `update private.gallery_group_jobs set status='failed',lease_until=null
       where status='running' and lease_until <= now() and attempts >= 3`,
    );
    return tx.optional<Job>(
      `with due as (
         select gallery_id,proof_round from private.gallery_group_jobs
         where run_after <= now() and attempts < 3 and
           (status='pending' or (status='running' and lease_until <= now()))
         order by run_after,gallery_id,proof_round limit 1 for update skip locked
       )
       update private.gallery_group_jobs j
       set status='running',attempts=j.attempts+1,lease_until=now()+interval '2 minutes'
       from due where (j.gallery_id,j.proof_round)=(due.gallery_id,due.proof_round)
       returning j.gallery_id,j.proof_round,j.revision,j.attempts`,
    );
  });
  if (!job) return false;
  const round = [job.galleryId, job.proofRound];
  const claim = [...round, job.revision, job.attempts];
  const isCurrent =
    "gallery_id=$1 and proof_round=$2 and revision=$3 and attempts=$4 and status='running'";
  try {
    const photos = await db.run(null, (tx) =>
      tx.rows<Photo>(
        `select id,storage_path,width,height from public.gallery_images
         where gallery_id=$1 and proof_round=$2 and coalesce(similarity_group_key,'') not like 'manual:%' order by created_at,id`,
        round,
      ),
    );
    const signatures: GallerySignature[] = [];
    for (let offset = 0; photos.length > 1 && offset < photos.length; offset += 6) {
      signal.throwIfAborted();
      const renewed = await db.run(null, (tx) =>
        tx.optional(
          `update private.gallery_group_jobs set lease_until=now()+interval '2 minutes'
           where ${isCurrent} returning gallery_id`,
          claim,
        ),
      );
      if (!renewed) return true; // A new upload or another claim superseded this run.
      signatures.push(
        ...(await Promise.all(
          photos.slice(offset, offset + 6).map(async (photo) => {
            const key = JSON.stringify([photo.id, photo.storagePath, photo.width, photo.height]);
            const cached = signaturesByPath.get(key);
            if (cached) return cached;
            const deadline = AbortSignal.any([signal, AbortSignal.timeout(30000)]);
            const bytes = await media.download(
              'gallery-previews',
              thumbnailPath(photo.storagePath),
              photo.storagePath,
              deadline,
            );
            const signature = await gallerySignature(photo, bytes);
            if (signaturesByPath.size >= 2048)
              signaturesByPath.delete(signaturesByPath.keys().next().value!);
            signaturesByPath.set(key, signature);
            return signature;
          }),
        )),
      );
    }
    signal.throwIfAborted();
    const groups = groupPhotos(signatures);
    await db.run(null, async (tx) => {
      const published = await tx.optional(
        `update private.gallery_group_jobs set status='ready',lease_until=null
         where ${isCurrent} returning gallery_id`,
        claim,
      );
      if (!published) return;
      await tx.execute(
        `update public.gallery_images i
         set similarity_group_key=groups.key
         from public.gallery_images original
         left join jsonb_to_recordset($3::jsonb) as groups(id uuid,key text) on groups.id=original.id
         where i.id=original.id and i.gallery_id=$1 and i.proof_round=$2
           and coalesce(i.similarity_group_key,'') not like 'manual:%'
           and i.similarity_group_key is distinct from groups.key`,
        [...round, JSON.stringify(groups)],
      );
    });
  } catch (error) {
    await db.run(null, (tx) =>
      tx.execute(
        `update private.gallery_group_jobs
         set status=case when attempts >= 3 and not $5 then 'failed' else 'pending' end,
             attempts=attempts-$5::boolean::int,
             lease_until=null,run_after=now()+interval '10 seconds'
         where ${isCurrent}`,
        [...claim, signal.aborted],
      ),
    );
    if (!signal.aborted) throw error;
  }
  return true;
}

export async function runGalleryGrouping(
  db: Database,
  media: MediaService,
  signal: AbortSignal,
  warn: (message: string) => void,
) {
  while (!signal.aborted) {
    try {
      if (await groupNextGallery(db, media, signal)) continue;
    } catch {
      if (!signal.aborted) warn('Gallery grouping failed; retrying according to job state');
    }
    await setTimeout(4000, undefined, { signal }).catch(() => undefined);
  }
}
