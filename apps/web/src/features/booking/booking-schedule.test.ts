import { describe, expect, it } from 'vitest';
import type { Booking } from '@frameroom/shared';
import {
  listedBookings,
  overlapsShootDay,
  shootDateKey,
  shootDaySegment,
} from './booking-schedule';

describe('shoot schedule', () => {
  it('lists awaiting and active bookings by start time without mutating the cache', () => {
    const bookings = [
      { id: 'later', status: 'confirmed', scheduledStart: '2030-12-06T12:00:00Z' },
      { id: 'pending', status: 'pending', scheduledStart: '2030-12-06T01:00:00Z' },
      { id: 'cancelled', status: 'cancelled', scheduledStart: '2030-12-06T02:00:00Z' },
      { id: 'rejected', status: 'rejected', scheduledStart: '2030-12-06T03:00:00Z' },
      { id: 'in-progress', status: 'in_progress', scheduledStart: '2030-12-06T04:00:00Z' },
      { id: 'proofing', status: 'proofing', scheduledStart: '2030-12-06T05:00:00Z' },
      { id: 'delivered', status: 'delivered', scheduledStart: '2030-12-06T06:00:00Z' },
      { id: 'completed', status: 'completed', scheduledStart: '2030-12-06T07:00:00Z' },
      { id: 'earlier-b', status: 'confirmed', scheduledStart: '2030-12-06T08:00:00Z' },
      { id: 'earlier-a', status: 'confirmed', scheduledStart: '2030-12-06T08:00:00Z' },
    ] as Booking[];
    expect(
      listedBookings(bookings, Date.parse('2030-12-01T00:00Z')).map((booking) => booking.id),
    ).toEqual([
      'pending',
      'in-progress',
      'proofing',
      'delivered',
      'completed',
      'earlier-a',
      'earlier-b',
      'later',
    ]);
    expect(listedBookings(bookings, Date.parse('2030-12-06T05:30Z')).map((b) => b.id)).toEqual([
      'delivered',
      'completed',
      'earlier-a',
      'earlier-b',
      'later',
      'proofing',
      'in-progress',
      'pending',
    ]);
    expect(bookings[0].id).toBe('later');
  });

  it('uses Vietnam dates when the browser is on another date', () => {
    expect(shootDateKey(new Date('2030-12-06T16:59:59Z'))).toBe('2030-12-06');
    expect(shootDateKey(new Date('2030-12-06T17:00:00Z'))).toBe('2030-12-07');
  });

  it('marks both dates of an overnight shoot, without including adjacent days', () => {
    const start = '2030-12-06T23:00:00+07:00';
    const end = '2030-12-07T01:00:00+07:00';
    expect(overlapsShootDay(start, end, '2030-12-05')).toBe(false);
    expect(shootDaySegment(start, end, '2030-12-05')).toBeNull();
    expect(shootDaySegment(start, end, '2030-12-07')).toEqual({
      left: '0%',
      width: `${(1 / 24) * 100}%`,
    });
    expect(overlapsShootDay(start, end, '2030-12-06')).toBe(true);
    expect(overlapsShootDay(start, end, '2030-12-07')).toBe(true);
    expect(overlapsShootDay(start, end, '2030-12-08')).toBe(false);
    expect(overlapsShootDay(start, '2030-12-07T00:00:00+07:00', '2030-12-07')).toBe(false);
  });
});
