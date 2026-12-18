import type { CreativeProject } from '@frameroom/shared';

export function projectBookingCounts(bookings: NonNullable<CreativeProject['projectBookings']>) {
  return {
    completed: bookings.filter((item) => item.status === 'completed').length,
    ongoing: bookings.filter(
      (item) => !['completed', 'cancelled', 'rejected'].includes(item.status),
    ).length,
  };
}
