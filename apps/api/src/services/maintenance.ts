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
