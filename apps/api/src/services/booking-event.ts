import type { Transaction } from '../repositories/database.js';
export async function bookingEvent(
  tx: Transaction,
  bookingId: string,
  userId: string,
  event: string,
  details: Record<string, unknown>,
  notification?: string,
) {
  await tx.execute(
    'insert into private.booking_events(booking_id,actor_id,event,details) values($1,$2,$3,$4)',
    [bookingId, userId, event, JSON.stringify(details)],
  );
  if (!notification) return;
  await tx.execute('select private.notify_booking_parties($1,$2,$3)', [
    bookingId,
    notification,
    userId,
  ]);
}
