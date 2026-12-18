import { describe, expect, it } from 'vitest';
import type { Workspace } from '../../lib/types';
import { bookingProgress } from './booking-progress-model';

const workspace = (
  status: string,
  gallery: Workspace['gallery'] = null,
  mode: 'select' | 'album' = 'select',
) =>
  ({
    booking: { status, scheduledStart: '2030-01-01T10:00:00Z' },
    gallery,
    proofing: { mode, quota: mode === 'select' ? 2 : 0, revisions: 1 },
  }) as Workspace;
const gallery = (status: string, round = 1) => ({
  id: 'g',
  status,
  round,
  revisionRequestedAt: null,
});

describe('booking progress', () => {
  it('tracks the shoot against its scheduled start', () => {
    const w = workspace('confirmed');
    expect(bookingProgress(w, Date.parse('2030-01-01T09:00:00Z')).current).toBe('confirmed');
    expect(bookingProgress(w, Date.parse('2030-01-01T10:00:00Z')).current).toBe('shooting');
  });
  it('assigns selection to the client and preparation to the provider', () => {
    expect(bookingProgress(workspace('proofing', gallery('open_for_selection')), 0)).toMatchObject({
      current: 'selection',
      responsible: 'client',
    });
    expect(bookingProgress(workspace('proofing', gallery('draft', 2)), 0)).toMatchObject({
      current: 'review',
      responsible: 'provider',
    });
  });
  it('omits selection for album agreements and preserves exceptional states', () => {
    expect(
      bookingProgress(workspace('proofing', gallery('open_for_selection'), 'album'), 0).stages,
    ).not.toContain('selection');
    expect(bookingProgress(workspace('cancelled'), 0).current).toBeUndefined();
  });
});
