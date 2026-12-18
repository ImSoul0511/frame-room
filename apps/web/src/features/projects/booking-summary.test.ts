import { expect, it } from 'vitest';
import type { CreativeProject } from '@frameroom/shared';
import { projectBookingCounts } from './booking-summary';

it('counts active and completed bookings without treating cancelled or declined work as ongoing', () => {
  const bookings = ['completed', 'proofing', 'pending', 'cancelled', 'rejected'].map((status) => ({
    status,
  })) as NonNullable<CreativeProject['projectBookings']>;
  expect(projectBookingCounts(bookings)).toEqual({ completed: 1, ongoing: 2 });
});
