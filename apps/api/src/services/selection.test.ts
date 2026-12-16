import { describe, expect, it, vi } from 'vitest';
import type { Transaction } from '../repositories/database.js';
import { reopenSelection, submitSelection } from './collaboration.js';

function gallery(proofingMode: 'print' | 'select' | 'album', round = 1) {
  const one = vi
    .fn()
    .mockResolvedValueOnce({ allowed: true })
    .mockResolvedValueOnce({
      id: 'booking',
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
  it('keeps reopened revisions in draft until the photographer publishes', async () => {
    const one = vi
      .fn()
      .mockResolvedValueOnce({ allowed: true })
      .mockResolvedValueOnce({ status: 'proofing', serviceSnapshot: { proofingMode: 'select' } })
      .mockResolvedValueOnce({ allowed: true })
      .mockResolvedValueOnce({ round: 1, revisionRequestedAt: '2026-12-13' })
      .mockResolvedValueOnce({ status: 'draft', round: 2 });
    const execute = vi.fn();
    await reopenSelection({ one, execute } as unknown as Transaction, 'booking');
    expect(one).toHaveBeenLastCalledWith(expect.stringContaining('status=$2'), [
      'booking',
      'draft',
    ]);
    expect(execute).toHaveBeenCalledTimes(1);
    expect(execute).toHaveBeenCalledWith(
      expect.stringContaining('insert into gallery_selections'),
      ['booking', 1, 2],
    );
  });
  it('rejects blank comments, stale approvals and approval during selection', async () => {
    await expect(
      submitSelection(gallery('select', 2).tx, 'client', 'booking', {
        imageIds: [],
        albumNote: '  ',
      }),
    ).rejects.toMatchObject({ reason: 'feedback_required' });
    await expect(
      submitSelection(gallery('select', 2).tx, 'client', 'booking', {
        imageIds: [],
        round: 1,
        approve: true,
      }),
    ).rejects.toMatchObject({ reason: 'stale_version' });
    await expect(
      submitSelection(gallery('select').tx, 'client', 'booking', {
        imageIds: ['chosen'],
        round: 1,
        approve: true,
      }),
    ).rejects.toMatchObject({ reason: 'invalid_selection' });
  });
  it('allows explicit approval with no notes only after a new proof exists', async () => {
    const { tx, execute } = gallery('select', 2);
    tx.rows = vi.fn().mockResolvedValue([]);
    tx.optional = vi.fn().mockResolvedValueOnce(undefined).mockResolvedValueOnce({ id: 'edit' });
    await submitSelection(tx, 'client', 'booking', { imageIds: [], round: 2, approve: true });
    expect(tx.one).toHaveBeenLastCalledWith(expect.stringContaining('approved_round=case'), [
      'gallery',
      true,
    ]);
    expect(execute).toHaveBeenCalledTimes(1);
    expect(execute).toHaveBeenCalledWith(expect.stringContaining('insert into deliveries'), [
      'booking',
      2,
    ]);
  });
  it('preserves the selected originals when a client submits retouch feedback', async () => {
    const { tx, execute } = gallery('select', 2);
    tx.optional = vi.fn().mockResolvedValueOnce(undefined).mockResolvedValueOnce({ id: 'edit' });
    tx.rows = vi
      .fn()
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([{ id: 'edit' }]);
    await submitSelection(tx, 'client', 'booking', {
      imageIds: [],
      feedback: [{ imageId: 'edit', note: 'OK', x: null, y: null }],
    });
    expect(execute).toHaveBeenCalledTimes(1);
    expect(execute).toHaveBeenCalledWith(expect.stringContaining('insert into photo_feedback'), [
      'edit',
      2,
      'client',
      'OK',
      null,
      null,
    ]);
  });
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
