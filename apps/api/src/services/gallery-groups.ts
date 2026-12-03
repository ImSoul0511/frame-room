import { setTimeout } from 'node:timers/promises';
import sharp from 'sharp';
import type { Database } from '../repositories/database.js';
import type { MediaService } from './media.js';

type Photo = { id: string; storagePath: string; width: number; height: number };
type Signature = { id: string; aspect: number; pixels: Buffer; edges: boolean[] };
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

function similar(left: Signature, right: Signature) {
  if (Math.abs(Math.log(left.aspect / right.aspect)) > 0.12) return false;
  let edgeChanges = 0;
  for (let i = 0; i < left.edges.length; i++) {
    if (left.edges[i] !== right.edges[i] && ++edgeChanges > 11) return false;
  }
  let colorDistance = 0;
  const maxDistance = 26 * left.pixels.length;
  for (let i = 0; i < left.pixels.length; i++) {
    colorDistance += Math.abs(left.pixels[i] - right.pixels[i]);
    if (colorDistance > maxDistance) return false;
  }
  return true;
}

export function groupPhotos(photos: Signature[]) {
  const groups: Signature[][] = [];
  for (const photo of photos) {
    const match = groups.find((group) => group.every((member) => similar(member, photo)));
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
         where gallery_id=$1 and proof_round=$2 order by created_at,id`,
        round,
      ),
    );
    const signatures: Signature[] = [];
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
            const deadline = AbortSignal.any([signal, AbortSignal.timeout(30000)]);
            const bytes = await media.download(
              'gallery-previews',
              photo.storagePath,
              undefined,
              deadline,
            );
            return photoSignature(photo, bytes);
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
