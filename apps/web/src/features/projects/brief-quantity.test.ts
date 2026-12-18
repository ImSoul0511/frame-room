import { describe, expect, it } from 'vitest';
import type { Workspace } from '../../lib/types';
import { proposedQuantityTerms } from './brief-quantity';

const booking = {
  quoteId: null,
  serviceSnapshot: {
    price: 100,
    unitPhotoCount: 10,
    unitRetouchedCount: 2,
    unitSelectionQuota: 2,
    addOns: [{ price: 30 }],
  },
} as Workspace['booking'];

describe('proposedQuantityTerms', () => {
  it('calculates package totals and fixed add-ons', () => {
    expect(proposedQuantityTerms(booking, 3)).toEqual({
      budget: 330,
      photoCount: 30,
      retouchedCount: 6,
      selectionQuota: 6,
    });
  });
  it('keeps quoted or uncalculable terms locked and rejects out of range totals', () => {
    expect(proposedQuantityTerms({ ...booking, quoteId: 'quote' }, 2)).toBeNull();
    expect(proposedQuantityTerms({ ...booking, serviceSnapshot: {} }, 2)).toBeNull();
    expect(proposedQuantityTerms(booking, 0)).toBeNull();
    expect(
      proposedQuantityTerms(
        {
          ...booking,
          serviceSnapshot: { ...(booking.serviceSnapshot as object), unitPhotoCount: 10000 },
        },
        2,
      ),
    ).toBeNull();
  });
});
