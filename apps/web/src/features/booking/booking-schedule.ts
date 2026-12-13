import type { Booking } from '@frameroom/shared';

export const SHOOT_TIME_ZONE = 'Asia/Ho_Chi_Minh';

export function listedBookings(bookings: Booking[], now = Date.now()) {
  return bookings
    .filter((booking) => !['cancelled', 'rejected'].includes(booking.status))
    .sort((a, b) => compareShootTimes(a, b, now));
}
export function compareShootTimes(a: Booking, b: Booking, now = Date.now()) {
  const aPast = Date.parse(a.scheduledEnd ?? a.scheduledStart) <= now;
  const bPast = Date.parse(b.scheduledEnd ?? b.scheduledStart) <= now;
  if (aPast !== bPast) return aPast ? 1 : -1;
  const difference = Date.parse(a.scheduledStart) - Date.parse(b.scheduledStart);
  return (aPast ? -difference : difference) || a.id.localeCompare(b.id);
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

export function shootDaySegment(start: string, end: string, day: string) {
  const midnight = Date.parse(`${day}T00:00:00+07:00`);
  const dayLength = 86400000;
  const first = Math.max(0, Date.parse(start) - midnight);
  const last = Math.min(dayLength, Date.parse(end) - midnight);
  return last > first
    ? { left: `${(first / dayLength) * 100}%`, width: `${((last - first) / dayLength) * 100}%` }
    : null;
}
