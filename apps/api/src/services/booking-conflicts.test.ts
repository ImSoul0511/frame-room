import { it, expect, vi } from 'vitest';
import { createBooking } from './bookings.js';
import { project } from './access.js';
import type { Transaction } from '../repositories/database.js';
vi.mock('./access.js', () => ({ project: vi.fn() }));
it('rejects a personal booking on an occupied interval before inserting the booking', async () => {
  vi.mocked(project).mockResolvedValue({ id: 'project', ownerId: 'client' } as never);
  const one = vi
    .fn()
    .mockResolvedValueOnce({
      id: 'service',
      photographerId: 'photo',
      ownerType: 'photographer',
      durationMinutes: 60,
      photoCount: 10,
      retouchedCount: 5,
      selectionQuota: 5,
      price: 100,
    })
    .mockResolvedValueOnce({ own: false });
  const optional = vi.fn().mockResolvedValueOnce(undefined).mockResolvedValueOnce({ id: 'busy' });
  const tx = { one, optional, rows: vi.fn().mockResolvedValue([]) } as unknown as Transaction;
  const start = new Date(Date.now() + 86400000).toISOString();
  await expect(
    createBooking(tx, 'client', {
      projectId: 'project',
      serviceId: 'service',
      addOnIds: [],
      scheduledStart: start,
    } as never),
  ).rejects.toMatchObject({ status: 409, reason: 'slot_overlap' });
  expect(optional).toHaveBeenCalledWith(expect.stringContaining('during && tstzrange'), [
    'photo',
    start,
    new Date(Date.parse(start) + 3600000).toISOString(),
  ]);
  expect(one).toHaveBeenCalledTimes(2);
});
