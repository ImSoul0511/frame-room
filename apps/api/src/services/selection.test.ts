import { describe, expect, it, vi } from 'vitest';
import type { Transaction } from '../repositories/database.js';
import { submitSelection } from './collaboration.js';

function gallery(proofingMode: 'print' | 'select' | 'album', round = 1) {
  const one = vi
    .fn()
    .mockResolvedValueOnce({ allowed: true })
    .mockResolvedValueOnce({
      clientId: 'client',
      status: 'proofing',
      serviceSnapshot: { proofingMode, selectionQuota: 10 },
    })
    .mockResolvedValueOnce({ id: 'gallery', status: 'open_for_selection', round })
    .mockResolvedValueOnce({ status: 'selection_submitted' });
  const execute = vi.fn();
  const rows = vi.fn().mockResolvedValue([{ id: 'chosen' }]);
  const tx = { one, rows, execute } as unknown as Transaction;
  return { tx, execute };
}

describe('photo selection quota', () => {
  it.each(['select', 'print'] as const)(
    'saves a partial %s selection with its notes',
    async (mode) => {
      const { tx, execute } = gallery(mode);
      const result = await submitSelection(tx, 'client', 'booking', {
        imageIds: ['chosen'],
        feedback: [{ imageId: 'chosen', x: null, y: null, note: 'Sáng hơn' }],
      });
      expect(result).toEqual({ status: 'selection_submitted' });
      expect(execute).toHaveBeenCalledWith(
        expect.stringContaining('insert into gallery_selections'),
        ['gallery', 'chosen', 1, 'client'],
      );
      expect(execute).toHaveBeenCalledWith(expect.stringContaining('insert into photo_feedback'), [
        'chosen',
        1,
        'client',
        'Sáng hơn',
        null,
        null,
      ]);
    },
  );

  it.each([
    { round: 1, imageIds: [], drivePhotoNames: [] },
    {
      round: 1,
      imageIds: ['chosen'],
      drivePhotoNames: Array.from({ length: 10 }, (_, i) => String(i)),
    },
    { round: 2, imageIds: ['chosen'], drivePhotoNames: [] },
  ])('rejects invalid counts in round $round before saving', async ({ round, ...input }) => {
    const { tx, execute } = gallery('select', round);
    await expect(submitSelection(tx, 'client', 'booking', input)).rejects.toMatchObject({
      reason: 'selection_quota',
    });
    expect(execute).not.toHaveBeenCalled();
  });
});
