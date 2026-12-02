import type { Booking } from '@frameroom/shared';

export const SHOOT_TIME_ZONE = 'Asia/Ho_Chi_Minh';

export function confirmedBookings(bookings: Booking[]) {
  return bookings
    .filter((booking) => booking.status === 'confirmed')
    .sort(
      (a, b) =>
        Date.parse(a.scheduledStart) - Date.parse(b.scheduledStart) || a.id.localeCompare(b.id),
    );
}

export function shootDateKey(date: Date) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: SHOOT_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);
}

export function overlapsShootDay(start: string, end: string, day: string) {
  const midnight = Date.parse(`${day}T00:00:00+07:00`);
  return Date.parse(start) < midnight + 86400000 && Date.parse(end) > midnight;
}
