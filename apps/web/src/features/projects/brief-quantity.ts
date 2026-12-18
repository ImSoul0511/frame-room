import { z } from 'zod';
import type { Workspace } from '../../lib/types';

const termsSchema = z.object({
  price: z.number().int().nonnegative(),
  unitPhotoCount: z.number().int().nonnegative(),
  unitRetouchedCount: z.number().int().nonnegative(),
  unitSelectionQuota: z.number().int().nonnegative(),
  addOns: z.array(z.object({ price: z.number().int().nonnegative() })).default([]),
});

export function proposedQuantityTerms(booking: Workspace['booking'], quantity: number) {
  if (booking.quoteId || !Number.isInteger(quantity) || quantity < 1 || quantity > 1000)
    return null;
  const terms = termsSchema.safeParse(booking.serviceSnapshot);
  if (!terms.success) return null;
  const budget =
    terms.data.price * quantity + terms.data.addOns.reduce((sum, item) => sum + item.price, 0);
  const photoCount = terms.data.unitPhotoCount * quantity;
  const retouchedCount = terms.data.unitRetouchedCount * quantity;
  const selectionQuota = terms.data.unitSelectionQuota * quantity;
  if (budget > 2147483647 || photoCount > 10000 || selectionQuota > 10000) return null;
  return { budget, photoCount, retouchedCount, selectionQuota };
}
