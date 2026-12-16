import { setTimeout } from 'node:timers/promises';
import type { Database } from '../repositories/database.js';
import { thumbnailPath, type MediaService } from './media.js';

export async function expireSearchReferences(db: Database, media: MediaService) {
  const stale = await db.run(null, (tx) =>
    tx.rows<{ name: string }>(
      "select name from storage.objects where bucket_id='search-uploads' and created_at<now()-interval '24 hours' order by created_at limit 100",
    ),
  );
  if (!stale.length) return;
  const { error } = await media
    .client()
    .storage.from('search-uploads')
    .remove(stale.map((file) => file.name));
  if (error) throw new Error('Temporary reference cleanup failed');
}

export async function expirePendingPortfolioUploads(db: Database, media: MediaService) {
  await db.run(null, async (tx) => {
    const batch = await tx.rows<{ storagePath: string; attached: boolean }>(
      `select u.storage_path, exists(select 1 from public.portfolio_images i where i.storage_path=u.storage_path) as attached
       from private.pending_portfolio_uploads u
       where u.created_at < now() - interval '7 days'
       order by u.created_at limit 50 for update of u skip locked`,
    );
    if (!batch.length) return;
    const paths = batch
      .filter((row) => !row.attached)
      .flatMap((row) => [row.storagePath, thumbnailPath(row.storagePath)]);
    if (paths.length) {
      const { error } = await media.client().storage.from('portfolio-images').remove(paths);
      if (error) throw new Error('Pending portfolio cleanup failed');
    }
    await tx.execute(
      'delete from private.pending_portfolio_uploads where storage_path=any($1::text[])',
      [batch.map((row) => row.storagePath)],
    );
  });
}

// An overwritten edit may no longer have a gallery_images row. Use attachment
// history, not merely the absence of a current preview, to identify failed uploads.
const expiredRetouches = `
  from private.retouch_originals o join public.bookings b on b.id=o.booking_id
  where o.edit_round is not null
    and o.created_at <= now() - interval '24 hours'
    and not exists (select 1 from public.deliveries d where d.storage_path=o.storage_path)
    and (
      (o.selected_image_id is null and not exists (
        select 1 from public.gallery_images i where i.storage_path=o.preview_path
      ))
      or (
        o.selected_image_id is not null and b.status='completed'
        and (select max(e.occurred_at) from private.booking_completion_events e
             where e.booking_id=b.id and e.event in ('client_completed','auto_completed'))
            <= now() - interval '168 hours'
        and exists (
          select 1 from public.galleries g join public.gallery_images i on i.gallery_id=g.id
          where g.booking_id=b.id and g.status='finalized' and g.approved_round=g.round
            and i.original_image_id=o.selected_image_id
            and i.proof_round between o.edit_round and g.approved_round
            and i.storage_path<>o.preview_path
        )
      )
    )`;

type RetouchCandidate = {
  bookingId: string;
  previewPath: string;
  storagePath: string;
  editRound: number;
  selectedImageId: string | null;
};

export async function expireRetouchOriginals(db: Database, media: MediaService) {
  await db.run(null, async (tx) => {
    // Gallery registration and delivery both lock the booking. Upload retries
    // update the mapping, so lock both rows and re-read with a fresh snapshot.
    const locked = await tx.rows<{ previewPath: string }>(
      `select o.preview_path ${expiredRetouches}
       order by o.created_at,o.preview_path limit 25 for update of b,o skip locked`,
    );
    if (!locked.length) return;
    const batch = await tx.rows<RetouchCandidate>(
      `select o.booking_id,o.preview_path,o.storage_path,o.edit_round,o.selected_image_id
       ${expiredRetouches} and o.preview_path=any($1::text[])`,
      [locked.map((row) => row.previewPath)],
    );
    if (!batch.length) return;
    const previews: string[] = [];
    const originals: string[] = [];
    for (const row of batch) {
      const prefix = `${row.bookingId}/round-${row.editRound}/`;
      const key = row.storagePath.slice(prefix.length);
      if (
        !row.storagePath.startsWith(prefix) ||
        !/^[a-f0-9]{64}\.(jpg|png|webp)$/.test(key) ||
        row.previewPath !== prefix + key.slice(0, 64) + '.webp'
      )
        throw new Error('Unexpected retouch path');
      originals.push(row.storagePath);
      if (row.selectedImageId === null)
        previews.push(row.previewPath, thumbnailPath(row.previewPath));
    }
    // Remove unregistered previews first so a failed cleanup cannot leave an
    // attachable preview without its original. Keep all historical review images.
    for (const [bucket, paths] of [
      ['gallery-previews', previews],
      ['deliveries', originals],
    ] as const) {
      if (!paths.length) continue;
      const { error } = await media.client().storage.from(bucket).remove(paths);
      if (
        error ||
        (await tx.optional(
          'select 1 from storage.objects where bucket_id=$1 and name=any($2::text[]) limit 1',
          [bucket, paths],
        ))
      )
        throw new Error('Retouch cleanup incomplete');
    }
    await tx.execute('delete from private.retouch_originals where storage_path=any($1::text[])', [
      originals,
    ]);
  });
}

export async function runBookingSchedule(
  db: Database,
  signal: AbortSignal,
  warn: (message: string) => void,
) {
  while (!signal.aborted) {
    try {
      await db.run(null, (tx) => tx.execute('select public.frameroom_update_booking_schedule()'));
    } catch {
      warn('Booking schedule check failed; retrying');
    }
    await setTimeout(30000, undefined, { signal }).catch((error: unknown) => {
      if (!signal.aborted) throw error;
    });
  }
}
