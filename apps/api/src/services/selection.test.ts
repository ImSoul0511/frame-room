import { describe, expect, it, vi } from 'vitest';
import type { Transaction } from '../repositories/database.js';
import { addPhotoFeedback, reopenSelection, submitSelection } from './collaboration.js';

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
  it('accepts an explicit first-round waiver with no picks or notes', async () => {
    const { tx, execute } = gallery('select');
    await submitSelection(tx, 'client', 'booking', { round: 1, imageIds: [], skipRetouch: true });
    expect(tx.one).toHaveBeenLastCalledWith(expect.stringContaining('approved_round=round'), [
      'gallery',
    ]);
    expect(execute).not.toHaveBeenCalled();
  });
  it('prevents a waiver from bypassing print, review, feedback or selection validation', async () => {
    for (const [mode, round] of [
      ['print', 1],
      ['album', 1],
      ['select', 2],
    ] as const) {
      await expect(
        submitSelection(gallery(mode, round).tx, 'client', 'booking', {
          round,
          imageIds: [],
          skipRetouch: true,
        }),
      ).rejects.toMatchObject({ reason: 'invalid_selection' });
    }
    for (const extra of [
      { imageIds: ['chosen'] },
      { albumNote: 'edit' },
      { drivePhotoNames: ['a.jpg'] },
      { approve: true },
    ]) {
      await expect(
        submitSelection(gallery('select').tx, 'client', 'booking', {
          round: 1,
          imageIds: [],
          skipRetouch: true,
          ...extra,
        }),
      ).rejects.toMatchObject({ reason: 'invalid_selection' });
    }
  });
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
      false,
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
    expect(execute).toHaveBeenCalledTimes(3);
    expect(execute).toHaveBeenCalledWith(expect.stringContaining('insert into photo_feedback'), [
      'edit',
      2,
      'client',
      'OK',
      null,
      null,
    ]);
    expect(execute).toHaveBeenCalledWith(expect.stringContaining('on conflict do nothing'), [
      'gallery',
      ['edit'],
      'client',
    ]);
    expect(tx.one).toHaveBeenLastCalledWith(expect.stringContaining('revision_requested_at=case'), [
      'gallery',
      false,
      true,
    ]);
    expect(execute).toHaveBeenCalledWith(expect.stringContaining('proofRevisionRequested'), [
      'booking',
      'client',
    ]);
  });
  it.each([true, false])(
    'opens the next proof for previously submitted feedback only when it exists: %s',
    async (hasFeedback) => {
      const one = vi
        .fn()
        .mockResolvedValueOnce({ allowed: true })
        .mockResolvedValueOnce({ status: 'proofing', serviceSnapshot: { proofingMode: 'select' } })
        .mockResolvedValueOnce({ allowed: true })
        .mockResolvedValueOnce({
          id: 'gallery',
          round: 2,
          approvedRound: null,
          revisionRequestedAt: null,
        })
        .mockResolvedValueOnce({ status: 'draft', round: 3 });
      const optional = vi.fn().mockResolvedValue(hasFeedback ? { id: 'gallery' } : undefined);
      const execute = vi.fn();
      const result = reopenSelection(
        { one, optional, execute } as unknown as Transaction,
        'booking',
      );
      if (hasFeedback) {
        await expect(result).resolves.toEqual({ status: 'draft', round: 3 });
        expect(one).toHaveBeenLastCalledWith(expect.stringContaining('round=round+1'), [
          'booking',
          'draft',
        ]);
      } else {
        await expect(result).rejects.toMatchObject({ reason: 'revision_request_required' });
        expect(execute).not.toHaveBeenCalled();
      }
    },
  );
  it('does not request an extra revision after the agreed revision limit', async () => {
    const { tx, execute } = gallery('select', 3);
    tx.optional = vi.fn().mockResolvedValueOnce(undefined).mockResolvedValueOnce({ id: 'edit' });
    tx.rows = vi
      .fn()
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([{ id: 'edit' }]);
    await submitSelection(tx, 'client', 'booking', {
      round: 3,
      imageIds: [],
      feedback: [{ imageId: 'edit', note: 'Comment', x: null, y: null }],
    });
    expect(tx.one).toHaveBeenLastCalledWith(expect.stringContaining('revision_requested_at=case'), [
      'gallery',
      false,
      false,
    ]);
    expect(execute.mock.calls.some(([sql]) => sql.includes('proofRevisionRequested'))).toBe(false);
  });
  it('accepts notes on an older unselected image and includes its original in the next retouch set', async () => {
    const { tx, execute } = gallery('select', 2);
    tx.optional = vi
      .fn()
      .mockResolvedValueOnce(undefined)
      .mockResolvedValueOnce({ id: 'new-proof' });
    tx.rows = vi
      .fn()
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([{ id: 'old-photo' }]);
    await submitSelection(tx, 'client', 'booking', {
      round: 2,
      imageIds: [],
      feedback: [{ imageId: 'old-photo', note: 'Retouch this one too', x: 0.3, y: 0.4 }],
    });
    expect(tx.rows).toHaveBeenCalledWith(expect.stringContaining('proof_round<=$3'), [
      'gallery',
      ['old-photo'],
      2,
    ]);
    expect(execute).toHaveBeenCalledWith(
      expect.stringContaining('coalesce(i.original_image_id,i.id)'),
      ['gallery', ['old-photo'], 'client'],
    );
    expect(execute.mock.calls.some(([sql]) => sql.includes('delete from gallery_selections'))).toBe(
      false,
    );
  });
  it('rejects feedback on images outside the available gallery before expanding the retouch set', async () => {
    const { tx, execute } = gallery('select', 2);
    tx.rows = vi.fn().mockResolvedValue([]);
    await expect(
      submitSelection(tx, 'client', 'booking', {
        round: 2,
        imageIds: [],
        feedback: [{ imageId: 'foreign-or-future', note: 'Edit', x: null, y: null }],
      }),
    ).rejects.toMatchObject({ reason: 'invalid_selection' });
    expect(execute).not.toHaveBeenCalled();
  });
  it('also accepts an older photo through the individual feedback endpoint', async () => {
    const { tx, execute } = gallery('select', 2);
    await addPhotoFeedback(tx, 'booking', 'client', {
      imageId: 'old-photo',
      round: 2,
      note: 'Edit this photo',
      x: 0.2,
      y: 0.3,
    });
    expect(tx.one).toHaveBeenCalledWith(expect.stringContaining('i.proof_round<=g.round'), [
      'booking',
      'old-photo',
    ]);
    expect(execute).toHaveBeenCalledWith(
      expect.stringContaining('insert into gallery_selections'),
      ['gallery', ['old-photo'], 'client'],
    );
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
