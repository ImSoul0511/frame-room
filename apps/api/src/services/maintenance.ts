import { setTimeout } from 'node:timers/promises';
import type { Database } from '../repositories/database.js';
import type { MediaService } from './media.js';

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
